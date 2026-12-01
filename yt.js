// Talking to YouTube: InnerTube calls, the visitor identity, and the player-client chain that gives
// plain audio URLs. Ported from TubeHaus (server/tubehaus_server.py: it_call, eng_visitor, eng_reroll,
// ENG_PLAYERS, _eng_player, yt_call), music-only and without SABR/BotGuard or WARP.
//
// Invariants (measured 2026-12-01 from the Pi, see CLAUDE.md):
//  * every player request carries a visitorData, or YouTube answers "Sign in to confirm you're not a bot";
//  * stream URLs only play from the address that asked for them, so the audio goes through this server;
//  * a googlevideo GET without a Range header is throttled to ~33 KB/s; with one it is ~9 MB/s.

const BROWSER_UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36";
const WEB = { clientName: "WEB", clientVersion: "2.20260708.00.00" };
const REMIX = { clientName: "WEB_REMIX", clientVersion: "1.20261104.00.00" };

// (context.client, X-YouTube-Client-Name, User-Agent), tried in order. When YouTube stops answering one,
// its version is the first thing to update (TubeHaus keeps the same table, and yt-dlp is the upstream).
export const PLAYERS = [
  [{ clientName: "VISIONOS", clientVersion: "1.02", deviceMake: "Apple", deviceModel: "RealityDevice17,1", osName: "visionOS", osVersion: "26.5.23O471" },
    101, "Mozilla/5.0 (Macintosh; Intel Mac OS X 15_7_3) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15"],
  [{ clientName: "IOS_PRODUCER", clientVersion: "0.147.945", deviceMake: "Apple", deviceModel: "iPhone16,2", osName: "iPhone", osVersion: "18.3.2.22D82" },
    92, "com.google.ios.youtubeproducer/0.147.945 (iPhone16,2; U; CPU iOS 18_3_2 like Mac OS X;)"],
  [{ clientName: "ANDROID_VR", clientVersion: "1.65.10", deviceMake: "Oculus", deviceModel: "Quest 3", androidSdkVersion: 32, osName: "Android", osVersion: "12L" },
    28, "com.google.android.apps.youtube.vr.oculus/1.65.10 (Linux; U; Android 12L; eureka-user Build/SQ3A.220605.009.A1) gzip"],
];

export class YtError extends Error {
  /** status: the HTTP status this server should answer with */
  constructor(msg, status = 502) { super(msg); this.status = status; }
}

