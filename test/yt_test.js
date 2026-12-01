import { test } from "node:test";
import assert from "node:assert/strict";
import { byteRange, pickAudio } from "../yt.js";

test("byteRange", () => {
  assert.equal(byteRange(null, 1000), null);
  assert.equal(byteRange("bytes=", 1000), null);
  assert.equal(byteRange("items=0-1", 1000), null);
  assert.deepEqual(byteRange("bytes=0-", 1000), { start: 0, end: 999 });
  assert.deepEqual(byteRange("bytes=100-199", 1000), { start: 100, end: 199 });
  assert.deepEqual(byteRange("bytes=900-5000", 1000), { start: 900, end: 999 });
  assert.deepEqual(byteRange("bytes=-100", 1000), { start: 900, end: 999 });
  assert.deepEqual(byteRange("bytes=-5000", 1000), { start: 0, end: 999 });
  assert.equal(byteRange("bytes=1000-", 1000), false);
  assert.equal(byteRange("bytes=500-400", 1000), false);
});

test("pickAudio: Opus first, AAC on request, no dubs, no DRC", () => {
  const f = (itag, extra = {}) => ({ itag, url: "u" + itag, mimeType: itag === 140 ? "audio/mp4" : "audio/webm", contentLength: "100", ...extra });
  const formats = [{ itag: 137, url: "v", mimeType: "video/mp4", contentLength: "9" }, f(140), f(251, { isDrc: true }), f(251), f(250)];
  assert.equal(pickAudio(formats).itag, 251);
  assert.equal(pickAudio(formats).isDrc, undefined);
  assert.equal(pickAudio(formats, "aac").itag, 140);
  const dubbed = [f(251, { audioTrack: { audioIsDefault: false } }), f(140, { audioTrack: { audioIsDefault: true } })];
  assert.equal(pickAudio(dubbed).itag, 140);
  assert.equal(pickAudio([]), null);
});
