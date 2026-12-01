// Husmusikk: a small YouTube Music proxy for one household, on Deno, no dependencies.
//   /api/*          JSON for the page (search, album, artist, radio, suggestions)
//   /stream/<id>    a song's audio, byte ranges passed through to googlevideo
//   everything else the page in public/
import * as yt from "./yt.js";
import * as m from "./music.js";
import * as ex from "./explore.js";
import * as match from "./match.js";
import * as notify from "./notify.js";
import * as auth from "./auth.js";
import { GENRES } from "./public/genres.js";

const env = (k, d) => Deno.env.get(k) ?? d;
const PORT = Number(env("HM_PORT", "8796"));
const HOST = env("HM_HOST", "127.0.0.1");
// Also plain HTTP on the home network, on this port of every LAN address (found at start: the address may come
// from DHCP). The same number as tailscale serve's HTTPS port, which only holds the Tailscale address (the owner:
// "both on the same port"). 0 = not on the LAN.
const LAN_PORT = Number(env("HM_LAN_PORT", "0"));
function lanAddresses() {
  try {
    return Deno.networkInterfaces()
      .filter((i) => i.family === "IPv4" && !i.address.startsWith("127.") && !/^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(i.address))
      .map((i) => i.address);
  } catch (e) {
    log(`LAN addresses: ${e.message}`);
    return [];
  }
}
const STATE = env("HM_STATE", "./state");
const PUBLIC = new URL("./public/", import.meta.url);
// which build this is: deploy.sh writes the commit (git describe --always --dirty, plus the time when dirty);
// the page compares it with the one it started with and reloads itself when it changed (app.js, checkVersion)
const VERSION = (await Deno.readTextFile(new URL("./version.txt", import.meta.url)).catch(() => "dev")).trim();
yt.config.hl = env("HM_HL", "en");
yt.config.gl = env("HM_GL", "NO");
await Deno.mkdir(STATE, { recursive: true });
auth.setup({ stateDir: STATE, log: yt.config.log });
yt.config.stateFile = `${STATE}/visitor.json`;
ex.setStateDir(STATE);
await ex.loadSeed(); // songs verified elsewhere (seed/found.json.gz in the repo), so they aren't searched again
ex.setBudget(Number(env("HM_CRAWL_PER_DAY", "0"))); // 0: no daily cap (the owner, 2026-12-01: deal with it if it becomes a problem)
// the first sign of a wall stops the background for a day, and is mailed to the owner (notify.js, Brevo)
yt.config.onWall = (why) => {
  if (!ex.wall(why)) return;
  notify.alert("YouTube bot wall", [
    `YouTube said: ${why}.`,
    "",
    "The background crawl and walk are paused for 24 hours; listening still works as long as YouTube lets it.",
    `Server health: ${JSON.stringify(ex.walkState())}`,
    "",
    "If it keeps happening: lower HM_CRAWL_PER_DAY (e.g. 1000) in the service, or wait it out.",
  ].join("\n"), yt.config.log);
};
const log = yt.config.log;
const started = Date.now();

// ---------------------------------------------------------------- answers, kept a while
const SEARCH_SONGS = "EgWKAQIIAWoQEBAQBRAJEAoQBBAVEA4QEQ=="; // the "Songs" filter (ytmusicapi's params)
const cache = new Map(); // key -> { at, ttl, data }
const inflight = new Map();

// Pages to browse (home, genres, albums, artists) are answered at once from what's kept, even when it's old; the
// fresh answer is fetched behind it for the next time. Home and genres are also kept on disk across restarts.
const AT_ONCE = /^(home|genre:|album:|artist:)/;
const ON_DISK = /^(home|genre:)/;
const PAGES = `${STATE}/pages.json`;
try {
  for (const [k, v] of Object.entries(JSON.parse(await Deno.readTextFile(PAGES)))) cache.set(k, v);
} catch { /* first run */ }
// at most once a minute, and on shutdown (the SD card: see explore.js found.log); beside, then renamed
let pagesTimer = 0;
function keepPages() {
  if (!pagesTimer) pagesTimer = setTimeout(writePages, 60e3);
}
function writePages() {
  if (!pagesTimer) return;
  clearTimeout(pagesTimer);
  pagesTimer = 0;
  try {
    Deno.writeTextFileSync(`${PAGES}.new`, JSON.stringify(Object.fromEntries([...cache].filter(([k]) => ON_DISK.test(k)))));
    Deno.renameSync(`${PAGES}.new`, PAGES);
  } catch (e) { log(`pages.json: ${e.message}`); }
}
// docker stop / systemctl stop: what's waiting goes to disk first (as PID 1 in a container, Deno would otherwise
// ignore SIGTERM and be killed after 10 s)
for (const sig of ["SIGTERM", "SIGINT"]) {
  try {
    Deno.addSignalListener(sig, () => {
      ex.flush();
      writePages();
      log(`${sig}: saved, stopping`);
      Deno.exit(0);
    });
  } catch { /* Windows: no SIGTERM */ }
}

