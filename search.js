// The Pi's own search over what it has seen: verified songs, checked playlists, cards on the pages, genres.
// Lifted from tabtabtab's search.js (same author): Norwegian folding, token aliases, an inverted index with IDF
// (rare words weigh more), prefix matches for short queries, and Damerau-Levenshtein for a misspelt word.
// Pure: build(docs) → index, find(index, query) → ranked docs. No network, no Deno; tested.
//
// A doc: { key, kind, item, fields: [[text, weight], …] }. `item` is what the page gets back.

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

/** the index: token -> Map(doc -> best field weight), sorted tokens for prefix scans, idf per token */
export function build(docs) {
  const post = new Map();
  for (let d = 0; d < docs.length; d++) {
    for (const [text, w] of docs[d].fields) {
      for (const t of tokens(text)) {
        for (const tt of [t, ...(aliasOf.get(t) || [])]) {
          let m = post.get(tt);
          if (!m) post.set(tt, (m = new Map()));
          if ((m.get(d) || 0) < w) m.set(d, w);
        }
      }
    }
  }
  const n = docs.length || 1, max = Math.log(n + 1);
  const idf = new Map([...post].map(([t, m]) => [t, Math.max(0.05, Math.min(1, Math.log((n + 1) / (m.size + 1)) / max))]));
  return { docs, post, idf, sorted: [...post.keys()].sort() };
}

function prefixed(ix, p) {
  let lo = 0, hi = ix.sorted.length;
  while (lo < hi) { const mid = (lo + hi) >>> 1; ix.sorted[mid] < p ? (lo = mid + 1) : (hi = mid); }
  const out = [];
  for (let i = lo; i < ix.sorted.length && ix.sorted[i].startsWith(p) && out.length < 200; i++) out.push(ix.sorted[i]);
  return out;
}

/** Damerau-Levenshtein, capped (from tabtabtab) */
export function distance(a, b, max = 2) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  const m = a.length, n = b.length;
  if (!m || !n) return m || n;
  let p2 = new Array(n + 1).fill(0), p = Array.from({ length: n + 1 }, (_, j) => j), c = new Array(n + 1);
  for (let i = 1; i <= m; i++) {
    c[0] = i;
    let low = i;
    for (let j = 1; j <= n; j++) {
      c[j] = Math.min(c[j - 1] + 1, p[j] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) c[j] = Math.min(c[j], p2[j - 2] + 1);
      if (c[j] < low) low = c[j];
    }
    if (low > max) return max + 1;
    [p2, p, c] = [p, c, p2];
  }
  return p[n];
}

/** the nearest known word to a misspelt one (within 1 edit for short words, 2 for longer), or "" */
function nearest(ix, t) {
  if (t.length < 4) return "";
  const max = t.length >= 7 ? 2 : 1;
  let best = "", bd = max + 1, bdf = 0;
  for (const k of ix.sorted) {
    if (Math.abs(k.length - t.length) > max) continue;
    const d = distance(t, k, max);
    const df = ix.post.get(k).size; // between equally near words, the commoner one
    if (d < bd || (d === bd && df > bdf)) { bd = d; best = k; bdf = df; }
  }
  return bd <= max ? best : "";
}

/**
 * Ranked docs for a query: { hits: [{ doc, score, cover }], corrected }.
 * Each query word scores a doc by its best match (exact > prefix), weighted by the field and the word's rarity;
 * docs matching every word come first (cover = share of words matched). A word nothing knows is replaced by the
 * nearest known word and reported as `corrected`.
 */
export function find(ix, query, { limit = 60, typing = false } = {}) {
  let q = tokens(query);
  if (!q.length) return { hits: [], corrected: "" };
  let corrected = "";
  // while typing, the last word is half a word: always a prefix, never corrected
  const open = typing && !/\s$/.test(query) ? q.length - 1 : -1;
  q = q.map((t, i) => {
    if (i === open || ix.post.has(t) || prefixed(ix, t).length) return t;
    const near = nearest(ix, t);
    if (near) corrected = corrected || near;
    return near || t;
  });
  if (corrected) corrected = q.join(" ");
  const score = new Map(); // doc -> { s, n }
  for (const [i, qt] of q.entries()) {
    const best = new Map();
    // a known word matches as itself ("jul" isn't "julian"); an unknown one, or the word being typed, as the start
    // of longer words ("molde…")
    for (const t of ix.post.has(qt) && i !== open ? [qt] : prefixed(ix, qt)) {
      const bonus = t === qt ? 1 : t.length - qt.length <= 3 ? 0.6 : 0.35;
      const idf = ix.idf.get(t) || 0.5;
      for (const [d, w] of ix.post.get(t) || []) {
        const s = bonus * idf * w;
        if ((best.get(d) || 0) < s) best.set(d, s);
      }
    }
    for (const [d, s] of best) {
      const cur = score.get(d) || { s: 0, n: 0 };
      cur.s += s;
      cur.n++;
      score.set(d, cur);
    }
  }
  const hits = [...score].map(([d, { s, n }]) => ({ doc: ix.docs[d], cover: n / q.length, score: s * (n / q.length) ** 2 }))
    .sort((a, b) => b.cover - a.cover || b.score - a.score)
    .slice(0, limit);
  return { hits, corrected };
}
