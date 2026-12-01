// YouTube Music's answers (WEB_REMIX client) turned into small plain objects for the page.
// Pure functions: no network, no Deno, so they test under any JS runtime against test/fixtures.
//
// A song:  { id, title, artist, artistId, album, albumId, len, art }
// A card:  { id, kind: "album" | "single" | "artist" | "playlist" | "video", title, sub, art }
// (a "video" card's id is a video id; every other card's id is a browse id)

export const VID_RE = /^[\w-]{11}$/;

/** every value stored under `key` anywhere below `o`, in document order (does not descend into matches) */
export function all(o, key, out = []) {
  if (Array.isArray(o)) for (const x of o) all(x, key, out);
  else if (o && typeof o === "object") for (const [k, v] of Object.entries(o)) k === key ? out.push(v) : all(v, key, out);
  return out;
}
export const first = (o, key) => all(o, key)[0];

/** YouTube's text in any of its forms: a string, simpleText, or runs */
export function txt(o) {
  if (typeof o === "string") return o;
  if (!o || typeof o !== "object") return "";
  if (typeof o.simpleText === "string") return o.simpleText;
  if (Array.isArray(o.runs)) return o.runs.map((r) => r?.text ?? "").join("");
  return "";
}

/** "1:02:03" -> 3723, "3:46" -> 226, anything else -> 0 */
export function secs(t) {
  if (typeof t !== "string" || !/^\d+(:\d{1,2}){1,2}$/.test(t.trim())) return 0;
  return t.trim().split(":").reduce((n, p) => n * 60 + Number(p), 0);
}

/** the largest picture in a thumbnail object; Google's resizable ones asked for at `size` px square */
export function art(o, size = 544) {
  const list = first(o, "thumbnails");
  if (!Array.isArray(list) || !list.length) return "";
  const best = list.reduce((a, b) => ((b?.width || 0) > (a?.width || 0) ? b : a));
  let u = best?.url || "";
  if (u.startsWith("//")) u = "https:" + u;
  // lh3/yt3.googleusercontent.com take their size in the URL: "=w60-h60-l90-rj"
  if (/googleusercontent\.com|ggpht\.com/.test(u)) u = u.replace(/=w\d+-h\d+[^/]*$/, `=w${size}-h${size}-l90-rj`);
  return u;
}

const pageType = (nav) => first(nav, "pageType") || "";
const KIND = {
  MUSIC_PAGE_TYPE_ALBUM: "album", MUSIC_PAGE_TYPE_AUDIOBOOK: "album", MUSIC_PAGE_TYPE_ARTIST: "artist",
  MUSIC_PAGE_TYPE_USER_CHANNEL: "artist", MUSIC_PAGE_TYPE_PLAYLIST: "playlist",
};

/** the runs of a row's flex columns after the title, flattened, with their link (if any) */
function byline(cols) {
  const out = [];
  for (const c of cols) for (const r of c?.musicResponsiveListItemFlexColumnRenderer?.text?.runs || []) out.push(r);
  return out;
}

/** artist(s), album and length out of runs like "Song • a-ha • Hunting High and Low • 3:46" */
function credits(runs) {
  const artists = [], ids = [];
  let album = "", albumId = "", len = 0;
  for (const r of runs) {
    const b = r?.navigationEndpoint?.browseEndpoint;
    const id = b?.browseId || "";
    if (id.startsWith("UC")) { artists.push(r.text); ids.push(id); }
    else if (id.startsWith("MPRE")) { album = r.text; albumId = id; }
    else if (!len && secs(r?.text)) len = secs(r.text);
  }
  return { artist: artists.join(", "), artistId: ids[0] || "", album, albumId, len };
}

/** a list row that plays (a song or a video), or null */
export function songRow(r) {
  const vid = r?.playlistItemData?.videoId || first(r?.flexColumns?.[0] || {}, "watchEndpoint")?.videoId
    || first(r?.overlay || r?.thumbnail || {}, "watchEndpoint")?.videoId;
  if (!VID_RE.test(vid || "")) return null;
  const cols = r.flexColumns || [];
  const title = txt(cols[0]?.musicResponsiveListItemFlexColumnRenderer?.text);
  if (!title) return null;
  const c = credits(byline(cols.slice(1)));
  if (!c.len) for (const f of r.fixedColumns || []) c.len ||= secs(txt(f?.musicResponsiveListItemFixedColumnRenderer?.text));
  const video = /OMV|UGC|PODCAST/.test(first(r, "musicVideoType") || "");
  return { id: vid, title, ...c, art: art(r.thumbnail, 226), video };
}

/** a list row that opens a page (album, artist, playlist), or null */
export function cardRow(r) {
  const b = r?.navigationEndpoint?.browseEndpoint;
  if (!b?.browseId) return null;
  const kind = KIND[pageType(b)];
  if (!kind) return null;
  const cols = (r.flexColumns || []).map((c) => txt(c?.musicResponsiveListItemFlexColumnRenderer?.text));
  return { id: b.browseId, kind, title: cols[0] || "", sub: cols.slice(1).join(" • "), art: art(r.thumbnail, 226) };
}

