// Apple Music pages (trimmed, saved 2026-12-01, storefront no) and the same-recording check.
// Runs under both `deno test` and `node --test`.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as A from "../apple.js";
import * as M from "../match.js";

const page = (n) => A.pageData(readFileSync(new URL(`./fixtures/${n}.html`, import.meta.url), "utf8"));

test("an Apple playlist: header and every track", () => {
  const p = A.playlist(page("apple-playlist"), "pl.f4d106fed2bd41149aaacabb233eb5eb");
  assert.equal(p.title, "Today’s Hits");
  assert.equal(p.sub, "Apple Music Hits");
  assert.match(p.info, /biggest songs/);
  assert.match(p.art, /^https:\/\/.*mzstatic\.com\/.*\/544x544bb\.jpg$/);
  assert.equal(p.tracks.length, 83);
  assert.deepEqual(p.tracks[0], { aid: "6812477290", title: "Last Thing You Need", artist: "Morgan Wallen", album: "Grand Theft Auto VI: The Album", len: 196 });
  assert.ok(p.tracks.every((t) => t.title && t.artist && t.len > 30));
});

test("a curator page: shelves of playlists only", () => {
  const s = A.shelves(page("apple-curator-sing"));
  assert.deepEqual(s.map((x) => x.title), ["Made to Sing", "Sing by Genre", "Sing by Decade", "Sing by Artist"]);
  const c = s[0].items[0];
  assert.equal(c.kind, "playlist");
  assert.match(c.id, /^pl\.[0-9a-f]{32}$/);
  assert.ok(c.title && c.art.includes("300x300"));
});

test("not Apple's page: no data", () => {
  assert.equal(A.pageData("<html>nope</html>"), null);
});

const yt = (title, artist, len, video = false) => ({ id: "x", title, artist, len, video });

test("same recording: artist, title and length all agree", () => {
  const t = { title: "Last Christmas (Single Version)", artist: "Wham!", len: 263 };
  assert.equal(M.pick(t, [yt("Last Christmas (Single Version)", "Wham!", 287), yt("Last Christmas", "Wham!", 263)])?.len, 263);
  assert.ok(M.same({ title: "Rockin' Around the Christmas Tree", artist: "Brenda Lee", len: 126 }, yt("Rockin' Around The Christmas Tree", "Brenda Lee", 127)));
  assert.ok(M.same({ title: "Golden (feat. X)", artist: "HUNTR/X, EJAE & Audrey Nuna", len: 194 }, yt("Golden", "HUNTR/X", 194)));
  assert.ok(M.same({ title: "Påtå", artist: "Kjartan Lauritzen", len: 180 }, yt("Pata", "Kjartan Lauritzen", 181)));
});

test("not the same: other artist, other length, video, another version, no artist", () => {
  const t = { title: "Last Christmas", artist: "Wham!", len: 263 };
  assert.ok(!M.same(t, yt("Last Christmas", "Taylor Swift", 263)));
  assert.ok(!M.same(t, yt("Last Christmas", "Wham!", 290)));
  assert.ok(!M.same(t, yt("Last Christmas", "Wham!", 263, true)));
  assert.ok(!M.same(t, yt("Last Christmas (Live)", "Wham!", 264)));
  assert.ok(!M.same(t, yt("Last Christmas (Karaoke Version)", "Wham!", 263)));
  assert.ok(!M.same(t, yt("Last Christmas", "", 263)));
  assert.ok(!M.same({ title: "Mix Tape", artist: "A", len: 200 }, yt("Mix Tape (Remix)", "A", 200)));
});

test("rows without an artist that would match are the ones to ask about", () => {
  const t = { title: "Santa Lucia", artist: "Svingenkoret", len: 195 };
  const u = M.unsure(t, [yt("Santa Lucia", "", 195), yt("Santa Lucia (Instrumental)", "", 196), yt("Santa Lucia", "", 222)]);
  assert.equal(u.length, 1);
  assert.equal(u[0].len, 195);
});

test("one version each: live dropped when a studio version is there, other versions kept", () => {
  const s = (id, title) => ({ id, title });
  const got = M.oneEach([
    s("1", "Tennessee Whiskey"),
    s("2", "Think I'm In Love With You (Live From The 59th ACM Awards)"), // more popular than the studio one
    s("3", "Starting Over"),
    s("4", "Think I'm In Love With You"),
    s("5", "Tennessee Whiskey Live"),
    s("6", "Starting Over (Remix)"),
    s("7", "Live Forever"),
    s("8", "Midnight Train (Live)"), // the only version
    s("9", "Starting Over - Live at Red Rocks"),
    s("10", "I Live My Life"),
  ]).map((x) => x.id);
  assert.deepEqual(got, ["1", "4", "3", "6", "7", "8", "10"]);
});

test("seed: a verified song packs and unpacks unchanged", async () => {
  const { pack, unpack } = await import("../seed.js");
  const s = { id: "HzdD8kbDzZA", title: "Take on Me", artist: "a-ha", artistId: "UCx00XxqRCfPS6zaTzRm3H2A", album: "Hunting High and Low", albumId: "MPREb_x", len: 226, art: "https://lh3.googleusercontent.com/x=w226-h226-l90-rj", video: false };
  assert.deepEqual(unpack(pack(s)), s);
});
