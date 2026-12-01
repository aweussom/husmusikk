// Live check: the whole chain against real YouTube, one line each. Run where the server runs (the stream
// URLs are tied to the address that asked): `deno task check`. Exit code 1 when anything fails.
import * as yt from "./yt.js";
import * as m from "./music.js";

yt.config.gl = Deno.env.get("HM_GL") ?? "NO";
yt.config.log = () => {};
let failed = 0;
async function step(name, fn) {
  const t = performance.now();
  try {
    const note = await fn();
    console.log(`ok   ${name.padEnd(10)} ${String(Math.round(performance.now() - t)).padStart(5)} ms  ${note}`);
  } catch (e) {
    failed++;
    console.log(`FAIL ${name.padEnd(10)} ${String(Math.round(performance.now() - t)).padStart(5)} ms  ${e.message}`);
  }
}
const must = (cond, msg) => { if (!cond) throw new Error(msg); };

let song, album, artist;
await step("visitor", async () => { const v = await yt.visitorId(); must(v, "none"); return v.slice(0, 12) + "…"; });
await step("songs", async () => {
  const s = m.searchSongs(await yt.call("search", { query: "a-ha take on me", params: "EgWKAQIIAWoQEBAQBRAJEAoQBBAVEA4QEQ==" }, { music: true }));
  must(s.length >= 5, `${s.length} songs`);
  song = s[0];
  must(song.artist && song.len, "no artist or length");
  return `${s.length} songs, first "${song.title}" by ${song.artist}`;
});
await step("search", async () => {
  const c = m.searchCards(await yt.call("search", { query: "a-ha" }, { music: true }));
  must(c.artists.length && c.albums.length, `${c.artists.length} artists, ${c.albums.length} albums`);
  artist = c.artists[0];
  album = c.albums[0];
  return `${c.artists.length} artists, ${c.albums.length} albums`;
});
await step("album", async () => {
  const a = m.collection(await yt.call("browse", { browseId: album.id }, { music: true }), album.id);
  must(a.songs.length, "no tracks");
  return `"${a.title}" ${a.songs.length} tracks`;
});
await step("artist", async () => {
  const a = m.artist(await yt.call("browse", { browseId: artist.id }, { music: true }), artist.id);
  must(a.songs.length && a.radioId, "no songs or radio");
  return `${a.name}: ${a.songs.length} top songs, ${a.shelves.length} shelves`;
});
await step("radio", async () => {
  const q = m.queue(await yt.call("next", { videoId: song.id, playlistId: "RDAMVM" + song.id }, { music: true }));
  must(q.length >= 10, `${q.length} songs`);
  return `${q.length} songs`;
});
let s;
await step("player", async () => { s = await yt.stream(song.id); return `${s.client}, ${s.mime}, ${(s.size / 1e6).toFixed(1)} MB`; });
await step("stream", async () => {
  must(s, "no player");
  const at = Math.floor(s.size * 0.7);
  const r = await fetch(s.url, { headers: { Range: `bytes=${at}-${at + 262143}`, "User-Agent": s.ua } });
  const n = (await r.arrayBuffer()).byteLength;
  must(r.status === 206 && n === 262144, `${r.status}, ${n} bytes`);
  return `256 KB at 70 %`;
});
Deno.exit(failed ? 1 : 0);
