# TODO

- **The Samsung tablet doesn't trust the certificate** (2026-12-01, on the home Wi-Fi): a red cross before the URL,
  no "install app", though the page works and sign-in went through. Switching Caddy to RSA (chain YR2 → Root YR →
  ISRG Root X1, trusted since Android 7.1.1) didn't change it. To find out: the tablet's Android version and
  browser (Samsung Internet or Chrome), its date and time, and whether it's the same on mobile data (if only on
  Wi-Fi, the hairpin path; the iPhone also only got past Google's sign-in with Wi-Fi off). The site in a plain
  browser tab works meanwhile.

- **Standard parts instead of home-made ones** (the owner, 2026-12-01: "best practices"; CLAUDE.md Conventions).
  Done the same evening: oauth2-proxy (sign-in), SQLite (`db.js`), nodemailer (`notify.js`), Hono (`main.js`),
  MiniSearch (`search.js`). Not done: youtubei.js (TODONT; `yt.js` follows TubeHaus instead, watched daily).
  Left: **the page on Preact + htm** (no build step, ~5 kB, imported in the browser), the owner's rule being "a
  normal-sized library made for this kind of app, that Claude knows well: use it". A rewrite of `app.js` (~1000
  lines) view by view, keeping the player, offline (`off`) and storage code as plain modules.

- **Search index: start-up build in a Worker** (optional). Done 2026-12-02: the index is updated song by song
  (`search.js` put) instead of rebuilt; the one full build at start runs in steps of 300 docs, 25 s for ~147k
  entries on the Pi, while requests and streams go on (searches meanwhile see what's in so far). A Worker would only
  shorten that window; not needed unless starts get much longer.
- **Sync the library across devices** the way TommyTube does: Google sign-in in the page (scope `drive.appdata`),
  one file in a hidden folder on the owner's own Drive, merged entry by entry with timestamps (newest wins, a
  removal keeps its stamp). Covers likes, dislikes, own playlists, saved lists. Needs the Tailscale address added
  as an Authorized JavaScript origin on the OAuth client, and the client id as a setting for others.
- **Offline playlists: built 2026-12-01 (`off` in `app.js`, `sw.js`).** Confirmed on the iPhone the same day:
  a list downloaded and played in flight mode; per-song marks and the progress bar show; pictures were missing
  and are now kept too (confirmed offline in Chrome and on the iPhone). Still to check: a 100-song list, seeking on
  the iPhone offline, surviving a few days unused, and a list Apple changed following. Still open: the Pi's disk cache (below).
  The plan as made (on a train where every song went through Tailscale's Helsinki relay):
  a "Download" button on a saved list and on Liked songs (never automatic from a like: hundreds of MB over mobile
  data). The page fetches the songs one at a time into Cache Storage; a service worker answers `/stream/<id>`
  from it, including Range requests (Safari asks for audio in ranges; seeking breaks without them). Then: storage
  used shown, "Remove download", and a downloaded list follows Apple's changes when online (new songs fetched,
  dropped ones removed). Constraints: service workers need HTTPS, so only on the Tailscale address (not the LAN
  `http://` one); on iPhone only as a Home Screen app (Safari may evict a plain site's storage after weeks
  unused); Safari doesn't say Wi-Fi vs mobile, so the listener starts it. Size: AAC ~128 kbps ≈ 4 MB a song,
  ~400 MB for a 100-song list. Pair with the Pi's disk cache (below) so phone, Mac and kitchen don't each ask
  YouTube, and pace the Pi's fetches. Same HTTPS + Home Screen ground as the Drive sync.
- **Done 2026-12-01 ~23:15, live at `https://tommytube.duckdns.org:8443`. Left from the move:** the kitchen radio's
  shortcut to the new address (it signs in once); TT_SMTP mail tested from 9c98 (`docker compose exec tommytube deno task alert-test`).
  History: **Move to Docker on 9c98 (172.16.172.2), open to the internet** (decided 2026-12-01: through Tailscale a phone
  away from home went via the Helsinki relay, and a song could take longer to start than to play). Built and
  tested on the workstation the same day: `Dockerfile`, `compose.yaml` (Caddy + TommyTube), sign-in with Google
  (`auth.js`), `TT_CRAWL=off` for a second install. Left: a Google OAuth client (Web application, redirect URIs
  `https://tommytube.duckdns.org/auth/callback` and `http://localhost:8080/auth/callback`); a fresh SD card in
  9c98 with Docker; the router (Ubiquiti) forwarding 80 and 443 to 9c98, and the name working at home too
  (`tommytube.duckdns.org` from inside answered with the router's own UI: needs hairpin NAT or a local DNS
  entry, or the kitchen radio and phones on Wi-Fi can't reach it); copy `state/` over from radio-ai-9 (found,
  checked lists, covers) so the new one doesn't search everything again; then radio-ai-9's TommyTube off. The
  LAN listener isn't used in Docker (everything signs in, the kitchen radio too: the owner's choice).
  **Done 2026-12-01:** 9c98 = Pi 4, 8 GB, 128 GB card, Debian 13 trixie 64-bit, fresh; passwordless sudo; Docker
  29.10 (official script), `pi` in the docker group, `/etc/docker/daemon.json` log-driver journald (journald is
  volatile on Pi OS: no container logs on the card); swap zram only (`/etc/rpi/swap.conf.d/50-zram-only.conf`, as
  on the radio Pis); `/` noatime and `/tmp` tmpfs were already there. Repo cloned to `~/tommytube`, radio-ai-9's
  `state/` copied as a checked snapshot (818 JSON files; a plain tar of the live dir tore found.json). Running as
  a LAN-only test: `http://172.16.172.2:8080`, `TT_CRAWL=off`, sign-in off. Tailscale not installed yet (the owner
  runs `tailscale up`).
