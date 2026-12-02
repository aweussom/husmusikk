// The Pi's own search over what it has seen: verified songs, checked playlists, cards on the pages, genres.
// MiniSearch does the indexing and ranking (BM25, prefix and fuzzy matching); this file adds what MiniSearch can't
// know: Norwegian folding (fold), the word aliases (jul = christmas), and the rules of when a word is matched exactly,
// as a prefix, or corrected (find). Runs under Deno and Node; tested (test/search_test.js).
//
// A doc: { key, kind, item, fields: [[text, weight], …] }. `item` is what the page gets back.
import MiniSearch from "minisearch";

/** lowercase, Norwegian letters folded (ø/oe→o, æ/ae→a, å/aa→a), accents gone, only letters, digits, spaces */
export function fold(s) {
  return String(s || "").toLowerCase()
    .replace(/ø/g, "o").replace(/æ/g, "a").replace(/å/g, "a")
    .replace(/oe/g, "o").replace(/ae/g, "a").replace(/aa/g, "a")
    .normalize("NFD").replace(/\p{M}/gu, "")
    .replace(/['’`´]/g, "") // "Today’s" is one word
    .replace(/(\p{L})-(?=\p{L})/gu, "$1") // and so are "a-ha", "Jay-Z", "Hip-Hop"
    .replace(/[^\p{L}\p{N} ]+/gu, " ").replace(/\s+/g, " ").trim();
}
const tokens = (s) => fold(s).split(" ").filter((t) => t.length >= 2 || /\d/.test(t));

// Finding one member finds all (folded forms). Append as gaps show up.
const ALIASES = [
  ["jul", "julesang", "julesanger", "christmas", "xmas", "holiday", "julemusikk"],
  ["chill", "avslappende", "rolig", "relax", "relaxing", "calm"],
  ["trening", "workout", "fitness", "gym"],
  ["fest", "party", "vorspiel"],
  ["kjarleik", "kjarlighet", "love", "romance", "romantic"],
  ["sovn", "sleep", "sove"],
  ["norsk", "norwegian", "norway", "norge"],
  ["folk", "folkemusikk", "folkevise", "folkeviser"],
  ["hiphop", "hip", "rap"],
  ["80s", "80", "80tallet", "80 tallet"],
  ["90s", "90", "90tallet"],
  ["karaoke", "sing", "allsang", "singalong"],
];
const aliasOf = new Map();
for (const g of ALIASES) for (const t of g) aliasOf.set(t, [...new Set([...(aliasOf.get(t) || []), ...g.filter((x) => x !== t)])]);

const fieldOf = (w) => `w${String(w).replace(".", "_")}`;
/** the field weights explore.js uses; a doc with another weight needs its own create() */
export const WEIGHTS = [0.4, 0.5, 1, 1.2, 1.5, 2, 3, 4];

/**
 * An empty index. Each field weight is a MiniSearch field boosted by that weight (a title at 3, an artist at 2, the
 * lists a song is on at 0.4); `docs` maps a doc's key to the doc; `terms` is every indexed word, for the
 * exact/prefix/correct decision in find(). Grown one doc at a time (put), so nothing is ever rebuilt whole: a
 * rebuild of ~150k docs took 16 s on a Pi 4 and held up every request meanwhile.
 */
export function create(weights = WEIGHTS) {
  const ms = new MiniSearch({
    fields: weights.map(fieldOf),
    tokenize: (s) => s.split(" ").filter(Boolean), // given text that tokens() already folded and filtered
    processTerm: (t) => t,
    searchOptions: { boost: Object.fromEntries(weights.map((w) => [fieldOf(w), w])) },
    // put() replaces with remove(), which leaves nothing behind; MiniSearch's vacuum (after discard()) runs in
    // batches between our adds, and an add in the middle broke its walk of the tree (a crash, 2026-12-02)
    autoVacuum: false,
  });
  return { ms, docs: new Map(), terms: new Set(), fields: new Set(weights.map(fieldOf)) };
}

/** what MiniSearch gets for a doc: one folded text per weight field (the same doc always gives the same) */
function fieldsOf(ix, doc) {
  const o = { id: doc.key };
  for (const [text, w] of doc.fields) {
    const f = fieldOf(w), t = tokens(text);
    if (!ix.fields.has(f)) throw new Error(`search: no field for weight ${w}`);
    o[f] = o[f] ? `${o[f]} ${t.join(" ")}` : t.join(" ");
  }
  return o;
}

/** add a doc ({ key, kind, item, fields }), or replace the one with the same key */
export function put(ix, doc) {
  const o = fieldsOf(ix, doc);
  for (const f of ix.fields) for (const x of (o[f] || "").split(" ")) if (x) ix.terms.add(x);
  const old = ix.docs.get(doc.key);
  if (old) ix.ms.remove(fieldsOf(ix, old)); // remove() needs exactly what was added; fieldsOf gives it again
  ix.docs.set(doc.key, doc);
  ix.ms.add(o);
}

/** an index of these docs at once (the tests); a doc without a key gets its position */
export function build(docs) {
  const ix = create([...new Set(docs.flatMap((d) => d.fields.map((f) => f[1])))]);
  docs.forEach((d, i) => put(ix, d.key === undefined ? { ...d, key: i } : d));
  return ix;
}

/** Damerau-Levenshtein (adjacent swaps count as one), stopping early past max */
export function distance(a, b, max = 2) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    let best = max + 1;
    for (let j = 1; j <= b.length; j++) {
      const c = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + c);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
      best = Math.min(best, d[i][j]);
    }
    if (best > max) return max + 1;
  }
  return d[a.length][b.length];
}