/** a tile in a carousel (artist page shelves) */
export function tile(t) {
  if (!t) return null;
  const nav = t.navigationEndpoint || {};
  const title = txt(t.title), sub = txt(t.subtitle), pic = art(t.thumbnailRenderer, 300);
  const w = nav.watchEndpoint;
  if (VID_RE.test(w?.videoId || "")) return { id: w.videoId, kind: "video", title, sub, art: pic };
  const b = nav.browseEndpoint;
  let kind = KIND[pageType(b)];
  if (!b?.browseId || !kind) return null;
  if (kind === "album" && /^(Single|EP)\b/.test(sub)) kind = "single";
  return { id: b.browseId, kind, title, sub, art: pic };
}

// ---------------------------------------------------------------- pages

/** unfiltered search: the artists, albums and playlists among its rows (its songs often lack the artist) */
export function searchCards(d) {
  const out = { artists: [], albums: [], playlists: [] };
  const top = first(d, "musicCardShelfRenderer");
  const seen = new Set();
  const add = (c) => {
    if (!c || seen.has(c.id)) return;
    seen.add(c.id);
    if (c.kind === "artist") out.artists.push(c);
    else if (c.kind === "album") out.albums.push(c);
    else if (c.kind === "playlist") out.playlists.push(c);
  };
  if (top) {
    const b = first(top.title, "browseEndpoint");
    const kind = KIND[pageType(b)];
    if (b?.browseId && kind) add({ id: b.browseId, kind, title: txt(top.title), sub: txt(top.subtitle), art: art(top.thumbnail, 226) });
  }
  for (const r of all(d, "musicResponsiveListItemRenderer")) add(cardRow(r));
  return out;
}

/** songs-filtered search: every row is a song with its artist, album and length */
export function searchSongs(d) {
  return all(d, "musicResponsiveListItemRenderer").map(songRow).filter(Boolean);
}

/** an album or playlist page: its header and tracks */
export function collection(d, id) {
  const h = first(d, "musicResponsiveHeaderRenderer") || first(d, "musicDetailHeaderRenderer")
    || first(d, "musicEditablePlaylistDetailHeaderRenderer") || {};
  const strap = h.straplineTextOne?.runs || [];
  const by = credits(strap);
  const pic = art(h.thumbnail, 544);
  const title = txt(h.title);
  const shelf = first(d, "musicShelfRenderer") || first(d, "musicPlaylistShelfRenderer") || d;
  const album = id.startsWith("MPRE");
  const songs = all(shelf, "musicResponsiveListItemRenderer").map(songRow).filter(Boolean).map((s) => album
    ? { ...s, artist: s.artist || by.artist, artistId: s.artistId || by.artistId, album: title, albumId: id, art: pic }
    : s);
  return {
    id, title, kind: album ? "album" : "playlist", sub: txt(h.subtitle), info: txt(h.secondSubtitle),
    artist: by.artist || txt(strap), artistId: by.artistId, art: pic, songs,
  };
}

/** an artist page: name, picture, top songs, shelves, radio */
export function artist(d, id) {
  const h = first(d.header || {}, "musicImmersiveHeaderRenderer") || first(d.header || {}, "musicVisualHeaderRenderer") || {};
  const name = txt(h.title);
  const songShelf = first(d, "musicShelfRenderer");
  const songs = all(songShelf || {}, "musicResponsiveListItemRenderer").map(songRow).filter(Boolean)
    .map((s) => ({ ...s, artist: s.artist || name, artistId: s.artistId || id }));
  const allSongs = first(songShelf?.bottomEndpoint || songShelf?.title || {}, "browseId") || "";
  const shelves = [];
  for (const s of all(d, "musicCarouselShelfRenderer")) {
    const title = txt(s.header?.musicCarouselShelfBasicHeaderRenderer?.title);
    const items = (s.contents || []).map((c) => tile(c?.musicTwoRowItemRenderer)).filter(Boolean);
    if (title && items.length) shelves.push({ title, items });
  }
  return {
    id, name, art: art(h.thumbnail, 1080), about: txt(first(d, "musicDescriptionShelfRenderer")?.description) || txt(h.description),
    audience: txt(h.monthlyListenerCount) || txt(first(h.subscriptionButton || {}, "subscriberCountText")),
    radioId: first(h.startRadioButton || {}, "playlistId") || "", shuffleId: first(h.playButton || {}, "playlistId") || "",
    allSongsId: allSongs, songs, shelves,
  };
}

/** a watch queue (a song's radio, an artist's radio or shuffle) as songs; live streams (no length) left out */
export function queue(d) {
  const out = [];
  for (const p of all(d, "playlistPanelVideoRenderer")) {
    if (!VID_RE.test(p.videoId || "") || !p.lengthText) continue;
    const c = credits(p.longBylineText?.runs || []);
    out.push({
      id: p.videoId, title: txt(p.title), artist: c.artist || txt(p.shortBylineText), artistId: c.artistId,
      album: c.album, albumId: c.albumId, len: secs(txt(p.lengthText)), art: art(p.thumbnail, 544),
      video: /OMV|UGC/.test(first(p, "musicVideoType") || ""),
    });
  }
  return out;
}

/** search-box suggestions: plain text only */
export function suggestions(d) {
  return all(d, "searchSuggestionRenderer").map((s) => txt(s.suggestion)).filter(Boolean);
}
