// Content to browse: the home shelves, genre pages, and Apple Music playlists made playable.
// Apple Music's editorial playlists come first (the owner: "YouTube is a mess"); YouTube Music fills in where
// Apple has nothing (a genre without an Apple curator, new albums). The page never says which is which.
// Apple's songs are only shown once each is verified on YouTube Music (match.js).
import * as yt from "./yt.js";
import * as m from "./music.js";
import * as A from "./apple.js";
import * as match from "./match.js";
import * as S from "./search.js";
import * as seed from "./seed.js";
import { FAMILIES, GENRES } from "./public/genres.js";

const log = (...a) => yt.config.log(...a);
const UA = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
const SONGS = "EgWKAQIIAWoQEBAQBRAJEAoQBBAVEA4QEQ==";
const MIN = 60e3, HOUR = 60 * MIN;
const storefront = () => yt.config.gl.toLowerCase();

/** a music.apple.com page's data */
async function apple(path) {
  const r = await fetch(`https://music.apple.com/${storefront()}/${path}`, { headers: { "User-Agent": UA, "Accept-Language": "en" }, signal: AbortSignal.timeout(20e3) });
  if (r.status === 404) { await r.body?.cancel(); throw new yt.YtError("Apple Music doesn't have that", 404); }
  if (!r.ok) { await r.body?.cancel(); throw new yt.YtError(`Apple Music answered ${r.status}`, 502); }
  const d = A.pageData(await r.text());
  if (!d) throw new yt.YtError("Apple Music's page has changed", 502);
  return d;
}

/** YouTube Music browse shelves: [{ title, items: [card], songs: [song] }] */
function ytShelves(d) {
  const out = [];
  for (const s of [...m.all(d, "musicCarouselShelfRenderer"), ...m.all(d, "gridRenderer")]) {
    const title = m.txt(s.header?.musicCarouselShelfBasicHeaderRenderer?.title) || m.txt(s.header?.gridHeaderRenderer?.title);
    const list = s.contents || s.items || [];
    const items = list.map((c) => m.tile(c?.musicTwoRowItemRenderer)).filter(Boolean);
    const songs = list.map((c) => c?.musicResponsiveListItemRenderer && m.songRow(c.musicResponsiveListItemRenderer)).filter(Boolean);
    if (title && (items.length || songs.length)) out.push({ title, items, songs });
  }
  return out;
}
const NOT_MUSIC = /video|radio|interview|episode|live now|concert|spatial|coming soon|essential albums|artists we love/i;
const keep = (s) => !NOT_MUSIC.test(s.title) && !s.items.every((c) => c.kind === "video");

/** a and b's items taken in turn, no id twice */
function interleave(...lists) {
  const out = [], seen = new Set();
  for (let i = 0; lists.some((l) => i < l.length); i++) {
    for (const l of lists) if (i < l.length && !seen.has(l[i].id)) { seen.add(l[i].id); out.push(l[i]); }
  }
  return out;
}

// ---------------------------------------------------------------- home
export async function home() {
  const [ab, yh, yn] = await Promise.all([
    apple("browse").then(A.shelves).catch((e) => (log(`home: apple ${e.message}`), [])),
    yt.call("browse", { browseId: "FEmusic_home" }, { music: true }).then(async (d) => {
      const tok = m.first(d, "nextContinuationData")?.continuation || m.first(d, "continuationCommand")?.token;
      const more = tok ? await yt.call("browse", { continuation: tok }, { music: true }).catch(() => ({})) : {};
      return [...ytShelves(d), ...ytShelves(more)];
    }).catch((e) => (log(`home: yt ${e.message}`), [])),
    yt.call("browse", { browseId: "FEmusic_new_releases" }, { music: true }).then(ytShelves).catch(() => []),
  ]);
  const charts = ab.find((s) => /top 100/i.test(s.title));
  const rest = ab.filter((s) => s !== charts && keep(s));
  const newAlbums = yn.find((s) => /albums/i.test(s.title));
  const shelves = [];
  if (charts) shelves.push({ title: "Top charts", items: charts.items });
  shelves.push(...rest.slice(0, 3));
  if (newAlbums) shelves.push({ title: "New albums & singles", items: newAlbums.items });
  shelves.push(...rest.slice(3));
  shelves.push(...yh.filter(keep).map((s) => ({ title: s.title, items: s.items })).filter((s) => s.items.length));
  return { shelves };
}

