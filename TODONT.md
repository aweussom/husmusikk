# TODONT

Things tried that didn't work, or work but aren't worth it. What was tried, the verdict, and why not.

## A pure browser app talking to YouTube directly (no server)

**Tried:** reading TubeHaus to see if the same could run as a web app alone on the phone (2026-12-01).
**Verdict:** not possible.
**Why not:** `youtube.com/youtubei/*` and `music.youtube.com/youtubei/*` send no CORS headers for other
origins, so a page can't even search. A page also can't set `Origin` or (in Chrome) `User-Agent`, which
the stream clients (VISIONOS etc.) need to match, and stream URLs are tied to the IP that asked. Every
working TubeHaus client has a native side or a server. Hence this Pi proxy.

## Fetching googlevideo without a Range header

**Tried:** a plain GET of an audio URL (2026-12-01, from the Pi).
**Verdict:** never; always send `Range`.
**Why not:** throttled to ~33 KB/s: a 3.7 MB song took 112 s. With `Range: bytes=0-<size-1>` the same file
took 0.41 s (9.3 MB/s); an open-ended `bytes=0-` 0.54 s; 256 KB chunks only 1.8 MB/s (per-request
overhead). So: one explicit full range, no chunking.

## Player requests without a visitor identity

**Tried:** VISIONOS `player` with no `visitorData` (2026-12-01).
**Verdict:** always send one.
**Why not:** `LOGIN_REQUIRED` "Sign in to confirm you're not a bot" on the first try. The same request with a
fresh `visitor_id` was OK in 110 ms.

## Grouping unfiltered search results by shelf title

**Tried:** reading `musicShelfRenderer` titles ("Songs", "Albums") as TubeHaus' notes describe (2026-12-01).
**Verdict:** gone; classify rows by structure.
**Why not:** YouTube Music's unfiltered search now returns a flat list of `itemSectionRenderer` rows with no
shelf renderers at all, and its song rows often have no artist ("Song • 3:46"). Artists/albums come from
the unfiltered search, songs from the songs-filtered one.

## Showing Apple Music's playlist artwork

**Tried:** Apple's own playlist pictures on the cards and the playlist page (2026-12-01).
**Verdict:** not shown.
**Why not:** the owner: "I hate the Apple graphics". A playlist's cover is now a 2×2 of the YouTube Music album
covers of its first four songs from different albums (`mosaic()` in `explore.js`), or its name drawn on a
gradient until the Pi has checked it.

## A cover-only background walk (four songs per playlist)

**Tried:** walking the listed playlists only far enough to find four albums for the cover (4–6 lookups each).
**Verdict:** replaced by checking whole playlists in the walk.
**Why not:** opening a playlist still had to check all its songs (~0.9 s with the song cache warm, ~13 s cold
for 100 songs). Checking the whole list in the walk and keeping it in `state/lists/` makes opening 3.5 ms. Cost:
a cold walk takes ~35 s per playlist (4 lookups at a time, 1.5 s pause between lists); most songs repeat across
lists, so it speeds up.

## Showing songs from another service before they're verified on YouTube Music

**Tried:** not tried, ruled out by the owner up front (2026-12-01): "Do not add anything from Apple Playlists that
we cannot verify is available on YouTube Music."
**Verdict:** never; `match.js` decides. Artist, title and length (±max(4 s, 3%)) must agree, and neither title may be
another version (live, remix, acoustic, karaoke…). A search row without an artist is checked on the song's own
watch page first.

## Matching every search word as a prefix

**Tried:** tabtabtab's rule as is: in queries of up to three words, each word also matches every longer word that
starts with it (2026-12-01).
**Verdict:** only for words the index doesn't know as they are.
**Why not:** "jul" gave "Substitution (feat. Julian Perretta)" and "4th of July" ahead of Christmas songs. A known
word now matches only itself (and its aliases); an unknown one ("molde", half-typed) as a prefix.

## Correcting a misspelt word from the Pi's index when YouTube Music found something

**Tried:** replacing a word the index doesn't know with the nearest known one, always (2026-12-01).
**Verdict:** only when YouTube Music's search came back empty.
**Why not:** the index only knows what the Pi has seen; "kjartan pata" became "kjartan papa". YouTube Music does
its own spelling correction over everything.

## Crawling from the other computers at home, then merging

**Proposed** (2026-12-01): run the walk on the workstation and other Tailscale machines too, and merge their
`found.json` into the Pi's.
**Verdict:** no.
**Why not:** every computer at home leaves through the same public address (the router's NAT), so to YouTube it's
the same address, only busier. That address is shared with the household's ordinary YouTube, and a wall would land
on everyone's. Cloud machines are worse (datacenter addresses are walled first); machines on someone else's network
put the risk on them. The merge itself would be trivial (a union of lookups); the address is the problem.

## Unlimited background crawling at a polite pace

**Tried:** one YouTube search a second, around the clock, until all 2,311 crawled playlists were verified (~38 h).
**Verdict:** stopped for 24 h at the first sign of a wall; the daily cap exists (`TT_CRAWL_PER_DAY`) but is off.
**Update 2026-12-01 13:40:** the owner turned the cap off: nobody in the house uses YouTube directly, so the shared-
address risk is theirs to take, and they'll deal with a wall if one comes. The circuit breaker stays.
**Why not:** a review pointed out that sustained 24/7 volume from a residential address is the pattern bot checks
look for, and the address is the household's [INFERRED: not measured; no wall seen in the first day's logs]. Nothing
the listener does is capped; playlists on pages the listener opens go to the front of the queue.
**Measured 2026-12-01 13:35** (228 lists checked): each new list still needs ~57 new lookups (58.0 for the first half,
59.5 for the second, 56.2 for the last quarter; 73% of track slots are unique). ~2,080 lists left ≈ 115,000 lookups,
so the full crawl takes **3–4 months** at 1,000 a day (instead of ~38 h uncapped).

