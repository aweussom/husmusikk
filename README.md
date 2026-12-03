# TommyTube

(Called Husmusikk until 2026-12-01.)

Music for the house, from a small computer at home: a Deno server and a web app for Android and iPhone, and for
any browser (a kitchen radio that is a Pi with a touch screen, a laptop). It runs in Docker, open to the internet
with a real certificate and sign-in with Google, so a phone away from home talks to the house directly.

- **Apple Music's editorial side**: charts (Top 100 Norway, Global, …), editorial playlists, genres and moods, and
  Apple's **Sing** lists, played from **YouTube Music**. Every song is checked to be the same recording on
  YouTube Music before it's shown; what can't be verified is left out, and the page says how many.
- **Radio that stays on topic**: a station is built from Apple's *similar artists* for the song's artist and their
  top songs (official audio, no live versions), not from YouTube's radio.
- Search with suggestions while typing, albums, artists, a queue, liked and disliked songs, your own playlists,
  lock-screen and headset controls, **offline** playlists. Several devices can play different things at once.

Your devices only talk to your server. The server asks YouTube Music and Apple Music the way their own web pages
and apps do and passes the audio through, so they see your home address, never your phone's. No YouTube or Apple
account, no ads; the Google account is only for signing in to your own server.

It's built from the usual parts, so there's little of its own to understand: **Caddy** (certificate, reverse
proxy), **oauth2-proxy** (sign-in with Google), and the server on **Hono**, **SQLite** (`node:sqlite`),
**MiniSearch** and **nodemailer**, about 1,850 lines of JavaScript. The page is plain JavaScript, no framework,
no build step.

The YouTube engine (visitor identity, the player-client chain, stream lookup) is ported from
[TubeHaus](https://github.com/biolend83/tubehaus) by biolend83 (AGPL-3.0), music-only. Thank you. A daily GitHub
Action opens an issue here when TubeHaus changes that code.

> **Mind:** this uses YouTube's and Apple's undocumented web interfaces. They change without notice, and using
> them this way is a grey area under their terms. It's meant for a household's own use. `deno task check` tells
> you which step broke when one does.

## Run your own

You need an always-on Linux machine at home with Docker (a Raspberry Pi 4 is plenty), a name for your home
address, and a Google account to make a sign-in client with. `compose.yaml` runs three containers:

- **caddy**: gets and renews a Let's Encrypt certificate, and asks oauth2-proxy before passing anything on.
- **oauth2-proxy**: sign-in with Google for the accounts you list. A Home Screen app or a kiosk signs in once;
  the cookie lasts a year. The page's own files stay open (they're this repo), so the app installs and its
  offline copy starts without a network. `/api` and `/stream` never answer without sign-in: open, the server
  would be a free YouTube proxy for anyone.
- **tommytube**: the server, as the host's user (uid 1000); its state in `state/tommytube.db`.

The ports, so the numbers below don't confuse:

| Port | Where | What |
|---|---|---|
| 443 (and 80) | the machine | Caddy: HTTPS (and HTTP, for Let's Encrypt and a redirect) |
| 443, or e.g. 8443 | the router, from outside | forwarded to the machine's 443; 8443 when the ISP blocks 443 |
| 8443 | the machine, optional | Caddy again (`TT_HTTPS_LAN_BIND`), when home DNS points the name straight at the machine |
| 8796 | inside Docker | the server itself; only Caddy talks to it |

1. **Docker** on the machine: `curl -fsSL https://get.docker.com | sh`, then `sudo usermod -aG docker $USER`.
2. **A name for your home address**: your own domain, or a free one at [DuckDNS](https://www.duckdns.org) kept up
   to date by your router or a small script.
3. **Your router**: forward 80 and 443 to the machine, only once sign-in is configured.
   - **If your ISP blocks incoming 80 and 443** (Let's Encrypt says "Timeout during connect" and nothing
     arrives): get the certificate by DNS instead. With DuckDNS, `TT_ACME_DNS=acme_dns duckdns <token>` in `.env`
     (the Caddy image is built with that module), forward another port, e.g. 8443, to the machine's 443, and put
     the port in `TT_PUBLIC_URL` (`https://music.duckdns.org:8443`).
   - **Phones at home** use the same name. The router has to send it back inside (hairpin NAT / NAT loopback, on
     the Wi-Fi too), or your home DNS points the name at the machine (then also `TT_HTTPS_LAN_BIND=8443` when the
     public port isn't 443). Without either, at home the name reaches the router's own page.
4. **A Google sign-in client**: [console.cloud.google.com](https://console.cloud.google.com) → Google Auth
   Platform. *Branding*: a name and your e-mail. *Audience*: External, Testing, and the accounts that may sign in
   as test users. *Clients* → Create client → Web application, Authorized redirect URI
   `<TT_PUBLIC_URL>/oauth2/callback`.
5. **Settings**: `cp .env.example .env` (and `chmod 600 .env`), fill in `TT_SITE`, `TT_PUBLIC_URL`, the client id
   and secret, and `TT_COOKIE_SECRET` (`openssl rand -base64 32 | tr -- '+/' '-_'`). Set `TT_GL` if you're not in
   Norway: a two-letter country code, which decides what YouTube Music answers for and which Apple Music
   storefront is read. The accounts that may sign in go in `allowed-emails.txt`, one per line. Neither file goes
   into git.
6. **Start**: `TT_VERSION=$(git describe --always --dirty) docker compose up -d --build`. The first build of the
   Caddy image takes a few minutes on a Pi. Then `docker compose logs -f`, and open your address.
7. **On the phones**: open the address, sign in with Google, then:
   - **Android**: Chrome → menu → **Add to Home screen** → **Install**.
   - **iPhone**: Safari → Share → **Add to Home Screen**. iPhones get AAC instead of Opus, automatically; it
     plays on with the screen locked, with previous/next on the lock screen.
8. **Mail when YouTube walls** (optional): the first sign of a bot wall pauses the background for 24 h and mails
   you. In `.env`:
   - **Gmail**: `TT_SMTP_USER=you@gmail.com` and `TT_SMTP_PASS=` an [app password](https://myaccount.google.com/apppasswords)
     (needs 2-step verification). Any other SMTP server: also `TT_SMTP_HOST`, `TT_SMTP_PORT` (465 TLS, 587 STARTTLS).
   - **Brevo** or another provider: its SMTP server in `TT_SMTP_HOST` (Brevo: `smtp-relay.brevo.com`, port 587).
   - `TT_ALERT_TO`: where it goes (default: the SMTP account). Test:
     `docker compose exec tommytube deno task alert-test`.

**Update**: `git pull`, then the same line as in step 6. Open pages reload themselves at the next pause.
**Logs**: `docker compose logs -f tommytube`; `/api/health` lists the builds the pages out there run.

**On a Raspberry Pi**, be kind to the SD card: the server writes its database once a minute; Docker's logs can go
to a journal in RAM (`"log-driver": "journald"` in `/etc/docker/daemon.json`, `Storage=volatile` in journald), and
swap to zram only.

**To try it on your own machine first**: the test lines in `.env.example` (plain HTTP on `http://localhost:8080`),
with `http://localhost:8080/oauth2/callback` as a second redirect URI on the client, and `TT_CRAWL=off` if
another TommyTube already runs from the same home address.

**Moving from an older install**: copy its `state/` over. A `husmusikk.db` is taken over; JSON files from before
SQLite are imported on the first start and kept in `state/json-before-sqlite/`.

### Without Docker: Deno and Tailscale

The first way it ran, still there: no sign-in, so only on a private network.
[Tailscale](https://tailscale.com) gives the HTTPS an installable app needs. Away from home a phone may reach the
Pi only through one of Tailscale's relays, and a song can then take longer to start than to play; that's why it
moved to Docker.

1. **Deno 2**: `curl -fsSL https://deno.land/install.sh | sh`; copy the repo to `/home/pi/tommytube` and try
   `deno task start`, then `curl http://127.0.0.1:8796/api/health`.
2. **A service**: `deploy/tommytube.service` (user `pi`, low priority, a 300 MB memory cap). Mail settings go in
   `/etc/tommytube.env` (root-only), which the unit reads.
3. **HTTPS on your tailnet only**: `sudo tailscale serve --bg --https=8444 http://127.0.0.1:8796`, then
   `https://<machine>.<tailnet>.ts.net:8444` on phones with the Tailscale app and **Use Tailscale DNS** on.
   `TT_LAN_PORT=8444` also serves plain HTTP on the home network, for a kiosk. (8444 is just a free port: 443
   and 8443 were taken by another app's Funnel on the first Pi. It has nothing to do with Docker's 8443.)

`deploy/deploy.sh` does all three over ssh: `TT_DEPLOY_HOST=my-pi deploy/deploy.sh --install` the first time,
without `--install` later. If a phone can't open the address: switch Tailscale off and on in its app; a
**Funnel** on the same Pi makes public DNS answer the name with addresses that don't carry the tailnet-only port.

### Settings (environment)

| | default | |
|---|---|---|
| `TT_GL` | `NO` | country (YouTube Music answers, Apple Music storefront) |
| `TT_HL` | `en` | language of YouTube Music's answers |
| `TT_PORT`, `TT_HOST` | `8796`, `127.0.0.1` | where it listens (in Docker `0.0.0.0`, reached only by Caddy) |
| `TT_LAN_PORT` | `0` (off) | without Docker: also plain HTTP on this port of every LAN address |
| `TT_CRAWL_PER_DAY` | `0` (no cap) | a daily cap on background searches (the crawl and the walk), e.g. `1000` if your household uses YouTube from the same address; your own use isn't counted |
| `TT_SMTP_USER`, `TT_SMTP_PASS` (`TT_SMTP_HOST`, `TT_SMTP_PORT`); `TT_ALERT_TO`, `TT_ALERT_FROM` | (none) | mail on a YouTube wall (step 8) |
| `TT_SITE`, `TT_PUBLIC_URL`, `TT_GOOGLE_CLIENT_ID`, `TT_GOOGLE_CLIENT_SECRET`, `TT_COOKIE_SECRET` | (none) | Caddy and oauth2-proxy (above) |
| `TT_ACME_DNS` | (none) | the certificate by DNS challenge, e.g. `acme_dns duckdns <token>` |
| `TT_HTTP_BIND`, `TT_HTTPS_BIND`, `TT_HTTPS_LAN_BIND` | `80`, `443`, `127.0.0.1:8443` | Caddy's ports on the host |
| `TT_COOKIE_DOMAIN`, `TT_REDIRECT_DOMAINS` | (none) | one sign-in for other sites under the name (`deploy/sites/example.caddy.txt`), e.g. `music.example.org` and `.music.example.org:8443` |
| `TT_UID`, `TT_GID` | `1000` | the user the server runs as (owner of `./state`) |
| `TT_CRAWL` | `on` | `off`: no crawl of the genre pages (a second installation at the same home address) |
| `TT_STATE` | `./state` | `tommytube.db`: visitor identity, verified songs, checked playlists, covers, pages |

### Develop

```sh
deno task start     # http://127.0.0.1:8796
deno task test      # parsers and the same-recording rule against saved answers (also: node --test test/*.js)
deno task check     # live check against YouTube, one line per step; run it on the server
```

`CLAUDE.md` has the invariants (each measured) and how to work on the code; `TODONT.md` what was tried and
dropped, and why; `TODO.md` what's next.

## Use it

- **Home**: charts and editorial playlists first, then new albums and more.
- **Search**: the search box, and the genre tiles under it (Sing, Pop, Rock & metal, … Moods, Decades & seasons).
- **Library**: liked songs, your playlists, saved playlists and albums, artists you've visited.
- Tap a song in search: it plays, then a station follows. Tap a song in a list: the list plays from there. When a
  queue runs out, a station from the last song is added.
- In the player: ⊕ add to a playlist (✓ when it's on one already; the suggested name is the list you're playing
  from), 👎 dislike (skipped, never played again), ♡ like.
- `⋯` on any song: add to playlist, play next, add to queue, start radio, go to album/artist, like, dislike.
- ⬇ on a playlist, an album, Liked songs or your own playlist downloads it to this device (best as a
  Home Screen app). It then plays without the Pi or a network, follows the list when Apple changes it, and
  Library shows what's downloaded and the space used. Tap ⬇ again to remove it.
- 👎 on the playing song skips it after 2.5 s; tap 👎 again or ♡ in that time to keep it. Library has the
  Disliked songs too.
- A Home Screen app on iPhone has its own storage, apart from Safari's: likes and playlists made in one don't
  show in the other (until the Drive sync in `TODO.md`).
- Previous (in the app and on the lock screen): back to the start of the song; pressed again within 3 s, the
  song before.
- Open pages update themselves after a deploy, at the next pause (never mid-song), and carry on from the same
  place. The build a page runs is at the bottom of Library.
- Likes, dislikes, playlists and history are kept in each browser (localStorage), so each device has its own
  library for now; syncing them through your own Google Drive is planned (`TODO.md`).
- Library also shows who's signed in, with Sign out.

## API

| | |
|---|---|
| `GET /api/home` | `{shelves}`: charts, editorial playlists, new albums |
| `GET /api/genre?id=rock` | `{name, songs, shelves}` (ids in `public/genres.js`) |
| `GET /api/search?q=` | `{songs, artists, albums, playlists}` |
| `GET /api/suggest?q=` | `["…"]` |
| `GET /api/album?id=MPRE…/VL…/OLAK…/pl.…` | `{title, artist, art, songs}`; `pl.…` is an Apple playlist: `{songs, total, checked, pending, left, arts}` |
| `GET /api/artist?id=UC…` | `{name, art, songs, shelves, radioId, shuffleId, allSongsId}` |
| `GET /api/radio?v=<id>&artist=&title=` or `?artist=` | `[song]`: a station from Apple's similar artists |
| `GET /api/radio?list=RDEM…` | `[song]`: YouTube Music's own artist radio/shuffle |
| `GET /api/prepare?v=<id>` | looks the stream up ahead of time |
| `GET /stream/<id>` | the audio, byte ranges; AAC/MP4 for iPhone and Safari, Opus/WebM otherwise; `?f=aac` or `?f=opus` to choose |
| `GET /api/version?have=<build>` | `{version}`: the Pi's build (`git describe` at deploy); `have` tells it the page's |
| `GET /api/health` | `{ok, version, clients, up, cached, walk}`; `clients`: the pages seen in 24 h with their build |

## Milestones

Times are Europe/Oslo, from the commits.

- **2026-12-01 12:18** — First version, running on a Pi at home: TubeHaus' YouTube engine; Apple Music's charts,
  editorial playlists, genres and Sing lists, every song verified on YouTube Music; checked playlists kept on the
  Pi and walked in the background; album-mosaic covers; likes, dislikes and your own playlists; published on GitHub.
- **2026-12-01 12:30** — Search from the Pi's own index (folding, aliases, misspellings), a nightly crawl of every
  genre; radio built from Apple's similar artists instead of YouTube's; a song survives a server restart.
- **2026-12-01 12:52** — Suggestions while typing: genres, artists, playlists and songs, with pictures.
- **2026-12-01 12:57** — Artist pages: popular songs expand from 5 to all, one version of each (studio before live).
- **2026-12-01 13:05** — The home network on the same port as Tailscale (8444), AAC for iPhone, several listeners
  at once, and a lock-screen recipe for iPhone (still to be confirmed on a real one).
- **2026-12-01 13:25** — The first sign of a bot wall stops all background work for 24 hours (a daily cap on
  background searches is there too, off by default).
- **2026-12-01 14:30** — Mail on a YouTube wall (Gmail over SMTP, or Brevo); the verified songs ship as a seed file.
- **2026-12-01 16:15** — Confirmed on a real iPhone: plays with the screen off. The lock screen gets next/previous
  track instead of ±10 s, and a station starts on the tap even when the Pi takes seconds to build it.
- **2026-12-01 16:26** — Open pages update themselves after a deploy (at the next pause, never mid-song), and the
  Pi knows which build every phone, browser and kitchen radio out there is running.
- **2026-12-01 16:55** — Offline: download a playlist, album or your likes and play them without the Pi. A
  Disliked songs list, and 👎 can be taken back.
- **2026-12-01 21:50** — Runs in Docker with Caddy (a real certificate) and sign-in with Google, so phones can
  reach it straight from the internet instead of through Tailscale's relays. Tested on a workstation.
- **2026-12-01 22:20** — The server built from standard parts: oauth2-proxy for sign-in, SQLite for its state,
  Hono, nodemailer and MiniSearch; kinder to the SD card. A daily check tells when TubeHaus' YouTube code moves.
- **2026-12-01 22:30** — Renamed from Husmusikk to TommyTube, after its address (`tommytube.duckdns.org`).
- **2026-12-01 23:15** — Live on the internet: a Pi 4 at home in Docker, a real certificate, sign-in with Google for
  the family; phones reach the house directly instead of through Tailscale's relays.
- **2026-12-02 20:45** — Search is fast again (tens of ms, not 16 s now and then): the Pi's index grows song by song
  instead of being rebuilt whole, and the suggestions while typing are back.
- **2026-12-03 10:05** — A second site behind the same sign-in: `karaoke.`, a karaoke player on another machine at
  home, for a son's new band; one Google sign-in for both.

## License

[AGPL-3.0](LICENSE), as TubeHaus. If you let others use your server over a network, the AGPL asks you to offer
them the source; the app's Library page links to this repository.