/** fn's answer, cached ttl ms; when YouTube fails, the last answer is served however old */
function cached(key, ttl, fn) {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < hit.ttl) return Promise.resolve(hit.data);
  const p = inflight.get(key) || fresh(key, ttl, fn, hit);
  if (hit && AT_ONCE.test(key)) { p.catch(() => {}); return Promise.resolve(hit.data); }
  return p;
}
function fresh(key, ttl, fn, hit) {
  const p = fn().then((data) => {
    cache.set(key, { at: Date.now(), ttl, data });
    if (cache.size > 1000) for (const k of [...cache.keys()].slice(0, 200)) cache.delete(k);
    if (ON_DISK.test(key)) keepPages();
    return data;
  }, (e) => {
    if (hit) { log(`${key}: serving stale (${e.message})`); return hit.data; }
    throw e;
  }).finally(() => inflight.delete(key));
  inflight.set(key, p);
  return p;
}

const MIN = 60e3;
const api = {
  /** YouTube Music's search merged with the Pi's own (explore.js localSearch) */
  async search(q) {
    const query = (q.get("q") || "").trim().slice(0, 200);
    if (!query) throw new yt.YtError("no query", 400);
    const empty = { songs: [], artists: [], albums: [], playlists: [] };
    const y = await cached(`search:${query.toLowerCase()}`, 15 * MIN, async () => {
      const [cards, songs] = await Promise.all([
        yt.call("search", { query }, { music: true }).then(m.searchCards).catch(() => ({ artists: [], albums: [], playlists: [] })),
        yt.call("search", { query, params: SEARCH_SONGS }, { music: true }).then(m.searchSongs),
      ]);
      return { query, songs, ...cards };
    }).catch(() => empty);
    return mergeSearch(query, y, ex.localSearch(query, pageCards()));
  },
  /** while typing: { things: [genre/artist/playlist/song from the Pi's index], words: [YouTube Music's suggestions] } */
  async suggest(q) {
    const raw = (q.get("q") || "").slice(0, 100), input = raw.trim();
    if (!input) return { things: [], words: [] };
    const words = await cached(`suggest:${input.toLowerCase()}`, 60 * MIN, async () =>
      m.suggestions(await yt.call("music/get_search_suggestions", { input }, { music: true }))).catch(() => []);
    return { things: ex.dressCards(ex.localSuggest(raw, pageCards())), words };
  },
  album(q) {
    const id = q.get("id") || "";
    if (/^pl\.[\w-]{8,64}$/.test(id)) return ex.applePlaylist(id); // an Apple Music playlist, songs verified one by one
    if (!/^(MPRE|VL|OLAK|PL|RD)[\w-]{8,80}$/.test(id)) throw new yt.YtError("bad id", 400);
    const browseId = /^(OLAK|PL|RD)/.test(id) ? "VL" + id : id;
    return cached(`album:${id}`, 6 * 60 * MIN, async () => m.collection(await yt.call("browse", { browseId }, { music: true }), id));
  },
  /** an artist's "All songs" list (?id=VL…/OLAK…), one version of each song (match.oneEach), popularity order */
  async popular(q) {
    const id = q.get("id") || "";
    if (!/^(VL|OLAK|PL)[\w-]{8,80}$/.test(id)) throw new yt.YtError("bad id", 400);
    const list = await api.album(q);
    return match.oneEach(list.songs);
  },
  artist(q) {
    const id = q.get("id") || "";
    if (!/^UC[\w-]{22}$/.test(id)) throw new yt.YtError("bad id", 400);
    return cached(`artist:${id}`, 6 * 60 * MIN, async () => m.artist(await yt.call("browse", { browseId: id }, { music: true }), id));
  },
  home() { return cached("home", 30 * MIN, ex.home).then(ex.dress); },
  genre(q) {
    const id = q.get("id") || "";
    if (!/^\w{2,20}$/.test(id)) throw new yt.YtError("bad genre", 400);
    return cached(`genre:${id}`, 6 * 60 * MIN, () => ex.genre(id)).then(ex.dress);
  },
  /** a station: ?v=<song>&artist=&title= (the song's) or ?artist= (an artist's), built from Apple's similar
   *  artists (explore.js); YouTube Music's own radio only when Apple doesn't know the artist (videos and live
   *  versions left out). ?list=RDEM…/RDAO… is YouTube's artist radio/shuffle as it is. */
  async radio(q) {
    const v = q.get("v") || "", list = q.get("list") || "";
    const artist = (q.get("artist") || "").trim().slice(0, 100), title = (q.get("title") || "").trim().slice(0, 200);
    if (v && !m.VID_RE.test(v)) throw new yt.YtError("bad video", 400);
    if (list && !/^[\w-]{10,80}$/.test(list)) throw new yt.YtError("bad list", 400);
    if (!v && !list && !artist) throw new yt.YtError("v, artist or list", 400);
    const live = /\blive\b/i.test(title);
    if (artist && !list) {
      const pools = await cached(`station:${artist.toLowerCase()}:${live}`, 6 * 60 * MIN, () => ex.stationPools(artist, title, live));
      // the seed song itself left out, also under another id (its video, another upload)
      const seed = (s) => s.id === v || (title && match.norm(s.title) === match.norm(title) && match.sameArtist(s.artist, artist));
      if (pools) return ex.mix(pools, null).filter((s) => !seed(s));
      if (!v) return [];
    }
    const body = { ...(v ? { videoId: v } : {}), playlistId: list || "RDAMVM" + v };
    const songs = await cached(`radio:${v}:${list}`, 30 * MIN, async () => m.queue(await yt.call("next", body, { music: true })));
    return list ? songs : songs.filter((s) => !s.video && (live || !match.isVersion(s.title)));
  },
  /** look up a song's stream ahead of time, so the next track starts at once */
  async prepare(q) {
    const v = q.get("v") || "";
    if (!m.VID_RE.test(v)) throw new yt.YtError("bad video", 400);
    const s = await yt.stream(v);
    return { ok: true, len: s.len, client: s.client };
  },
  version() {
    return { version: VERSION };
  },
  health() {
    return { ok: true, version: VERSION, clients: clientList(), up: Math.round((Date.now() - started) / 1000), cached: cache.size, walk: ex.walkState(), hl: yt.config.hl, gl: yt.config.gl };
  },
};