export const config = {
  hl: "en",
  gl: "NO",
  stateFile: "", // where the visitor identity is kept between restarts ("" = memory only)
  log: (...a) => console.log(new Date().toISOString(), ...a),
  /** told about every sign of a wall (429/503 from InnerTube, LOGIN_REQUIRED on a player): the background stops */
  onWall: (_why) => {},
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------------------------------------------------------------- visitor identity
let visitor = null;
const rerolls = []; // times of the last identity replacements

async function loadVisitor() {
  if (!config.stateFile || !globalThis.Deno) return null;
  try {
    const s = JSON.parse(await Deno.readTextFile(config.stateFile));
    return s.visitorData && Date.now() / 1000 - (s.at || 0) < 7 * 86400 ? s.visitorData : null;
  } catch { return null; }
}

async function fetchVisitor() {
  try {
    const d = await call("visitor_id", {}, { visitor: false });
    const v = d?.responseContext?.visitorData;
    if (v && config.stateFile && globalThis.Deno) {
      await Deno.writeTextFile(config.stateFile, JSON.stringify({ visitorData: v, at: Math.floor(Date.now() / 1000) })).catch(() => {});
    }
    return v || null;
  } catch (e) {
    config.log("visitor FAIL", e.message);
    return null;
  }
}

let visitorPending = null;
export function visitorId() {
  if (visitor) return visitor;
  visitorPending ||= (async () => (visitor = (await loadVisitor()) || (await fetchVisitor())))().finally(() => (visitorPending = null));
  return visitorPending;
}

/** a new identity for a walled one; at most twice in six hours, so a walled address can't loop */
async function reroll() {
  const now = Date.now();
  while (rerolls.length && now - rerolls[0] > 6 * 3600e3) rerolls.shift();
  if (rerolls.length >= 2) return false;
  const v = await fetchVisitor();
  if (!v) return false;
  rerolls.push(now);
  visitor = v;
  config.log("new visitor identity");
  return true;
}

// ---------------------------------------------------------------- InnerTube
/**
 * One InnerTube POST. 429/503 wait 1-2 s, then 3-6 s.
 * opts: { music: true } for music.youtube.com with WEB_REMIX, or { client, cid, ua } for a player client.
 */
export async function call(endpoint, body, { music = false, client, cid = 1, ua = BROWSER_UA, visitor: withVisitor = true, timeout = 15000 } = {}) {
  client ||= music ? REMIX : WEB;
  const v = withVisitor ? await visitorId() : null;
  const host = music ? "music.youtube.com" : "www.youtube.com";
  const ctx = { ...client, hl: config.hl, gl: config.gl, ...(music ? {} : { userAgent: ua }), ...(v ? { visitorData: v } : {}) };
  const headers = {
    "Content-Type": "application/json", "User-Agent": ua, "X-YouTube-Client-Name": String(music ? 67 : cid),
    "X-YouTube-Client-Version": client.clientVersion, Origin: `https://${host}`, Referer: `https://${host}/`,
    "Accept-Language": config.hl, ...(v ? { "X-Goog-Visitor-Id": v } : {}),
  };
  const data = JSON.stringify({ context: { client: ctx }, ...body });
  for (let attempt = 0; attempt < 3; attempt++) {
    let r;
    try {
      r = await fetch(`https://${host}/youtubei/v1/${endpoint}?prettyPrint=false`, { method: "POST", headers, body: data, signal: AbortSignal.timeout(timeout) });
    } catch (e) {
      if (attempt < 1) continue;
      throw new YtError(`No connection to YouTube (${e.name})`, 502);
    }
    if (r.status === 429 || r.status === 503) config.onWall(`${endpoint} answered ${r.status}`);
    if ((r.status === 429 || r.status === 503) && attempt < 2) {
      await r.body?.cancel();
      await sleep(attempt === 0 ? 1000 + Math.random() * 1000 : 3000 + Math.random() * 3000);
      continue;
    }
    if (r.status === 400 || r.status === 404) { await r.body?.cancel(); throw new YtError("YouTube didn't find that", 404); }
    if (r.status >= 300) { await r.body?.cancel(); throw new YtError(`YouTube answered ${r.status}`, 502); }
    try { return await r.json(); } catch { throw new YtError("YouTube sent something that isn't JSON", 502); }
  }
  throw new YtError("YouTube is busy", 502);
}

// ---------------------------------------------------------------- the player chain
const walled = (d) => {
  const ps = d?.playabilityStatus || {};
  return ps.status === "LOGIN_REQUIRED" && !/\bage\b/i.test(ps.reason || "");
};
const playable = (d) => d?.playabilityStatus?.status === "OK" && (d.streamingData?.adaptiveFormats || []).some((f) => f.url);

/** the first player answer with plain stream URLs; all walled -> a new visitor identity, once */
async function askPlayers(vid) {
  let firstRefusal = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    let allWalled = true;
    for (const [client, cid, ua] of PLAYERS) {
      let d;
      try {
        d = await call("player", { videoId: vid, contentCheckOk: true, racyCheckOk: true }, { client, cid, ua, timeout: 20000 });
      } catch (e) {
        if (e.status === 404) throw e;
        firstRefusal ||= { playabilityStatus: { status: "ERROR", reason: e.message } };
        allWalled = false;
        continue;
      }
      if (playable(d)) return { d, client: client.clientName, ua };
      if (!walled(d)) { allWalled = false; if (!firstRefusal || walled(firstRefusal)) firstRefusal = d; }
      else { firstRefusal ||= d; config.onWall(`${client.clientName} player: LOGIN_REQUIRED`); }
    }
    if (!allWalled || attempt > 0 || !(await reroll())) break;
  }
  const ps = firstRefusal?.playabilityStatus || {};
  throw new YtError(ps.reason || ps.status || "YouTube gave no stream", walled(firstRefusal) ? 503 : 404);
}