// ---------------------------------------------------------------- genres
let moodMap = null, moodAt = 0;
async function ytGenre(label) {
  if (!moodMap || Date.now() - moodAt > 24 * HOUR) {
    const d = await yt.call("browse", { browseId: "FEmusic_moods_and_genres" }, { music: true });
    moodMap = Object.fromEntries(m.all(d, "musicNavigationButtonRenderer").map((b) => [m.txt(b.buttonText), b.clickCommand?.browseEndpoint]));
    moodAt = Date.now();
  }
  const ep = moodMap[label];
  if (!ep) return [];
  return ytShelves(await yt.call("browse", { browseId: ep.browseId, params: ep.params }, { music: true }));
}

export async function genre(id) {
  const g = GENRES[id];
  if (!g) throw new yt.YtError("no such genre", 404);
  const [ap, ys] = await Promise.all([
    g.apple ? apple(`curator/${g.apple}`).then(A.shelves).catch((e) => (log(`genre ${id}: apple ${e.message}`), [])) : [],
    g.yt ? ytGenre(g.yt).catch((e) => (log(`genre ${id}: yt ${e.message}`), [])) : [],
  ]);
  const apl = ap.filter(keep);
  const yPlay = ys.filter((s) => keep(s) && /playlist/i.test(s.title));
  const songs = ys.find((s) => s.songs.length)?.songs || [];
  const albums = ys.find((s) => /album/i.test(s.title));
  const shelves = [];
  if (apl.length) {
    shelves.push(...apl);
    // YouTube Music's own playlists only after Apple's, and only when Apple's are few
    if (apl.reduce((n, s) => n + s.items.length, 0) < 20 && yPlay.length) shelves.push({ title: "More playlists", items: interleave(...yPlay.map((s) => s.items)) });
  } else {
    shelves.push(...yPlay.map((s) => ({ title: s.title, items: s.items })));
  }
  if (albums) shelves.push({ title: "Albums", items: albums.items });
  return { id, name: g.label, family: g.family, songs: apl.length ? [] : songs.slice(0, 20), shelves };
}

// ---------------------------------------------------------------- Apple songs, made playable
// A lookup per song (~110 ms each, four at a time); what was found is remembered on disk, so a playlist seen
// before, or one sharing songs with another, opens at once.
// On disk, kind to an SD card: found.json is the whole map (14 MB after a day's walk), written only when compacted;
// new lookups go to found.log, one JSON line each, appended once a minute (a few kB). Compacted at start when the
// log has anything, and when it passes 4 MB; flushed on shutdown (main.js). Rewriting found.json every 5 s, as it
// first did, wrote up to ~170 MB a minute while the walk ran (measured 2026-12-01: 54 GB on radio-ai-9's card).
let found = null; // key -> { s: song | null, at }
let pending = [], flushTimer = 0;
const FOUND_DAYS = 60, MISS_DAYS = 3, LOG_MAX = 4e6;
export let stateDir = "./state";
export function setStateDir(d) { stateDir = d; }
const foundFile = () => `${stateDir}/found.json`, foundLog = () => `${stateDir}/found.log`;

function loadFound() {
  if (found) return;
  found = new Map();
  const now = Date.now();
  const fresh = (v) => now - v.at < (v.s ? FOUND_DAYS : MISS_DAYS) * 24 * HOUR;
  try {
    for (const [k, v] of Object.entries(JSON.parse(Deno.readTextFileSync(foundFile())))) if (fresh(v)) found.set(k, v);
  } catch { /* first run */ }
  let replayed = 0;
  try {
    for (const line of Deno.readTextFileSync(foundLog()).split("\n")) {
      if (!line) continue;
      try { const [k, v] = JSON.parse(line); if (fresh(v)) found.set(k, v); replayed++; } catch { /* a torn last line */ }
    }
  } catch { /* no log */ }
  if (replayed) compactFound();
}
/** the whole map to found.json (written beside it, then renamed: never half a file), and the log emptied */
export function compactFound() {
  if (!found) return;
  flushFound(false);
  try {
    Deno.writeTextFileSync(`${foundFile()}.new`, JSON.stringify(Object.fromEntries(found)));
    Deno.renameSync(`${foundFile()}.new`, foundFile());
    Deno.removeSync(foundLog());
  } catch (e) { if (!(e instanceof Deno.errors.NotFound)) log(`found.json: ${e.message}`); }
}
/** the lookups since the last flush, appended to found.log */
export function flushFound(compact = true) {
  clearTimeout(flushTimer);
  flushTimer = 0;
  if (!pending.length) return;
  try {
    Deno.writeTextFileSync(foundLog(), pending.map((e) => JSON.stringify(e)).join("\n") + "\n", { append: true });
    pending = [];
    if (compact && Deno.statSync(foundLog()).size > LOG_MAX) compactFound();
  } catch (e) { log(`found.log: ${e.message}`); }
}
/** the repo's seed (seed.js): verified songs this server hasn't looked up itself are added; its own always win */
export async function loadSeed() {
  loadFound();
  try {
    let n = 0;
    for (const [k, v] of Object.entries(await seed.read())) if (!found.has(k)) { found.set(k, v); n++; }
    if (n) { ixDirty = true; log(`seed: ${n} verified songs added from seed/found.json.gz`); }
  } catch (e) { log(`seed: ${e.message}`); }
}
function saveFound(k, v) {
  pending.push([k, v]);
  if (!flushTimer) flushTimer = setTimeout(() => flushFound(), 60e3);
}