/** the playlist and album cards on the pages answered so far, with where they were shown (for the Pi's search) */
function pageCards() {
  const out = [];
  for (const [k, v] of cache) {
    if (!/^(home|genre:)/.test(k)) continue;
    const label = k.startsWith("genre:") ? v.data?.name || "" : "";
    for (const s of v.data?.shelves || []) for (const c of s.items || []) out.push({ card: c, context: `${label} ${s.title}` });
  }
  return out;
}

/**
 * One answer from YouTube Music's search (y) and the Pi's own (mine). The Pi's hits that match every word come
 * first (they're verified songs and checked playlists), then YouTube's, then the Pi's partial matches; no song or
 * card twice. Genres that match are offered as chips.
 */
function mergeSearch(query, y, mine) {
  // the Pi corrected a word it didn't know: YouTube Music, which knows far more, wins unless it found nothing
  if (mine.corrected && (y.songs.length || y.artists.length)) mine = { songs: [], playlists: [], albums: [], genres: [], corrected: "" };
  const full = (x) => x._cover === 1;
  const plain = ({ _cover, ...x }) => x;
  const songs = [], ids = new Set(), names = new Set();
  const add = (s) => {
    const k = `${match.norm(s.title)}|${match.norm(s.artist).split(" ")[0]}`;
    if (ids.has(s.id) || names.has(k)) return;
    ids.add(s.id);
    names.add(k);
    songs.push(plain(s));
  };
  mine.songs.filter(full).slice(0, 5).forEach(add);
  y.songs.forEach(add);
  mine.songs.filter(full).forEach(add);
  if (songs.length < 10) mine.songs.forEach(add);
  const once = (list) => { const seen = new Set(); return list.filter((c) => !seen.has(c.id) && seen.add(c.id)).map(plain); };
  return {
    query, corrected: mine.corrected, genres: mine.genres.filter(full).map(plain), songs, artists: y.artists,
    albums: once([...y.albums, ...mine.albums.filter(full)]).slice(0, 16),
    playlists: ex.dressCards(once([...mine.playlists.filter(full), ...y.playlists, ...mine.playlists]).slice(0, 20)),
  };
}

