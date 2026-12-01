# TODO

- **Proper search from scraped metadata**: build our own index from what we already read (Apple playlists'
  tracks/artists/albums, YouTube Music answers, verified matches in `state/found.json`) and search that,
  with YouTube Music's search as the fallback. Search algorithm and fuzziness to lift from
  `C:\devel\aweussom\javascript\tabtabtab\`.
- **Agentry as a second opinion** (`C:\devel\aweussom\python\agentry`, OpenAI-compatible on :8765, the Pi may
  call it): judge the near-misses the match rules leave out (length still checked strictly), and map genres/moods
  for the search index. Not needed for matching so far: Top 100 Norway went 100/100 on rules alone.
- **Sign in with the owner's own Google account** (YouTube Premium; Google AI Pro is said to include a seat,
  not visible yet): the Pi would ask as that account, giving Premium's 256 kbps audio, the account's own
  playlists, likes and history, and fewer "not a bot" walls. TubeHaus does sign-in (cookies / OAuth device
  flow); the account's cookies would live only on the Pi.
- **Better "radio from a song"**: YouTube Music's radio (`next` with `RDAMVM<id>`, used today by "Start radio"
  and when a queue runs out) drifts badly. Owner's example: from Sigrid Moldestad to live recordings with poor
  sound and Uzbek throat singers. Apple Music's song radio is decent. Ideas to measure: filter the radio to
  official audio (skip `video`/UGC rows and anything with "live" unless the seed is live), keep it near the
  seed's artist/genre (related artists, the seed's Apple playlists), weight by our own likes/dislikes,
  or build the station from Apple playlists that contain the seed song (all verified, see `match.js`).
  **Measured 2026-12-01, the plan:** Apple's own station is subscriber-only (private API), but its ingredients are
  public: the iTunes Search API (`itunes.apple.com/search?entity=song&country=no`, 0.6 s, no key) gives the
  seed's Apple artist id; the artist page (`music.apple.com/no/artist/x/<id>`, 1.4 s) has "Similar Artists" (12).
  For Sigrid Moldestad: Hekla Stålstrenga, Aasmund/Odd Nordstoga, Ingebjørg Bratland, Spindel, Sondre Bratland,
  Liv Merete Kroken, Gjermund Larsen Trio… Station = the seed artist + each similar artist's top songs from
  YouTube Music's *songs* search (official audio), round-robin, live/dislikes out. Apple song pages carry no
  "Featured On" playlists in their page data (only "More By"), so that ingredient isn't available.
- **Karaoke for the Sing lists**: Apple's Sing is vocal reduction + timed lyrics in Apple's player; ours plays
  YouTube Music's recording. Options to measure: synced lyrics (LRCLIB) and a voice-down switch.

- **Try it on the phone**: install to the home screen, a screen-off session of an hour or more, track changes
  while locked, Bluetooth/headset buttons.
- **Music videos on albums**: some album tracks are the music video's id (OMV, e.g. "Take on Me"
  `djV11Xbc914`), so they play the video's sound (intros, endings). YouTube Music swaps in the song's own
  recording (ATV); find where its `next` answer names the counterpart and use that.
- **Lyrics** from LRCLIB (TubeHaus `music_lyrics` + the page's synced view), ported when wanted.
- **Library on the Pi** instead of only on the phone (likes, recent), so a second phone or a reinstall keeps it.
- **Long playlists**: only the first page (~100) of a playlist is read; continuations not followed.
- **Disk cache for liked songs** on the Pi: a song played often fetched once (and works when YouTube walls).
- **SABR fallback** only if the side-door clients (VISIONOS, IOS_PRODUCER, ANDROID_VR) all close. TubeHaus'
  `server/sabr/` is the reference; it's large (BotGuard in jsdom), so not before it's needed.
- A daily `deno task check` on the Pi (cron/systemd timer) that tells you when YouTube changed something.