let running = 0;
const waiting = [];
async function slot(fn) {
  while (running >= 4) await new Promise((r) => waiting.push(r));
  running++;
  try { return await fn(); } finally { running--; waiting.shift()?.(); }
}

// Lookups for the background walk are paced: at most one YouTube search a second, so a crawl that runs for days
// looks like one slow listener. A playlist someone opens while it's being walked drops the pace (job.bg = false).
//
// The home address is shared with the household's ordinary YouTube, so the background is also capped per day
// (bg.perDay searches), and the first sign of a wall (yt.config.onWall: a 429/503, a LOGIN_REQUIRED) stops it for
// 24 hours. No retrying past a wall and no new identities for the background: from one address that's the very
// pattern that gets an address walled. Kept in state/crawl.json across restarts.
let nextAt = 0;
const bg = { day: "", n: 0, perDay: 1000, pausedUntil: 0, why: "" };
const today = () => new Date().toISOString().slice(0, 10);
function loadBg() {
  if (bg.day) return;
  try { Object.assign(bg, JSON.parse(Deno.readTextFileSync(`${stateDir}/crawl.json`)), { perDay: bg.perDay }); } catch { /* first run */ }
  if (bg.day !== today()) Object.assign(bg, { day: today(), n: 0 });
}
function saveBg() {
  try { Deno.writeTextFileSync(`${stateDir}/crawl.json`, JSON.stringify(bg)); } catch (e) { log(`crawl.json: ${e.message}`); }
}
export function setBudget(perDay) { bg.perDay = perDay > 0 ? perDay : 0; } // 0 = no daily cap
/** a wall was seen: no background work for a day. True for the first sign (the one worth telling someone about). */
export function wall(why) {
  loadBg();
  const first = Date.now() > bg.pausedUntil;
  bg.pausedUntil = Date.now() + 24 * HOUR;
  bg.why = why;
  saveBg();
  if (first) log(`WALL: ${why}. Background crawl and walk paused until ${new Date(bg.pausedUntil).toISOString()}`);
  return first;
}
export const backgroundPaused = () => (loadBg(), Date.now() < bg.pausedUntil);
export function bgState() {
  loadBg();
  return { today: bg.n, perDay: bg.perDay, ...(Date.now() < bg.pausedUntil ? { pausedUntil: new Date(bg.pausedUntil).toISOString(), why: bg.why } : {}) };
}

async function pace(job) {
  while (job?.bg) {
    loadBg();
    const now = Date.now();
    if (bg.day !== today()) Object.assign(bg, { day: today(), n: 0 });
    if (now < bg.pausedUntil || (bg.perDay && bg.n >= bg.perDay)) { await new Promise((r) => setTimeout(r, 60e3)); continue; }
    if (now >= nextAt) {
      nextAt = now + 1000;
      bg.n++;
      if (bg.n % 50 === 0 || bg.n === bg.perDay) saveBg(); // (perDay 0: never equal)
      if (bg.n === bg.perDay) log(`background: today's ${bg.perDay} searches used; the walk waits for tomorrow`);
      return;
    }
    await new Promise((r) => setTimeout(r, Math.min(250, nextAt - now)));
  }
}