- **Search, next steps**: the Pi's own index (`search.js`, from tabtabtab) is live and merged with YouTube Music's.
  Suggestions while typing come from it too (`localSuggest`). Still open: artist pictures in the index,
  more aliases as gaps show up (`ALIASES` in `search.js`), and Apple's own search for artists/playlists the crawl
  hasn't reached.
- **Agentry as a second opinion** (`C:\devel\aweussom\python\agentry`, OpenAI-compatible on :8765, the Pi may
  call it): judge the near-misses the match rules leave out (length still checked strictly), and map genres/moods
  for the search index. Not needed for matching so far: Top 100 Norway went 100/100 on rules alone.
- **Sign in with the owner's own Google account** (YouTube Premium; Google AI Pro is said to include a seat,
  not visible yet): the Pi would ask as that account, giving Premium's 256 kbps audio, the account's own
  playlists, likes and history, and fewer "not a bot" walls. TubeHaus does sign-in (cookies / OAuth device
  flow); the account's cookies would live only on the Pi.
- **Radio, next steps** (built 2026-12-01 from Apple's similar artists, `stationPools`/`mix` in `explore.js`;
  measured: Sigrid Moldestad → Norwegian folk, a-ha → 80s synth-pop, ~3 s cold, cached 6 h): weight by likes and
  dislikes; for an artist Apple doesn't know it falls back to YouTube's radio (videos and live versions filtered).
- **Karaoke for the Sing lists**: Apple's Sing is vocal reduction + timed lyrics in Apple's player; ours plays
  YouTube Music's recording. Options to measure: synced lyrics (LRCLIB) and a voice-down switch.

- **Try it on the phones** (Android, and the iPhone from Safari → Add to Home Screen): a locked-screen session of an
  hour or more, track changes while locked, Bluetooth/headset buttons, the silent switch on the iPhone. The
  lock-screen recipe (plain `<audio>`, `navigator.audioSession.type = "playback"`, play on when the page comes back
  if the system paused it) is TommyTube's and i-want-sangkor's. **2026-12-01:** plays with the iPhone's screen off
  (first real confirmation); the lock screen showed ±10 s instead of next track. Leaving the
  seekbackward/seekforward handlers unset was not enough; setting them to `null` explicitly (and the buttons again
  on every `playing`) gave previous/next track, confirmed on the iPhone. Still open: an hour locked, and the track change at a song's end while locked.
- **Starting a station is slow when cold** (2026-12-01, iPhone: "tok laaaang tid"): ~3.4 s to build a cold artist
  station, plus a 2.3 s search-index rebuild that blocked the Pi at the same moment. The page now says
  "Starting radio…" and primes `<audio>` with silence on the tap (so iOS can't refuse the late play). The Web
  Worker index (above) removes the block; warming the stations of liked artists in the background would remove
  the cold build.
- **Music videos on albums**: some album tracks are the music video's id (OMV, e.g. "Take on Me"
  `djV11Xbc914`), so they play the video's sound (intros, endings). YouTube Music swaps in the song's own
  recording (ATV); find where its `next` answer names the counterpart and use that.
- **Lyrics, karaoke style** (the owner, 2026-12-05: "Putt i TODO"). Two steps:
  1. **Lines from LRCLIB** (lrclib.net: free, no key, `/api/get` by artist, title, album, length). Looked up the
     first time a song plays, kept in the database (a miss too), shown in time with the song. The view is ready in
     `i-want-nyhetene-pa-nordnorsk` `src/nyhetene/radio/static/jukebox.html` (`loadLyrics` / `tickLyrics`: the line
     now with its words lit, the next one dimmed, vanilla JS), and its JSON (lines with start, end, words) from
     `radio/lyrics.py`. We have clean title, artist and length, so none of TubeHaus' title cleaning (`lyrics.py`).
     Tried 2026-12-05: Summer in the City, Tennessee Whiskey, Kontroll på kontinentet all synced; Sigrid Moldestad's
     "Vise til ein vill fugl" not there. LRCLIB's timing is per line, no word times in any hit.
  2. **Words lit one by one** (later, only for songs in use): LRCLIB's text as the reference for
     `C:\develweussom\python\extract-lyrics-and-timing` (OpenRouter `mai-transcribe`, ~5 s, ~$0.005 a song, or
     free on the 5090). All ~109k songs would be ~$550, so per song on request, from the workstation.
  Ties in with "Karaoke for the Sing lists" above and the Kassegitar-Hero player (`karaoke.` site).
- **Long playlists**: only the first page (~100) of a playlist is read; continuations not followed.
- **Disk cache for liked songs** on the Pi: a song played often fetched once (and works when YouTube walls).
- **SABR fallback** only if the side-door clients (VISIONOS, IOS_PRODUCER, ANDROID_VR) all close. TubeHaus'
  `server/sabr/` is the reference; it's large (BotGuard in jsdom), so not before it's needed.
- A daily `deno task check` on the Pi (cron/systemd timer) that tells you when YouTube changed something.
