// The genre map: families (the big tiles) and their genres (the chips). Shared by the page and the server.
// Each genre: [id, label, YouTube Music "Moods & genres" button text (hl=en) or null, Apple Music curator path or null].
// A genre page merges whatever both sources have; neither is shown as a source.

export const FAMILIES = [
  { id: "sing", name: "Sing", genres: [
    ["sing", "Sing", null, "sing/1710452798"],
  ] },
  { id: "pop", name: "Pop", genres: [
    ["pop", "Pop", "Pop", "apple-music-pop/988588080"],
    ["hits", "Hits", null, "apple-music-hits/1526756058"],
    ["kpop", "K-Pop", "K-Pop", "apple-music-k-pop/988658197"],
    ["latin", "Latin", "Latin", "apple-music-pop-latino/976439549"],
    ["jpop", "J-Pop", "J-Pop", "apple-music-j-pop/987714244"],
    ["schlager", "Schlager", null, "schlager/982307704"],
  ] },
  { id: "rock", name: "Rock & metal", genres: [
    ["rock", "Rock", "Rock", "apple-music-rock/988581516"],
    ["classicrock", "Classic rock", null, "apple-music-classic-rock/976439531"],
    ["hardrock", "Hard rock", null, "apple-music-hard-rock/979231690"],
    ["metal", "Metal", "Metal", "apple-music-metal/988658201"],
    ["indie", "Indie & alternative", "Indie & alternative", "apple-music-indie/976439541"],
    ["alternative", "Alternative", null, "apple-music-alternative/988556214"],
    ["punk", "Punk", null, "apple-music-punk/976439550"],
  ] },
  { id: "urban", name: "Hip-hop & R&B", genres: [
    ["hiphop", "Hip-hop", "Hip-hop", "apple-music-hip-hop/989061185"],
    ["rnb", "R&B & soul", "R&B & soul", "apple-music-r-b-soul/988583890"],
    ["reggae", "Reggae", "Reggae & caribbean", "apple-music-reggae/976439552"],
    ["african", "African", "African", "apple-music-african/988656348"],
    ["afrobeats", "Afrobeats", null, "apple-music-afrobeats/1747003654"],
  ] },
  { id: "electronic", name: "Electronic", genres: [
    ["dance", "Dance", "Dance & electronic", "apple-music-dance/989074778"],
    ["electronic", "Electronic", null, "apple-music-electronic/989076708"],
  ] },
  { id: "roots", name: "Country, folk & blues", genres: [
    ["country", "Country", "Country & Americana", "apple-music-country/976439534"],
    ["americana", "Americana", null, "apple-music-americana/976439527"],
    ["folk", "Folk & acoustic", "Folk & acoustic", "apple-music-acoustic/988578699"],
    ["blues", "Blues", "Blues", "apple-music-blues/976439528"],
  ] },
  { id: "jazz", name: "Jazz, classical & film", genres: [
    ["jazz", "Jazz", "Jazz", "apple-music-jazz/976439542"],
    ["classical", "Classical", "Classical", null],
    ["soundtracks", "Film, TV & stage", "Soundtracks & musicals", "apple-music-film-tv-stage/988578275"],
  ] },
  { id: "moods", name: "Moods", genres: [
    ["chill", "Chill", "Chill", "apple-music-chill/1558256251"],
    ["feelgood", "Feel good", "Feel good", "apple-music-feel-good/1558256919"],
    ["focus", "Focus", "Focus", "apple-music-focus/1558257095"],
    ["party", "Party", "Party", "apple-music-party/1558257035"],
    ["workout", "Workout", "Workout", "apple-music-fitness/1558256909"],
    ["love", "Love", "Romance", "apple-music-love/1558257331"],
    ["sad", "Feeling blue", "Sad", "apple-music-feeling-blue/1558256865"],
    ["sleep", "Sleep", "Sleep", "apple-music-sleep/1558257257"],
    ["energize", "Energize", "Energize", "apple-music-motivation/1558257146"],
    ["commute", "Commute", "Commute", "apple-music-commuting/1558257238"],
    ["gaming", "Gaming", "Gaming", "apple-music-gaming/1558257191"],
    ["evening", "Evening", null, "apple-music-evening/1555171590"],
  ] },
  { id: "time", name: "Decades & seasons", genres: [
    ["decades", "Decades", "Decades", "apple-music-decades/1554938339"],
    ["80s", "’80s", null, "apple-music-80s/1526866189"],
    ["90s", "’90s", null, "apple-music-90s/1526866514"],
    ["2000s", "2000s", null, "apple-music-2000s/1526866635"],
    ["2010s", "2010s", null, "apple-music-2010s/1526866702"],
    ["christmas", "Christmas", "Christmas", "apple-music-holiday/1555172036"],
    ["family", "Family", "Family", "apple-music-family/1555173397"],
  ] },
];

/** genre id -> { id, label, yt, apple, family } */
export const GENRES = Object.fromEntries(FAMILIES.flatMap((f, fi) =>
  f.genres.map(([id, label, yt, apple]) => [id, { id, label, yt, apple, family: f.id, fi }])));