/** the YouTube Music song that is this track, or null (null also when the lookup failed; then it's not remembered) */
async function lookUp(t, job = null) {
  loadFound();
  const k = match.key(t);
  const hit = found.get(k);
  if (hit) return hit.s;
  await pace(job);
  try {
    const d = await slot(() => yt.call("search", { query: `${t.artist.split(/,|&/)[0]} ${t.title}`, params: SONGS }, { music: true }));
    const songs = m.searchSongs(d);
    let s = match.pick(t, songs);
    // a row without its artist: the song's own watch page says who it is
    for (const u of s ? [] : match.unsure(t, songs)) {
      const q = m.queue(await slot(() => yt.call("next", { videoId: u.id }, { music: true })))[0];
      if (q?.id === u.id && match.same(t, { ...u, artist: q.artist, artistId: q.artistId, album: u.album || q.album, albumId: u.albumId || q.albumId })) {
        s = { ...u, artist: q.artist, artistId: q.artistId, album: u.album || q.album, albumId: u.albumId || q.albumId };
        break;
      }
    }
    found.set(k, { s, at: Date.now() });
    ixDirty = true;
    saveFound(k, found.get(k));
    return s;
  } catch (e) {
    log(`look up "${t.artist} – ${t.title}": ${e.message}`);
    return null;
  }
}

// ---------------------------------------------------------------- Apple playlists, kept on the Pi
// A playlist checked in full is kept in state/lists/<id>.json and served from there at once. When it's older than
// LIST_FRESH it's still served, and a fresh check runs in the background for the next time (the owner: "only if the
// cache is invalidated, reload the actual list, in the background"). A background walk checks every playlist the
// pages list, so most are ready before they're opened. The walk also gives each its cover (see dress()).
const LIST_FRESH = 6 * HOUR;
const jobs = new Map(); // pl.… -> Promise<job> while a check runs; job: { at, head, res, done, finished }
let covers = null; // pl.… -> { arts: [4 urls] | null, at } — the index of what's kept, and the covers

const listFile = (id) => `${stateDir}/lists/${id}.json`;
function savedList(id) {
  try { return JSON.parse(Deno.readTextFileSync(listFile(id))); } catch { return null; }
}
function loadCovers() {
  if (covers) return;
  covers = new Map();
  try { Deno.mkdirSync(`${stateDir}/lists`, { recursive: true }); } catch { /* there */ }
  try { for (const [k, v] of Object.entries(JSON.parse(Deno.readTextFileSync(`${stateDir}/covers.json`)))) covers.set(k, v); } catch { /* first run */ }
}
// at most once a minute (the SD card, above); written beside and renamed, so a copy or a crash never sees half
let coversTimer = 0;
function saveCovers() {
  if (!coversTimer) coversTimer = setTimeout(writeCovers, 60e3);
}
function writeCovers() {
  if (!coversTimer) return;
  clearTimeout(coversTimer);
  coversTimer = 0;
  try {
    Deno.writeTextFileSync(`${stateDir}/covers.json.new`, JSON.stringify(Object.fromEntries(covers)));
    Deno.renameSync(`${stateDir}/covers.json.new`, `${stateDir}/covers.json`);
  } catch (e) { log(`covers.json: ${e.message}`); }
}
/** on shutdown: what's waiting goes to disk */
export function flush() {
  flushFound();
  writeCovers();
}

/** the pictures of the first four songs that come from different albums */
export function mosaic(songs) {
  const out = [], seen = new Set();
  for (const s of songs) {
    if (!s?.art) continue;
    const k = s.albumId || s.art;
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(s.art);
    if (out.length === 4) break;
  }
  return out;
}
const coverOf = (id) => (loadCovers(), covers.get(id)?.arts || null);

/** what the page gets for a job, finished or not */
function view(j) {
  const seen = new Set();
  const songs = j.res.filter((s) => s && !seen.has(s.id) && seen.add(s.id));
  const total = j.head.tracks.length, m4 = mosaic(songs);
  return {
    id: j.head.id, kind: "playlist", title: j.head.title, sub: j.head.sub, info: j.head.info, art: j.head.art,
    songs, total, checked: j.done, pending: j.done < total, left: j.res.filter((s) => s === null).length,
    arts: m4.length === 4 ? m4 : coverOf(j.head.id), at: j.at,
  };
}