const json = (data, status = 200) => new Response(JSON.stringify(data), {
  status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
});

// ---------------------------------------------------------------- audio
/**
 * Which format a player gets: ?f=aac|opus when it says; else AAC (MP4) for iPhone/iPad and Safari, which can't be
 * counted on for Opus in WebM; Opus for everyone else.
 */
function formatFor(req) {
  const f = new URL(req.url).searchParams.get("f");
  if (f === "aac" || f === "opus") return f;
  const ua = req.headers.get("user-agent") || "";
  return /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && /Safari/.test(ua) && !/Chrome|Chromium|Edg|Firefox/.test(ua)) ? "aac" : "opus";
}

async function audio(req, vid) {
  const prefer = formatFor(req);
  for (let attempt = 0; attempt < 2; attempt++) {
    const s = await yt.stream(vid, { fresh: attempt > 0, prefer });
    const range = yt.byteRange(req.headers.get("range"), s.size);
    if (range === false) return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${s.size}` } });
    const { start, end } = range || { start: 0, end: s.size - 1 };
    // always a Range upstream: without one googlevideo throttles to ~33 KB/s
    const up = await fetch(s.url, { headers: { Range: `bytes=${start}-${end}`, "User-Agent": s.ua }, signal: req.signal });
    if ((up.status === 403 || up.status === 410) && attempt === 0) {
      await up.body?.cancel();
      log(`stream ${vid}: googlevideo ${up.status}, new URL`);
      yt.forget(vid);
      continue;
    }
    if (up.status !== 200 && up.status !== 206) {
      await up.body?.cancel();
      throw new yt.YtError(`googlevideo answered ${up.status}`, 502);
    }
    const headers = {
      "Content-Type": s.mime, "Accept-Ranges": "bytes", "Content-Length": String(end - start + 1), "Cache-Control": "private, max-age=3600",
      ...(range ? { "Content-Range": `bytes ${start}-${end}/${s.size}` } : {}),
    };
    return new Response(req.method === "HEAD" ? null : up.body, { status: range ? 206 : 200, headers });
  }
  throw new yt.YtError("googlevideo refused the stream", 502);
}

// ---------------------------------------------------------------- the page
const TYPES = {
  html: "text/html; charset=utf-8", js: "text/javascript; charset=utf-8", css: "text/css; charset=utf-8",
  json: "application/json", webmanifest: "application/manifest+json", svg: "image/svg+xml", png: "image/png", ico: "image/x-icon",
};

async function file(req, path) {
  if (path === "/" || !path.includes(".")) path = "/index.html"; // the page routes itself (#/album/…)
  if (path.includes("..") || path.includes("\\") || path.includes("\0")) return new Response("no", { status: 400 });
  const url = new URL("." + path, PUBLIC);
  let st;
  try { st = await Deno.stat(url); } catch { return new Response("not found", { status: 404 }); }
  if (!st.isFile) return new Response("not found", { status: 404 });
  const etag = `W/"${st.mtime?.getTime() ?? 0}-${st.size}"`;
  const headers = { "Content-Type": TYPES[path.split(".").pop()] || "application/octet-stream", ETag: etag, "Cache-Control": "no-cache" };
  if (req.headers.get("if-none-match") === etag) return new Response(null, { status: 304, headers });
  return new Response(req.method === "HEAD" ? null : (await Deno.open(url)).readable, { headers });
}

// ---------------------------------------------------------------- routing
// The pages out there and the build each one runs: /api/version?have=<build> comes from every open page every
// 5 minutes and when it comes to the front. A client is the address it came from (Tailscale's own, or the LAN's)
// plus a short name for the device; a new client or a new build for one is logged once.
const clients = new Map(); // "who" -> { version, seen, first }
function device(ua = "") {
  const os = /iPhone/.test(ua) ? "iPhone" : /iPad/.test(ua) ? "iPad" : /Android/.test(ua) ? "Android"
    : /Mac OS X/.test(ua) ? "Mac" : /Windows/.test(ua) ? "Windows" : /Linux/.test(ua) ? "Linux" : "?";
  const app = /CriOS|Chrome\//.test(ua) ? "Chrome" : /Firefox|FxiOS/.test(ua) ? "Firefox" : /Safari/.test(ua) ? "Safari" : "?";
  return `${os} ${app}`;
}
function sawClient(req, info, have) {
  if (!have) return;
  if (have === "new") have = VERSION; // a page just loaded: it gets this build
  const fwd = req.headers.get("x-forwarded-for")?.split(",")[0].trim();
  const from = fwd || info?.remoteAddr?.hostname || "?";
  const who = `${from} ${device(req.headers.get("user-agent") || "")}`;
  const c = clients.get(who);
  if (!c || c.version !== have) log(`client ${who} runs ${have}${have === VERSION ? "" : ` (Pi: ${VERSION})`}`);
  clients.set(who, { version: have, seen: Date.now(), first: c?.first || Date.now() });
}
const clientList = () => [...clients].filter(([, c]) => Date.now() - c.seen < 24 * 3600e3)
  .map(([who, c]) => ({ who, version: c.version, current: c.version === VERSION, seenMinAgo: Math.round((Date.now() - c.seen) / 60e3) }));

async function handle(req, info) {
  const u = new URL(req.url);
  if (req.method !== "GET" && req.method !== "HEAD") return new Response("no", { status: 405 });
  try {
    const shut = await auth.gate(req, info, u); // sign-in with Google, when it's on (auth.js)
    if (shut) return shut;
    if (u.pathname === "/api/me") return json({ email: auth.who(req), signIn: auth.on() });
    const sm = /^\/stream\/([\w-]{11})$/.exec(u.pathname);
    if (sm) return await audio(req, sm[1]);
    const am = /^\/api\/(\w+)$/.exec(u.pathname);
    if (am) {
      if (!Object.hasOwn(api, am[1])) return json({ error: "unknown" }, 404);
      if (am[1] === "version") sawClient(req, info, u.searchParams.get("have") || "");
      return json(await api[am[1]](u.searchParams));
    }
    if (/^\/(stream|api)\//.test(u.pathname)) return json({ error: "not found" }, 404);
    return await file(req, decodeURIComponent(u.pathname));
  } catch (e) {
    if (e.name === "AbortError") return new Response(null, { status: 499 });
    const status = e instanceof yt.YtError ? e.status : 500;
    if (status >= 500) log(`${u.pathname}${u.search}: ${e.message}`);
    return json({ error: e.message }, status);
  }
}

// ---------------------------------------------------------------- the crawl
// The Pi learns more than what's been opened: every genre page (Apple's curators, YouTube Music's genre pages) is
// read and its playlists queued for the walk, behind anything someone opened. The walk is paced (explore.js), so a
// full crawl takes days to verify; the playlists' names are searchable at once. After start, then nightly at 04.
async function crawl() {
  if (ex.backgroundPaused()) return log(`crawl skipped: ${JSON.stringify(ex.walkState())}`);
  const t0 = Date.now();
  let n = 0;
  for (const id of Object.keys(GENRES)) {
    if (ex.backgroundPaused()) break; // a wall seen along the way
    try {
      ex.dress(await cached(`genre:${id}`, 6 * 60 * MIN, () => ex.genre(id)), false);
      n++;
    } catch (e) { log(`crawl ${id}: ${e.message}`); }
    await new Promise((r) => setTimeout(r, 5000));
  }
  log(`crawl: ${n} genre pages in ${Math.round((Date.now() - t0) / 1000)} s; walk ${JSON.stringify(ex.walkState())}`);
}
function nightly() {
  const at = new Date();
  at.setHours(4, 0, 0, 0);
  if (at.getTime() <= Date.now()) at.setDate(at.getDate() + 1);
  setTimeout(() => crawl().finally(nightly), at.getTime() - Date.now());
}

// HM_CRAWL=off: no crawl of the genre pages (a second installation at the same home address, a test). What
// someone opens is still checked and walked.
const CRAWL = env("HM_CRAWL", "on") !== "off";

if (import.meta.main) {
  if (CRAWL) {
    setTimeout(() => crawl(), 2 * MIN);
    nightly();
  } else log("crawl off (HM_CRAWL=off)");
  Deno.serve({ port: PORT, hostname: HOST, onListen: ({ hostname, port }) => log(`husmusikk on http://${hostname}:${port} (gl=${yt.config.gl})`) }, handle);
  if (LAN_PORT) {
    for (const a of lanAddresses()) {
      try { Deno.serve({ port: LAN_PORT, hostname: a, onListen: ({ hostname, port }) => log(`also on http://${hostname}:${port}`) }, handle); }
      catch (e) { log(`LAN ${a}:${LAN_PORT}: ${e.message}`); }
    }
  }
}
