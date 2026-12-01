# Husmusikk: how to work on it

Read `TODONT.md` before proposing anything structural.

## Layout

- `yt.js`: talking to YouTube. InnerTube calls, visitor identity, the player-client chain, stream lookup cache.
- `music.js`: pure parsers, WEB_REMIX JSON to `{song}` / `{card}` objects. No network, no Deno: tested under
  Deno and Node against `test/fixtures/` (real answers, trimmed, saved 2026-12-01 from Norway).
- `main.js`: `Deno.serve`. JSON API with a TTL cache (stale served if YouTube fails), `/stream/<id>` proxy, static `public/`.
- `public/`: the page. Vanilla JS, hash routes, no build step. Open pages reload themselves after a deploy:
  `deploy.sh` writes `version.txt` (`git describe --always --dirty`, plus a timestamp when dirty; gitignored),
  `/api/version` answers it, `checkVersion` in `app.js` reloads when it changed and the listener isn't playing.
  Commit before deploying so the version names a real commit.
- `explore.js`: content to browse: home, genre pages (`public/genres.js` is the map), Apple Music playlists made
  playable (each song verified with `match.js`), kept in `state/lists/`, walked in the background, playlist covers.
- `search.js`: the Pi's own search index (pure, from tabtabtab: folding, aliases, IDF, prefix, edit distance);
  `explore.js` feeds it (verified songs, checked lists, page cards, genres), `main.js` merges it with YouTube's.
- **The crawl** (`main.js`): every genre page after start and nightly at 04; its playlists go to the walk, which is
  paced to one YouTube search a second in the background (`pace()` in `explore.js`).
- `apple.js`: pure parsers for music.apple.com pages (`serialized-server-data`). `match.js`: the same-recording rule.
- `seed.js` + `seed/found.json.gz`: **the seed**, songs this Pi verified on YouTube Music (only hits, keyed like
  `state/found.json`), shipped in the repo so a new installation doesn't search them again from its own address.
  Read at start (`explore.loadSeed`, never overrides the server's own lookups). **Refresh it now and then** (not every
  commit: it's ~2 MB at 14k songs, maybe ~14 MB at 100k, and each refresh stays in git history):
  `deploy/deploy.sh`, then on the Pi `cd ~/husmusikk && ~/.deno/bin/deno run --allow-read=. --allow-write=./seed,./state seed.js`,
  then `scp radio-ai-9:husmusikk/seed/found.json.gz seed/` and commit. Documented only here (the owner's wish).
- `notify.js`: mail to the owner, SMTP (TLS/STARTTLS, AUTH PLAIN, no dependencies) or Brevo's API (`deno task alert-test`); does nothing unless configured.
- `check.js`: the live check. Run it on the Pi after any change to `yt.js` or `music.js`.

## Invariants (each one measured, 2026-12-01, from radio-ai-9)

- **Every player request carries `visitorData`** (context + `X-Goog-Visitor-Id`). Without one, VISIONOS
  answers `LOGIN_REQUIRED` "Sign in to confirm you're not a bot"; with one, OK in ~110 ms.
- **Always send a `Range` header to googlevideo.** Without one the download is throttled to ~33 KB/s
  (112 s for a 3.7 MB song); with `Range: bytes=0-<size-1>` the same file takes ~0.4 s. `main.js` turns
  a request with no Range into a full explicit range upstream.
- **Stream URLs only work from the address that asked for them**, so the audio must go through this
  server; the phone can never be handed a googlevideo URL.
- **Parse by structure, not by labels.** Unfiltered search is a flat list of rows (no shelves since late
  2026); a row's kind comes from `pageType` / `musicVideoType` / the presence of a `videoId`, and credits
  from which runs link to `UC…` (artist) or `MPRE…` (album). Texts like "Song • …" are localized.
- Songs come from the songs-filtered search (`params` in `main.js`): unfiltered rows often lack the artist.
- The server binds `127.0.0.1:8796` for `tailscale serve` (HTTPS :8444 on the tailnet) and, with `HM_LAN_PORT=8444`,
  plain HTTP on the same port number on every LAN address (found at start; the owner wants one port to remember).
  There is no login: home network and tailnet only. Don't expose it with Funnel or a router port without adding one.
- **The home address is shared with the household's own YouTube.** Background searches (walk, crawl) are paced to one a second,
  optionally capped per day (`HM_CRAWL_PER_DAY`; off since the owner doesn't use YouTube himself, 2026-12-01); the first sign of a wall (429/503, `LOGIN_REQUIRED`) stops all
  background work for 24 h (`yt.config.onWall` → `explore.wall`, kept in `state/crawl.json`). Never retry past a wall
  or fetch new visitor identities for the background. `/api/health` shows today's count and any pause.
  The first sign of a wall is also mailed (`notify.js`: SMTP, Gmail by default, or Brevo's HTTP API; secrets only in `/etc/husmusikk.env` on the Pi,
  root-only, never in the repo).
- **Format per player**: AAC (MP4) for iPhone/iPad/Safari, Opus (WebM) for the rest; `?f=aac|opus` on `/stream/<id>`
  decides for anything else (the kitchen radio). One player answer serves both (`yt.stream`).

- **Apple first, YouTube Music fills gaps** (the owner: "YouTube is a mess"). The page never names a source.
- **Nothing from Apple is shown unverified** (owner rule, see TODONT). Apple artwork is never shown (owner).
- **Answer at once, refresh behind**: home/genre/album/artist answers and kept Apple lists are served even when old;
  the fresh one is fetched in the background. State on disk: `found.json` (song lookups), `lists/`, `covers.json`, `pages.json`.
- **Open to the internet only with sign-in on** (`auth.js`, Docker/Caddy): `/api/*` and `/stream/*` are never
  served without a session, or the house becomes an open YouTube proxy. The page's own files stay open (public
  repo; a Home Screen app installs and its offline copy starts). Loopback without a proxy header passes (deploy
  checks). `sw.js` never treats `/auth/*` or a redirected answer as the page. Two installs: radio-ai-9 (systemd,
  Tailscale, sign-in off) until the move to 9c98 (Docker, `tommytube.duckdns.org`); `deploy.sh` is the Pi's.

## When YouTube breaks it

1. `deno task check` on the Pi says which step fails.
2. Player failures: update the client versions in `PLAYERS` (`yt.js`). TubeHaus' `ENG_PLAYERS` and yt-dlp's
   `_base.py` are where current values show up first.
3. Parser failures: save a fresh answer (see how `test/fixtures` were made: trim `menu`, tracking params)
   and fix `music.js` against it, with a test.

## Conventions

- **Server: the standard way, not home-made** (the owner, 2026-12-01). Where a problem has a solution everyone uses
  (SQLite for state, an OIDC proxy or library for sign-in, nodemailer for mail, a common router), use that, so the
  next reader recognises it instead of having to understand it. Small, well-known dependencies (npm:/jsr:) are
  fine; inventing our own version is not. The earlier "no dependencies" rule is gone; code written under it is
  being replaced (TODO.md "Standard parts").
- **Page: no framework, no build step.** Plain JS modules in `public/`; avoiding a heavy JavaScript stack in the
  browser was the point, and still is.
- Deno permissions stay narrow (`deno.json` tasks and the systemd unit list them).
- The radio station on the same Pi comes first: the unit runs at `Nice=5` with `MemoryMax=300M`.