/** read the playlist and check every song; when done it's kept on disk and its cover set */
function startJob(id, bg = false) {
  const p = (async () => {
    const head = A.playlist(await apple(`playlist/x/${id}`), id);
    const j = { at: Date.now(), head, res: [], done: 0, bg };
    j.finished = Promise.all(head.tracks.map((t, i) => lookUp(t, j).then((s) => { j.res[i] = s; j.done++; }))).then(() => {
      const v = view(j);
      try { Deno.writeTextFileSync(listFile(id), JSON.stringify({ ...v, pending: false })); } catch (e) { log(`list ${id}: ${e.message}`); }
      loadKept();
      kept.set(id, v);
      ixDirty = true;
      loadCovers();
      covers.set(id, { arts: v.arts?.length === 4 ? v.arts : null, at: j.at });
      saveCovers();
      jobs.delete(id);
    });
    return j;
  })();
  jobs.set(id, p);
  p.catch((e) => { jobs.delete(id); log(`list ${id}: ${e.message}`); });
  return p;
}

export async function applePlaylist(id) {
  loadCovers();
  const saved = savedList(id);
  if (saved) {
    if (Date.now() - saved.at > LIST_FRESH && !jobs.has(id)) startJob(id, true).catch(() => {}); // fresh one for next time
    return { ...saved, pending: false };
  }
  const j = await (jobs.get(id) || startJob(id));
  j.bg = false; // someone is waiting for it
  return view(j);
}

// the walk: one playlist at a time, a pause between, so YouTube and Apple see one slow reader. Playlists on a page
// someone opened go first; the nightly crawl's go last.
const walkQueue = [];
const queued = new Set();
let walking = false;
function want(id, first = true) {
  loadCovers();
  const c = covers.get(id);
  if ((c && Date.now() - c.at < LIST_FRESH) || jobs.has(id)) return;
  if (queued.has(id)) {
    if (!first) return;
    walkQueue.splice(walkQueue.indexOf(id), 1);
  }
  queued.add(id);
  first ? walkQueue.unshift(id) : walkQueue.push(id);
  if (!walking) walk();
}
export const walkState = () => ({ queued: walkQueue.length, walking, ...bgState() });
async function walk() {
  walking = true;
  let n = 0;
  const t0 = Date.now();
  while (walkQueue.length) {
    const id = walkQueue.shift();
    queued.delete(id);
    try {
      const j = await (jobs.get(id) || startJob(id, true));
      await j.finished;
      n++;
    } catch { /* logged by the job */ }
    await new Promise((r) => setTimeout(r, 1500));
  }
  log(`walk: ${n} playlists checked in ${Math.round((Date.now() - t0) / 1000)} s`);
  walking = false;
}

/** a page's playlist cards with their cover if known; the ones without are queued for the walk */
export function dress(data, first = true) {
  return { ...data, shelves: (data.shelves || []).map((s) => ({ ...s, items: dressCards(s.items, first) })) };
}
/** playlist cards with their cover if known; the ones without are queued for the walk (first: ahead of the crawl's) */
export function dressCards(items, first = true) {
  loadCovers();
  return items.map((c) => {
    if (c.kind !== "playlist" || !/^pl\./.test(c.id)) return c;
    const arts = coverOf(c.id);
    if (!arts) want(c.id, first);
    return arts ? { ...c, arts } : c;
  });
}

// ---------------------------------------------------------------- radio, the Apple way
// YouTube Music's own radio drifts (the owner: from Sigrid Moldestad to Uzbek throat singers). Apple's stations are
// for subscribers only, but what they're made from is public: Apple's "Similar Artists" for the song's artist.
// A station here: the seed artist and each similar artist's top songs (YouTube Music's songs search: official
// audio, not videos), no live/remix versions unless the seed is one, taken in turns, the seed artist every ~4th.
const ITUNES = "https://itunes.apple.com/search";

/** Apple's artist id for this artist (via a song of theirs when the title is known), or "" */
async function appleArtist(artist, title) {
  const ask = async (term, entity) => {
    const u = `${ITUNES}?term=${encodeURIComponent(term)}&entity=${entity}&country=${storefront()}&limit=10`;
    const r = await fetch(u, { signal: AbortSignal.timeout(10e3) });
    if (!r.ok) { await r.body?.cancel(); throw new yt.YtError(`iTunes answered ${r.status}`, 502); }
    return (await r.json()).results || [];
  };
  const first = artist.split(/,|&/)[0].trim();
  if (title) {
    const hit = (await ask(`${first} ${title}`, "song")).find((x) => match.sameArtist(x.artistName, first));
    if (hit) return String(hit.artistId);
  }
  const a = (await ask(first, "musicArtist")).find((x) => match.norm(x.artistName) === match.norm(first));
  return a ? String(a.artistId) : "";
}