/** pick the audio: Opus (251, ~130 kbit/s) when there is one, else AAC (140, 128 kbit/s), else the best audio */
export function pickAudio(formats, prefer = "opus") {
  const audio = (formats || []).filter((f) => f.url && f.mimeType?.startsWith("audio/") && !f.isDrc && Number(f.contentLength) > 0)
    .filter((f) => !f.audioTrack || f.audioTrack.audioIsDefault !== false); // the original-language track, not a dub
  const by = (itag) => audio.find((f) => f.itag === itag);
  const pick = prefer === "aac" ? by(140) || by(251) : by(251) || by(140);
  return pick || audio.sort((a, b) => (b.bitrate || 0) - (a.bitrate || 0))[0] || null;
}

// video id -> { at, until, stream: {url, mime, size, ua, client, title, len} }; in-flight asks shared
const streams = new Map();
const pending = new Map();

/**
 * where to fetch a song's audio from, cached until shortly before its URL expires. prefer: "opus" (WebM, the
 * default) or "aac" (MP4: iPhone/Safari, and simple players); one player answer serves both.
 */
export async function stream(vid, { fresh = false, prefer = "opus" } = {}) {
  const both = await streamsFor(vid, fresh);
  return both[prefer] || both.opus;
}
function streamsFor(vid, fresh) {
  const hit = streams.get(vid);
  if (hit && !fresh && Date.now() < hit.until) return Promise.resolve(hit.stream);
  if (pending.has(vid)) return pending.get(vid);
  const p = (async () => {
    const t0 = Date.now();
    const { d, client, ua } = await askPlayers(vid);
    const make = (f) => f && {
      url: f.url, mime: f.mimeType.split(";")[0], size: Number(f.contentLength), itag: f.itag, ua, client,
      title: d.videoDetails?.title || "", len: Number(d.videoDetails?.lengthSeconds) || 0,
    };
    const opus = make(pickAudio(d.streamingData.adaptiveFormats, "opus")), aac = make(pickAudio(d.streamingData.adaptiveFormats, "aac"));
    if (!opus) throw new YtError("No audio for this video", 404);
    const expire = Number(new URL(opus.url).searchParams.get("expire")) * 1000 || Date.now() + 3600e3;
    const both = { opus, aac };
    streams.set(vid, { at: Date.now(), until: Math.min(expire - 10 * 60e3, Date.now() + 5 * 3600e3), stream: both });
    if (streams.size > 500) for (const [k, v] of streams) if (Date.now() > v.until || streams.size > 400) streams.delete(k);
    config.log(`player ${vid} ${client} itag ${opus.itag}/${aac?.itag} in ${Date.now() - t0} ms`);
    return both;
  })().finally(() => pending.delete(vid));
  pending.set(vid, p);
  return p;
}

export const forget = (vid) => streams.delete(vid);

/** "bytes=a-b" / "bytes=a-" / "bytes=-n" -> {start, end} in a file of `size` bytes; null = the whole file; false = unsatisfiable */
export function byteRange(header, size) {
  const r = /^bytes=(\d*)-(\d*)$/.exec((header || "").trim());
  if (!r || (r[1] === "" && r[2] === "")) return null;
  let start, end;
  if (r[1] === "") { start = Math.max(0, size - Number(r[2])); end = size - 1; }
  else { start = Number(r[1]); end = r[2] === "" ? size - 1 : Math.min(Number(r[2]), size - 1); }
  return start >= size || end < start ? false : { start, end };
}