/** the known word nearest a misspelt one (MiniSearch's fuzzy match finds candidates; the closest, then the commonest) */
function nearest(ix, w) {
  if (w.length < 4 || /\d/.test(w)) return "";
  const max = w.length < 7 ? 1 : 2;
  const seen = new Map();
  for (const r of ix.ms.search(w, { fuzzy: max, prefix: false })) {
    for (const t of r.terms) if (!seen.has(t)) seen.set(t, distance(w, t, max));
  }
  const best = [...seen].filter(([, d]) => d <= max).sort((a, b) => a[1] - b[1]);
  return best[0]?.[0] || "";
}

/**
 * Ranked docs for a query: { hits: [{ doc, score, cover }], corrected }. Per word: a known word (or an alias) matches
 * itself exactly; an unknown one as the start of longer words; with neither, the nearest known word, and the query
 * as corrected comes back in `corrected`. While typing, the last word is always a prefix and never corrected.
 * Docs with every word come first, then the rest.
 */
export function find(ix, query, { limit = 60, typing = false } = {}) {
  const words = tokens(query);
  if (!words.length) return { hits: [], corrected: "" };
  let fixed = false;
  const parts = words.map((w, i) => {
    if (typing && i === words.length - 1) return { w, prefix: true };
    if (ix.terms.has(w) || aliasOf.has(w)) return { w, prefix: false };
    for (const t of ix.terms) if (t.startsWith(w)) return { w, prefix: true };
    const n = nearest(ix, w);
    if (n) { fixed = true; return { w: n, prefix: false }; }
    return { w, prefix: false };
  });
  const q = (combineWith) => ({
    combineWith,
    queries: parts.map((p) => ({ combineWith: "OR", prefix: p.prefix, queries: [p.w, ...(aliasOf.get(p.w) || [])] })),
  });
  // cover: the share of the query's words a doc has (1 = all); suggestions and the search page's own hits need 1
  const wordsOf = parts.map((p) => [p.w, ...(aliasOf.get(p.w) || [])]);
  const cover = (r) => wordsOf.filter((ws) => ws.some((w) => r.queryTerms.includes(w))).length / parts.length;
  const hits = [], have = new Set();
  for (const how of ["AND", "OR"]) {
    for (const r of ix.ms.search(q(how))) {
      if (have.has(r.id)) continue;
      have.add(r.id);
      hits.push({ doc: ix.docs.get(r.id), score: r.score, cover: how === "AND" ? 1 : cover(r) });
      if (hits.length >= limit) break;
    }
    if (hits.length >= limit) break;
  }
  return { hits, corrected: fixed ? parts.map((p) => p.w).join(" ") : "" };
}