/** Apple's similar artists' names */
async function similarTo(appleId) {
  const d = await apple(`artist/x/${appleId}`);
  let names = [];
  const walk = (o) => {
    if (names.length || !o || typeof o !== "object") return;
    if (Array.isArray(o.items) && /similar/i.test(o.header?.item?.titleLink?.title || o.header?.item?.title || "")) {
      names = o.items.map((i) => i.title || i.titleLinks?.[0]?.title).filter(Boolean);
      return;
    }
    for (const v of Object.values(o)) walk(v);
  };
  walk(d);
  return names;
}

/** an artist's top songs on YouTube Music, theirs only, one version of each */
async function topSongs(name, { live = false, n = 6 } = {}) {
  const d = await slot(() => yt.call("search", { query: name, params: SONGS }, { music: true }));
  const out = [], titles = new Set();
  for (const s of m.searchSongs(d)) {
    if (s.video || !match.sameArtist(s.artist, name) || (!live && match.isVersion(s.title))) continue;
    const t = match.norm(s.title);
    if (titles.has(t)) continue;
    titles.add(t);
    out.push(s);
    if (out.length === n) break;
  }
  return out;
}

/** the ingredients for a station (kept a while by the caller): the seed artist's songs and each similar's */
export async function stationPools(artist, title = "", live = false) {
  const id = await appleArtist(artist, title);
  const similar = id ? (await similarTo(id)).slice(0, 12) : [];
  if (!similar.length) return null;
  const [own, ...others] = await Promise.all([artist.split(/,|&/)[0].trim(), ...similar].map((a) => topSongs(a, { live }).catch(() => [])));
  return { own, others: others.filter((p) => p.length), similar };
}

/** a station from the pools: the seed first, then turns among the similar artists, the seed artist every 4th */
export function mix(pools, seed) {
  const rnd = (a) => a.map((x) => [Math.random(), x]).sort((p, q) => p[0] - q[0]).map((p) => p[1]);
  const own = rnd(pools.own.filter((s) => s.id !== seed?.id));
  const others = rnd(pools.others).map((p) => rnd(p));
  const out = seed ? [seed] : [], seen = new Set(out.map((s) => s.id));
  const add = (s) => { if (s && !seen.has(s.id)) { seen.add(s.id); out.push(s); } };
  for (let round = 0; out.length < 60 && (own.length || others.some((p) => p.length)); round++) {
    for (const p of others) {
      add(p.shift());
      if (out.length % 4 === 0) add(own.shift());
    }
    if (!others.some((p) => p.length)) while (own.length) add(own.shift());
  }
  return out;
}

// ---------------------------------------------------------------- the Pi's own search
// An index (search.js) over what the Pi has seen: verified songs, checked Apple playlists, the playlist and album
// cards on the pages, the genres. A song also carries the names of the playlists it's on, so "jul" or "chill"
// finds songs whose titles don't say so. Rebuilt when something new has come in (at most once a minute).
let kept = null; // pl.… -> the kept playlist (as served)
function loadKept() {
  if (kept) return;
  kept = new Map();
  try {
    for (const e of Deno.readDirSync(`${stateDir}/lists`)) {
      if (!e.name.endsWith(".json")) continue;
      try { const v = JSON.parse(Deno.readTextFileSync(`${stateDir}/lists/${e.name}`)); kept.set(v.id, v); } catch { /* half-written */ }
    }
  } catch { /* none yet */ }
}

let ix = null, ixAt = 0, ixDirty = true, ixCards = 0;
const famName = Object.fromEntries(FAMILIES.map((f) => [f.id, f.name]));