## Brevo's API for the alert mail

**Tried:** Brevo's transactional HTTP API with the API key in `C:\devel\aweussom\BREVO.ini` (2026-12-01).
**Verdict:** not the default; Gmail over SMTP is.
**Why not:** Brevo answered "API Key is not enabled" (the key is switched off in the account, likely why Brevo
"stopped working" earlier). The owner: "my gmail works fine". `notify.js` speaks SMTP itself (Gmail with an app
password, tested to AUTH on 465 and 587), and keeps the Brevo path for when a key is enabled.

## Rewriting state/found.json every 5 seconds

**Verdict: replaced (2026-12-01).** The whole map of song lookups (14 MB after a day's walk) was written again 5 s
after every new lookup, so while the background walk ran (one search a second) that was up to ~170 MB a minute to
the SD card; radio-ai-9's card had taken 54 GB in 15 days, most of it that. Now new lookups are appended to
`found.log` once a minute (183 lookups = 73 kB), compacted into `found.json` at start and past 4 MB, flushed on
SIGTERM. `covers.json` and `pages.json` also at most once a minute, written beside and renamed.

## SQLite in RAM (or on disk) for the crawl data

**Verdict: not now (2026-12-01).** Proposed when found.json's writes came up. The data is already in RAM (a `Map`,
and the search index built at start); nothing is read from disk while answering. A database in RAM still has to
be saved somewhere to survive a restart, which was the actual problem, and the append-only `found.log` (above)
fixed that. An SQLite *file* with WAL would write only changed pages too, but every access is by key, which a
`Map` does, and it would be the first dependency (`node:sqlite`/jsr) in a deliberately dependency-free server.
Revisit if search or filtering ever needs real queries.
**Update 2026-12-01 (reversed):** the "first dependency" argument is gone: the owner wants the server built the
standard way, not dependency-free (CLAUDE.md Conventions). SQLite *on disk* (WAL) is the standard answer for this
kind of state, and `found.log` is a home-made write-ahead log. Planned: TODO.md "Standard parts", item 2. Still
not "SQLite in RAM": the RAM part was never the problem.

## youtubei.js instead of yt.js

**Verdict: no (2026-12-01).** Proposed under "standard parts": youtubei.js (LuanRT) is the library most JS projects
use for YouTube's InnerTube. But playback here depends on a tuned chain of side-door player clients (VISIONOS →
IOS_PRODUCER → ANDROID_VR, plain URLs, no PO token) that TubeHaus worked out and keeps working; a general library's
defaults may need PO tokens or other clients, and swapping it in would mean chasing YouTube's changes on a second
front. The owner: borrow from TubeHaus as far as possible instead. `yt.js` stays a port of TubeHaus' engine, and
`.github/workflows/tubehaus-watch.yml` opens an issue when TubeHaus changes it.

## Let's Encrypt through ports 80/443 at home

**Verdict: blocked by the ISP (2026-12-01).** With the router (EdgeRouter Lite) forwarding 80 and 443 to 9c98,
Let's Encrypt got "Timeout during connect" on both, the router's counters didn't move during its attempts, and
tcpdump on 9c98 saw nothing arrive; high ports (the radio Pis' 448/449) do get through. Instead: the certificate by
DNS challenge at DuckDNS (`deploy/Dockerfile.caddy`, `TT_ACME_DNS`), and port 8443 forwarded to 9c98's 443:
`https://tommytube.duckdns.org:8443`. Obtained at the first try. (Also tripped on: the port 80 rule pointed at
172.17.162.2 instead of 172.16.172.2.) Cloudflare Tunnel would avoid the port in the address but needs a domain on
Cloudflare and puts a third party in the audio path; not needed while 8443 works.

## MiniSearch's `discard()` (or `replace()`) for an index that keeps growing

**Verdict: crashed the server (2026-12-02).** `discard` only marks a document; MiniSearch then vacuums the index in
the background, in batches with pauses between. The walk adds a verified song about once a second, and an add
between two batches broke the vacuum's walk of the tree: `TypeError: Cannot read properties of undefined (reading
'keys')` in `TreeIterator.dive`, uncaught, so the container restarted in a loop until the fix. Instead: `remove()`
with exactly the fields that were added (search.js recomputes them from the stored doc), which leaves nothing to
vacuum, and `autoVacuum: false`.

## Following TubeHaus' SABR, captions and slow-connection changes

- **Tried:** reading TubeHaus' server changes from 2026-12-01 to 12-05 (55 commits, the server split into
  `server/parts/`, watch issues #1–#3) for anything `yt.js` / `/stream` should take over.
- **Verdict:** nothing to port (2026-12-05). The parts `yt.js` comes from are unchanged: the player clients and
  their versions (`ENG_PLAYERS`, `MUSIC_CLIENT`), `it_call`, the visitor, `googlevideo.py`'s Range handling.
- **Why not:** the rest is for video, not songs. SABR (`sabr.mjs`): we play plain audio files. Captions from
  ANDROID_VR: we have none. `yt_region` (US for countries YouTube doesn't serve): Norway is served. The slow-connection
  switch and the mid-stream resume (#286) are for long videos over WARP; a song is 3–10 MB and arrives in ~0.4 s with
  a Range, our `/stream` passes each piece on as it comes (`up.body`), and the player asks again with a Range if one
  is cut. No `stream` errors in the server's log in the 72 hours before. The bot-check pause (#184) we already have
  in a stricter form: the first wall stops all background work for 24 h.