/** pageCards: [{ card, context }] from the pages the server has answered (home, genres) */
function index(pageCards) {
  if (ix && !(ixDirty || pageCards.length !== ixCards) ) return ix;
  if (ix && Date.now() - ixAt < 5 * 60e3) return ix; // a rebuild takes ~1.3 s on the Pi; typing shouldn't wait for it
  const t0 = Date.now();
  loadFound();
  loadKept();
  const docs = [], inList = new Map(), songs = new Map();
  for (const v of kept.values()) {
    docs.push({ kind: "playlist", item: { id: v.id, kind: "playlist", title: v.title, sub: v.sub, art: v.art, arts: v.arts },
      fields: [[v.title, 3], [v.sub, 1.5], [(v.info || "").slice(0, 300), 0.5]] });
    for (const s of v.songs || []) {
      songs.set(s.id, s);
      if (!inList.has(s.id)) inList.set(s.id, new Set());
      inList.get(s.id).add(v.title);
    }
  }
  for (const { s } of found.values()) if (s) songs.set(s.id, s);
  for (const s of songs.values()) {
    docs.push({ kind: "song", item: s, fields: [[s.title, 3], [s.artist, 2], [s.album, 1], [[...(inList.get(s.id) || [])].join(" "), 0.4]] });
  }
  // artists: the first credited artist of every verified song (the one its artistId belongs to), counted
  const artists = new Map();
  for (const s of songs.values()) {
    if (!s.artistId) continue;
    const a = artists.get(s.artistId) || { name: s.artist.split(", ")[0], n: 0 };
    a.n++;
    artists.set(s.artistId, a);
  }
  for (const [id, a] of artists) {
    // n (verified songs on the Pi) only ranks; it says nothing about how many songs the artist has
    docs.push({ kind: "artist", item: { kind: "artist", id, title: a.name, sub: "Artist", art: "", n: a.n }, fields: [[a.name, 4]] });
  }
  const seen = new Set(kept.keys());
  for (const { card, context } of pageCards) {
    if (seen.has(card.id) || !["playlist", "album", "single"].includes(card.kind)) continue;
    seen.add(card.id);
    docs.push({ kind: card.kind === "playlist" ? "playlist" : "album", item: card, fields: [[card.title, 3], [card.sub, 1.2], [context, 0.5]] });
  }
  for (const g of Object.values(GENRES)) {
    docs.push({ kind: "genre", item: { kind: "genre", id: g.id, title: g.label, sub: famName[g.family] }, fields: [[g.label, 4], [famName[g.family], 1.5], [g.yt || "", 2]] });
  }
  ix = S.build(docs);
  ixAt = Date.now();
  ixDirty = false;
  ixCards = pageCards.length;
  log(`search index: ${docs.length} entries (${songs.size} songs, ${kept.size} checked lists), ${ix.post.size} words, ${Date.now() - t0} ms`);
  return ix;
}

/** the Pi's own hits for a query, by kind; `corrected` when a misspelt word was replaced */
export function localSearch(query, pageCards) {
  const { hits, corrected } = S.find(index(pageCards), query, { limit: 120 });
  const by = (kind, n) => hits.filter((h) => h.doc.kind === kind).slice(0, n).map((h) => ({ ...h.doc.item, _cover: h.cover }));
  return { songs: by("song", 20), playlists: by("playlist", 16), albums: by("album", 12), genres: by("genre", 6), corrected };
}

/**
 * Suggestions while typing: a few things that match every word so far (the last word as a prefix), mixed by kind
 * so one kind doesn't fill the list: up to 2 genres, 2 artists, 3 playlists, 3 songs, 7 in all, best first.
 * An artist with more songs on the Pi ranks ahead of a namesake with one.
 */
export function localSuggest(query, pageCards) {
  const { hits } = S.find(index(pageCards), query, { limit: 400, typing: true });
  const cap = { genre: 2, artist: 2, playlist: 3, album: 1, song: 3 }, n = {};
  // a genre or a playlist is a better suggestion than one song; a title that starts with what's typed beats one
  // that only contains it ("today" → "Today's Hits" before "… Loving Her Today")
  const KIND = { genre: 4, playlist: 1.6, album: 1.2, artist: 1, song: 1 };
  const typed = S.fold(query);
  const full = hits.filter((h) => h.cover === 1)
    .map((h) => ({
      h,
      s: h.score * KIND[h.doc.kind] * (S.fold(h.doc.item.title).startsWith(typed) ? 2.5 : 1)
        * (h.doc.kind === "artist" ? 1 + Math.log10(h.doc.item.n || 1) : 1),
    }))
    .sort((a, b) => b.s - a.s);
  const out = [];
  for (const { h } of full) {
    const k = h.doc.kind;
    if ((n[k] = (n[k] || 0) + 1) > (cap[k] ?? 0)) continue;
    out.push(k === "song" ? { ...h.doc.item, kind: "song" } : h.doc.item);
    if (out.length === 7) break;
  }
  return out;
}
