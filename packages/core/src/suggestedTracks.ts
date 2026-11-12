/**
 * The suggested tracks shipped with the app for every Genre and Energy Tier
 * (#256). They are added to the Rider's own Spotify as private playlists, which
 * then become the Rider's Music Sources.
 */
import type { EnergyTier } from "./soundtrack.js";

export type Genre = "rock" | "electronic" | "hip-hop" | "pop";

export const GENRES: readonly Genre[] = [
  "rock",
  "electronic",
  "hip-hop",
  "pop",
];
export const ENERGY_TIERS: readonly EnergyTier[] = [
  "easy",
  "steady",
  "hard",
  "all-out",
];

export const GENRE_LABELS: Readonly<Record<Genre, string>> = {
  rock: "Rock",
  electronic: "Electronic",
  "hip-hop": "Hip-hop",
  pop: "Pop",
};

export const TIER_LABELS: Readonly<Record<EnergyTier, string>> = {
  easy: "Easy",
  steady: "Steady",
  hard: "Hard",
  "all-out": "All-out",
};

export interface SuggestedTrack {
  readonly title: string;
  readonly artist: string;
  readonly spotifyId: string;
}

export const SUGGESTED_TRACKS: Readonly<
  Record<Genre, Readonly<Record<EnergyTier, readonly SuggestedTrack[]>>>
> = {
  rock: {
    easy: [
      {
        title: "Wonderwall",
        artist: "Oasis",
        spotifyId: "1qPbGZqppFwLwcBC1JQ6Vr",
      },
      {
        title: "Under the Bridge",
        artist: "Red Hot Chili Peppers",
        spotifyId: "3d9DChrdc6BOeFsbrZ3Is0",
      },
      {
        title: "Dreams",
        artist: "Fleetwood Mac",
        spotifyId: "0ofHAoxe9vBkTCp2UQIavz",
      },
      {
        title: "Free Fallin'",
        artist: "Tom Petty",
        spotifyId: "5tVA6TkbaAH9QMITTQRrNv",
      },
      {
        title: "Losing My Religion",
        artist: "R.E.M.",
        spotifyId: "31AOj9sFz2gM0O3hMARRBx",
      },
      {
        title: "Bitter Sweet Symphony",
        artist: "The Verve",
        spotifyId: "0Dmao2oWlAZzIBX2Q1B5AH",
      },
      {
        title: "Karma Police",
        artist: "Radiohead",
        spotifyId: "63OQupATfueTdZMWTxW03A",
      },
      {
        title: "Wish You Were Here",
        artist: "Pink Floyd",
        spotifyId: "6mFkJmJqdDVQ1REhVfGgd1",
      },
      {
        title: "Hotel California",
        artist: "Eagles",
        spotifyId: "40riOy7x9W7GXjyGp4pjAv",
      },
      {
        title: "Yellow",
        artist: "Coldplay",
        spotifyId: "4lIYjf9rjhRYduh8BKGWyZ",
      },
      {
        title: "Sultans of Swing",
        artist: "Dire Straits",
        spotifyId: "37Tmv4NnfQeb0ZgUC4fOJj",
      },
      {
        title: "Linger",
        artist: "The Cranberries",
        spotifyId: "3HHehSGzW9dhs2V7Sod4jX",
      },
      {
        title: "Do I Wanna Know?",
        artist: "Arctic Monkeys",
        spotifyId: "5FVd6KXrgO9B3JPmC8OPst",
      },
      {
        title: "Use Somebody",
        artist: "Kings of Leon",
        spotifyId: "2TYC9SaRhYypUQzB1ZVTG2",
      },
      {
        title: "Wild Horses",
        artist: "The Rolling Stones",
        spotifyId: "4M4Q3JLsUbyTkd5WHty1WB",
      },
    ],
    steady: [
      {
        title: "Mr. Brightside",
        artist: "The Killers",
        spotifyId: "003vvx7Niy0yvhvHt4a68B",
      },
      {
        title: "Seven Nation Army",
        artist: "The White Stripes",
        spotifyId: "3dPQuX8Gs42Y7b454ybpMR",
      },
      {
        title: "R U Mine?",
        artist: "Arctic Monkeys",
        spotifyId: "2AT8iROs4FQueDv2c8q2KE",
      },
      {
        title: "Last Nite",
        artist: "The Strokes",
        spotifyId: "7kzKAuUzOITUauHAhoMoxA",
      },
      {
        title: "Take Me Out",
        artist: "Franz Ferdinand",
        spotifyId: "20I8RduZC2PWMWTDCZuuAN",
      },
      {
        title: "Sex on Fire",
        artist: "Kings of Leon",
        spotifyId: "5A1FmxbYVRZKy4nc16MAue",
      },
      {
        title: "Can't Stop",
        artist: "Red Hot Chili Peppers",
        spotifyId: "4BcS4LomxUnQpzx4hCaJTs",
      },
      {
        title: "Uprising",
        artist: "Muse",
        spotifyId: "4VqPOruhp5EdPBeR92t6lQ",
      },
      {
        title: "Back In Black",
        artist: "AC/DC",
        spotifyId: "08mG3Y1vljYA6bvDt4Wqkj",
      },
      {
        title: "No One Knows",
        artist: "Queens of the Stone Age",
        spotifyId: "6y20BV5L33R8YXM0YuI38N",
      },
      {
        title: "Lonely Boy",
        artist: "The Black Keys",
        spotifyId: "5G1sTBGbZT5o4PNRc75RKI",
      },
      {
        title: "Alive",
        artist: "Pearl Jam",
        spotifyId: "1L94M3KIu7QluZe63g64rv",
      },
      {
        title: "Whole Lotta Love",
        artist: "Led Zeppelin",
        spotifyId: "0hCB0YR03f6AmQaHbwWDe8",
      },
      {
        title: "Sweet Child O' Mine",
        artist: "Guns N' Roses",
        spotifyId: "7snQQk1zcKl8gZ92AnueZW",
      },
      {
        title: "Call Me",
        artist: "Blondie",
        spotifyId: "7HKxTNVlkHsfMLhigmhC0I",
      },
    ],
    hard: [
      {
        title: "Everlong",
        artist: "Foo Fighters",
        spotifyId: "5UWwZ5lm5PKu6eKsHAGxOk",
      },
      { title: "Song 2", artist: "Blur", spotifyId: "3GfOAdcoc3X5GPiiXmpBjK" },
      {
        title: "Basket Case",
        artist: "Green Day",
        spotifyId: "6L89mwZXSOwYl76YXfX13s",
      },
      {
        title: "Smells Like Teen Spirit",
        artist: "Nirvana",
        spotifyId: "4CeeEOM32jQcH3eN9Q2dGj",
      },
      {
        title: "Knights of Cydonia",
        artist: "Muse",
        spotifyId: "7ouMYWpwJ422jRcDASZB7P",
      },
      {
        title: "The Pretender",
        artist: "Foo Fighters",
        spotifyId: "7x8dCjCr0x6x2lXKujYD34",
      },
      {
        title: "Thunderstruck",
        artist: "AC/DC",
        spotifyId: "57bgtoPSgt236HzfBOd8kj",
      },
      {
        title: "Don't Stop Me Now",
        artist: "Queen",
        spotifyId: "1NHWG8zxSEypSRF3UufrnO",
      },
      {
        title: "The Kids Aren't Alright",
        artist: "The Offspring",
        spotifyId: "4EchqUKQ3qAQuRNKmeIpnf",
      },
      {
        title: "Are You Gonna Be My Girl",
        artist: "Jet",
        spotifyId: "72zZfHPYx43shcP3eKkYi5",
      },
      {
        title: "I Bet You Look Good on the Dancefloor",
        artist: "Arctic Monkeys",
        spotifyId: "3DQVgcqaP3iSMbaKsd57l5",
      },
      {
        title: "Faint",
        artist: "Linkin Park",
        spotifyId: "7AB0cUXnzuSlAnyHOqmrZr",
      },
      {
        title: "Cochise",
        artist: "Audioslave",
        spotifyId: "1TDk2Jmi4dVZhm2dum3Jim",
      },
      {
        title: "Bulls on Parade",
        artist: "Rage Against the Machine",
        spotifyId: "0tZ3mElWcr74OOhKEiNz1x",
      },
      {
        title: "Hate To Say I Told You So",
        artist: "The Hives",
        spotifyId: "20j7B6mL9gnNvG3ic6Vwh5",
      },
    ],
    "all-out": [
      {
        title: "Killing in the Name",
        artist: "Rage Against the Machine",
        spotifyId: "59WN2psjkt1tyaxjspN8fp",
      },
      {
        title: "Enter Sandman",
        artist: "Metallica",
        spotifyId: "3DwQ7AH3xGD9h65ezslm6q",
      },
      {
        title: "Master of Puppets",
        artist: "Metallica",
        spotifyId: "2MuWTIM3b0YEAskbeeFE1i",
      },
      {
        title: "Chop Suey!",
        artist: "System of a Down",
        spotifyId: "2DlHlPMa4M17kufBvI2lEN",
      },
      {
        title: "Duality",
        artist: "Slipknot",
        spotifyId: "61mWefnWQOLf90gepjOCb3",
      },
      {
        title: "Ace of Spades",
        artist: "Mot\u00f6rhead",
        spotifyId: "3CIOopLwvyMvXk97ZEksKO",
      },
      {
        title: "The Trooper",
        artist: "Iron Maiden",
        spotifyId: "4OROzZUy6gOWN4UGQVaZMF",
      },
      {
        title: "One Step Closer",
        artist: "Linkin Park",
        spotifyId: "3K4HG9evC7dg3N0R9cYqk4",
      },
      {
        title: "Du Hast",
        artist: "Rammstein",
        spotifyId: "5awDvzxWfd53SSrsRZ8pXO",
      },
      { title: "Walk", artist: "Pantera", spotifyId: "7fcfNW0XxTWlwVlftzfDOR" },
      {
        title: "Throne",
        artist: "Bring Me The Horizon",
        spotifyId: "0M3adYbGtyRHACP86dey1H",
      },
      {
        title: "Bat Country",
        artist: "Avenged Sevenfold",
        spotifyId: "3sHH7lklbfpcraDDvYnjo7",
      },
      {
        title: "Monkey Wrench",
        artist: "Foo Fighters",
        spotifyId: "44wXefe8WB9Fd6xwtmAwbR",
      },
      {
        title: "Hysteria",
        artist: "Muse",
        spotifyId: "0knbMPVHpFbsx38pLoYSRs",
      },
      {
        title: "Last Resort",
        artist: "Papa Roach",
        spotifyId: "5W8YXBz9MTIDyrpYaCg2Ky",
      },
    ],
  },
  electronic: {
    easy: [
      {
        title: "Midnight City",
        artist: "M83",
        spotifyId: "6GyFP1nfCDB8lbD2bG0Hq9",
      },
      {
        title: "Something About Us",
        artist: "Daft Punk",
        spotifyId: "1NeLwFETswx8Fzxl2AFl91",
      },
      {
        title: "Kerala",
        artist: "Bonobo",
        spotifyId: "5DAjrJqXqYtgr67pVhmUeR",
      },
      {
        title: "A Moment Apart",
        artist: "ODESZA",
        spotifyId: "59wlTaYOL5tDUgXnbBQ3my",
      },
      {
        title: "Porcelain",
        artist: "Moby",
        spotifyId: "6EXi6ZqTITKGtVBKqbphjL",
      },
      {
        title: "Teardrop",
        artist: "Massive Attack",
        spotifyId: "67Hna13dNDkZvBpTXRIaOJ",
      },
      {
        title: "Eple",
        artist: "R\u00f6yksopp",
        spotifyId: "1aPuz1X96cVMXepwq6JVn8",
      },
      {
        title: "La femme d'argent",
        artist: "Air",
        spotifyId: "3ZzhV6JIDKWvWR7wiKWD0C",
      },
      { title: "Awake", artist: "Tycho", spotifyId: "5MhMXTuVODDF234VDvSxQx" },
      {
        title: "Brightest Lights",
        artist: "Lane 8",
        spotifyId: "49jWS1fz7QZQa4mBIqB0mu",
      },
      {
        title: "Roygbiv",
        artist: "Boards of Canada",
        spotifyId: "5Hf2h59YLInKlic7ooWZVd",
      },
      {
        title: "Can't Do Without You",
        artist: "Caribou",
        spotifyId: "35p0Z5yZDogaXoWXhMVEv4",
      },
      {
        title: "Innerbloom",
        artist: "R\u00dcF\u00dcS DU SOL",
        spotifyId: "6CGMZijOAZvTXG21T8t6R0",
      },
      { title: "Glue", artist: "Bicep", spotifyId: "2aJDlirz6v2a4HREki98cP" },
    ],
    steady: [
      {
        title: "One More Time",
        artist: "Daft Punk",
        spotifyId: "0DiWol3AO6WpXZgp0goxAV",
      },
      {
        title: "Opus",
        artist: "Eric Prydz",
        spotifyId: "3v2oAQomhOcYCPPHafS3KV",
      },
      {
        title: "Delilah (pull me out of this)",
        artist: "Fred again..",
        spotifyId: "0Ftrkz2waaHcjKb4qYvLmz",
      },
      {
        title: "Latch",
        artist: "Disclosure",
        spotifyId: "51ODNNDZm21HU7wI7cccRr",
      },
      {
        title: "Feel So Close",
        artist: "Calvin Harris",
        spotifyId: "1gihuPhrLraKYrJMAEONyc",
      },
      {
        title: "Wake Me Up",
        artist: "Avicii",
        spotifyId: "0nrRP2bk19rLc0orkWPQk2",
      },
      {
        title: "Don't You Worry Child",
        artist: "Swedish House Mafia",
        spotifyId: "5tALkmrC4bRfrSDLimAzuq",
      },
      {
        title: "Around the World",
        artist: "Daft Punk",
        spotifyId: "1pKYYY0dkg23sQQXi0Q5zN",
      },
      {
        title: "Sugar",
        artist: "Robin Schulz",
        spotifyId: "5tf1VVWniHgryyumXyJM7w",
      },
      {
        title: "Firestone",
        artist: "Kygo",
        spotifyId: "1I8tHoNBFTuoJAlh4hfVVE",
      },
      {
        title: "Insomnia",
        artist: "Faithless",
        spotifyId: "3XTefle3zvDkjgS1Fiq14A",
      },
      {
        title: "Galvanize",
        artist: "The Chemical Brothers",
        spotifyId: "4bz7uB4edifWKJXSDxwHcs",
      },
      {
        title: "Praise You",
        artist: "Fatboy Slim",
        spotifyId: "1FS21kclHQ2vVi3U1ZxETc",
      },
      {
        title: "Ocean Drive",
        artist: "Duke Dumont",
        spotifyId: "0b6wdul3A5sQNpIOv03OxP",
      },
      {
        title: "Call On Me",
        artist: "Eric Prydz",
        spotifyId: "1xNcBAoUw8Hz6LqK2jt4Ff",
      },
    ],
    hard: [
      {
        title: "Levels",
        artist: "Avicii",
        spotifyId: "5UqCQaDshqbIk3pkhy4Pjg",
      },
      {
        title: "Animals",
        artist: "Martin Garrix",
        spotifyId: "0A9mHc7oYUoCECqByV8cQR",
      },
      {
        title: "Breathe",
        artist: "The Prodigy",
        spotifyId: "0Ja4hLKiUSw01E01pJ1yGr",
      },
      {
        title: "Hey Boy Hey Girl",
        artist: "The Chemical Brothers",
        spotifyId: "7kXmJwrZGIhDaLT9sNo3ut",
      },
      {
        title: "We Found Love",
        artist: "Calvin Harris & Rihanna",
        spotifyId: "6qn9YLKt13AGvpq9jfO8py",
      },
      {
        title: "Greyhound",
        artist: "Swedish House Mafia",
        spotifyId: "63n9dwwNe02TZ6N4D7ItJ6",
      },
      {
        title: "Ghosts 'n' Stuff",
        artist: "deadmau5",
        spotifyId: "4ua0IepBEISCWwF8dTJvcU",
      },
      {
        title: "Harder, Better, Faster, Stronger",
        artist: "Daft Punk",
        spotifyId: "5W3cjX2J3tjhG8zb6u0qHn",
      },
      {
        title: "D.A.N.C.E.",
        artist: "Justice",
        spotifyId: "33yAEqzKXexYM3WlOYtTfQ",
      },
      {
        title: "Titanium",
        artist: "David Guetta & Sia",
        spotifyId: "2dOTkLZFbpNXrhc24CnTFd",
      },
      {
        title: "Right Here, Right Now",
        artist: "Fatboy Slim",
        spotifyId: "5Sh9v7RwibuV34tdjscwx5",
      },
      {
        title: "Born Slippy .NUXX",
        artist: "Underworld",
        spotifyId: "7xQYVjs4wZNdCwO0EeAWMC",
      },
      {
        title: "Watercolour",
        artist: "Pendulum",
        spotifyId: "5ami95W9OOWQPwrBb5tud5",
      },
      {
        title: "Blind Faith",
        artist: "Chase & Status",
        spotifyId: "04OxTCLGgDKfO0MMA2lcxv",
      },
      {
        title: "Where's Your Head At",
        artist: "Basement Jaxx",
        spotifyId: "3cJh89D0za2SW705fNBo3b",
      },
    ],
    "all-out": [
      {
        title: "Bangarang",
        artist: "Skrillex",
        spotifyId: "6VRhkROS2SZHGlp0pxndbJ",
      },
      {
        title: "Satisfaction",
        artist: "Benny Benassi",
        spotifyId: "2mRNUz2RbAFf0AkPeQWelt",
      },
      {
        title: "Firestarter",
        artist: "The Prodigy",
        spotifyId: "79CUrU5o2KAVDTNm4x3eGU",
      },
      {
        title: "Scary Monsters and Nice Sprites",
        artist: "Skrillex",
        spotifyId: "5q8oybjZelukF4h0CzSUN9",
      },
      {
        title: "Tarantula",
        artist: "Pendulum",
        spotifyId: "0G7qyvqwjfMdHZn4RwiAdf",
      },
      {
        title: "Internet Friends",
        artist: "Knife Party",
        spotifyId: "5qFL2uwfnGU8FccwLMgPNQ",
      },
      {
        title: "Raise Your Weapon",
        artist: "deadmau5",
        spotifyId: "0F539Pcn7LDa2MbBhDe3Tw",
      },
      {
        title: "Omen",
        artist: "The Prodigy",
        spotifyId: "2fplVRbbr1cBG7K5xt1hTE",
      },
      {
        title: "Tremor",
        artist: "Martin Garrix",
        spotifyId: "0gpvO8fKvZcQ4u54rdu469",
      },
      {
        title: "Booyah",
        artist: "Showtek",
        spotifyId: "55SPQmrp0XawJSbBtPelaA",
      },
      {
        title: "Eastern Jam",
        artist: "Chase & Status",
        spotifyId: "4WygV70LzaCA8FgOcpN1w4",
      },
      {
        title: "Propane Nightmares",
        artist: "Pendulum",
        spotifyId: "6tC2iHfUlzB2W4ntXXL2BH",
      },
      {
        title: "Block Rockin' Beats",
        artist: "The Chemical Brothers",
        spotifyId: "1FNvrp5K02oThumS6gllzp",
      },
      {
        title: "Robot Rock",
        artist: "Daft Punk",
        spotifyId: "7LL40F6YdZgeiQ6en1c7Lk",
      },
      {
        title: "Genesis",
        artist: "Justice",
        spotifyId: "4wSmqFg31t6LsQWtzYAJob",
      },
    ],
  },
  "hip-hop": {
    easy: [
      {
        title: "Juicy",
        artist: "The Notorious B.I.G.",
        spotifyId: "5ByAIlEEnxYdvpnezg7HTX",
      },
      {
        title: "C.R.E.A.M.",
        artist: "Wu-Tang Clan",
        spotifyId: "119c93MHjrDLJTApCVGpvx",
      },
      {
        title: "Electric Relaxation",
        artist: "A Tribe Called Quest",
        spotifyId: "0eEXcw3JLVXcRxYrVYMy68",
      },
      {
        title: "The World Is Yours",
        artist: "Nas",
        spotifyId: "7G3lxTsMfSx4yarMkfgnTC",
      },
      {
        title: "Money Trees",
        artist: "Kendrick Lamar",
        spotifyId: "74tLlkN3rgVzRqQJgPfink",
      },
      {
        title: "Self Care",
        artist: "Mac Miller",
        spotifyId: "5bJ1DrEM4hNCafcDd1oxHx",
      },
      {
        title: "The Light",
        artist: "Common",
        spotifyId: "2X2S3KBzWe2xrjMi8ILtTF",
      },
      {
        title: "Eye Know",
        artist: "De La Soul",
        spotifyId: "4xQMFoD33vx6stB1UzfA6s",
      },
      {
        title: "Passin' Me By",
        artist: "The Pharcyde",
        spotifyId: "4G3dZN9o3o2X4VKwt4CLts",
      },
      {
        title: "Love Yourz",
        artist: "J. Cole",
        spotifyId: "2e3Ea0o24lReQFR4FA7yXH",
      },
      {
        title: "Redbone",
        artist: "Childish Gambino",
        spotifyId: "3vQ4T78TTMOjQXGfXVKQJo",
      },
      {
        title: "Passionfruit",
        artist: "Drake",
        spotifyId: "5mCPDVBb16L4XQwDdbRUpz",
      },
      {
        title: "See You Again",
        artist: "Tyler, The Creator",
        spotifyId: "7KA4W4McWYRpgf0fWsJZWB",
      },
      {
        title: "Doo Wop (That Thing)",
        artist: "Lauryn Hill",
        spotifyId: "0uEp9E98JB5awlA084uaIg",
      },
      {
        title: "Gin and Juice",
        artist: "Snoop Dogg",
        spotifyId: "39QBkWKnap8wRSW4WB9OK0",
      },
    ],
    steady: [
      {
        title: "Still D.R.E.",
        artist: "Dr. Dre",
        spotifyId: "503OTo2dSqe7qk76rgsbep",
      },
      {
        title: "HUMBLE.",
        artist: "Kendrick Lamar",
        spotifyId: "7KXjTSCq5nL1LoYtL7XAwS",
      },
      {
        title: "The Next Episode",
        artist: "Dr. Dre",
        spotifyId: "4LwU4Vp6od3Sb08CsP99GC",
      },
      {
        title: "Ms. Jackson",
        artist: "Outkast",
        spotifyId: "0I3q5fE6wg7LIfHGngUTnV",
      },
      {
        title: "In Da Club",
        artist: "50 Cent",
        spotifyId: "7iL6o9tox1zgHpKUfh9vuC",
      },
      {
        title: "Empire State Of Mind",
        artist: "JAY-Z & Alicia Keys",
        spotifyId: "2igwFfvr1OAGX9SKDCPBwO",
      },
      {
        title: "Gold Digger",
        artist: "Kanye West",
        spotifyId: "3QHPHLAkYV5cQBUYs6rowx",
      },
      {
        title: "Get Ur Freak On",
        artist: "Missy Elliott",
        spotifyId: "6zsk6uF3MxfIeHPlubKBvR",
      },
      {
        title: "SICKO MODE",
        artist: "Travis Scott",
        spotifyId: "2xLMifQCjDGFmkHkpNLD9h",
      },
      {
        title: "God's Plan",
        artist: "Drake",
        spotifyId: "6DCZcSspjsKoFjzjrWoCdn",
      },
      {
        title: "Gangsta's Paradise",
        artist: "Coolio",
        spotifyId: "1DIXPcTDzTj8ZMHt3PDt8p",
      },
      {
        title: "Hot In Herre",
        artist: "Nelly",
        spotifyId: "04KTF78FFg8sOHC1BADqbY",
      },
      {
        title: "The Real Slim Shady",
        artist: "Eminem",
        spotifyId: "3yfqSUWxFvZELEM4PmlwIR",
      },
      {
        title: "It's Tricky",
        artist: "Run-D.M.C.",
        spotifyId: "6jBCehpNMkwFVF3dz4nLIW",
      },
      {
        title: "Stronger",
        artist: "Kanye West",
        spotifyId: "0j2T0R9dR9qdJYsB7ciXhf",
      },
    ],
    hard: [
      {
        title: "Lose Yourself",
        artist: "Eminem",
        spotifyId: "5Z01UMMf7V1o0MzF86s6WJ",
      },
      {
        title: "Can't Hold Us",
        artist: "Macklemore & Ryan Lewis",
        spotifyId: "3bidbhpOYeV4knp8AIu8Xn",
      },
      {
        title: "DNA.",
        artist: "Kendrick Lamar",
        spotifyId: "6HZILIRieu8S0iqY8kIKhj",
      },
      {
        title: "POWER",
        artist: "Kanye West",
        spotifyId: "2gZUPNdnz5Y45eiGxpHGSc",
      },
      {
        title: "B.O.B",
        artist: "Outkast",
        spotifyId: "3WibbMr6canxRJXhNtAvLU",
      },
      {
        title: "Sabotage",
        artist: "Beastie Boys",
        spotifyId: "0Puj4YlTm6xNzDDADXHMI9",
      },
      {
        title: "Legend Has It",
        artist: "Run The Jewels",
        spotifyId: "0b7MT4fpCPP2luL199lUeG",
      },
      {
        title: "Break Ya Neck",
        artist: "Busta Rhymes",
        spotifyId: "7gKgd0P3dAAePiSQQBqrlf",
      },
      {
        title: "Lose Control",
        artist: "Missy Elliott",
        spotifyId: "0UaMYEvWZi0ZqiDOoHU3YI",
      },
      {
        title: "Black Skinhead",
        artist: "Kanye West",
        spotifyId: "722tgOgdIbNe3BEyLnejw4",
      },
      {
        title: "Without Me",
        artist: "Eminem",
        spotifyId: "7lQ8MOhq6IN2w8EYcFNSUk",
      },
      {
        title: "99 Problems",
        artist: "JAY-Z",
        spotifyId: "7IdFdRlCjUi6kkhbPoRfnw",
      },
      {
        title: "Bring the Noise",
        artist: "Public Enemy",
        spotifyId: "5BiuxSuxOZ9CcQ6SqICsDv",
      },
      {
        title: "m.A.A.d city",
        artist: "Kendrick Lamar",
        spotifyId: "3qX1dqmDdmMvvfMVfsx4Bh",
      },
      {
        title: "Insane in the Brain",
        artist: "Cypress Hill",
        spotifyId: "1oTHteQbmJw15rPxPVXUTv",
      },
    ],
    "all-out": [
      {
        title: "X Gon' Give It To Ya",
        artist: "DMX",
        spotifyId: "1zzxoZVylsna2BQB65Ppcb",
      },
      {
        title: "'Till I Collapse",
        artist: "Eminem",
        spotifyId: "4xkOaSrkexMciUUogZKVTS",
      },
      {
        title: "Party Up (Up in Here)",
        artist: "DMX",
        spotifyId: "3Y4BqG5FGXgGFQaJzX1MQC",
      },
      { title: "Slam", artist: "Onyx", spotifyId: "0W2mz7mvaBaEsC4rmoRNPn" },
      {
        title: "Get Low",
        artist: "Lil Jon & The East Side Boyz",
        spotifyId: "0r2Bul2NuCViraT2zX1l5j",
      },
      {
        title: "Rap God",
        artist: "Eminem",
        spotifyId: "6or1bKJiZ06IlK0vFvY75k",
      },
      {
        title: "FE!N",
        artist: "Travis Scott",
        spotifyId: "42VsgItocQwOQC3XWZ8JNA",
      },
      {
        title: "Ultimate",
        artist: "Denzel Curry",
        spotifyId: "6R0GRYk2vs2XuBVemYK5YZ",
      },
      {
        title: "Numb / Encore",
        artist: "JAY-Z & Linkin Park",
        spotifyId: "7dyluIqv7QYVTXXZiMWPHW",
      },
      {
        title: "(Rock) Superstar",
        artist: "Cypress Hill",
        spotifyId: "5hYr8yRbQLFE20oS7Mi3T2",
      },
      {
        title: "Stand Up",
        artist: "Ludacris",
        spotifyId: "2CtCwQhY0ZLvr8L2l8Bo6e",
      },
      {
        title: "No Sleep Till Brooklyn",
        artist: "Beastie Boys",
        spotifyId: "5qxChyzKLEyoPJ5qGrdurN",
      },
      {
        title: "Woo Hah!! Got You All in Check",
        artist: "Busta Rhymes",
        spotifyId: "09WxJCWFMWAxTHBLLelpDS",
      },
      {
        title: "Da Rockwilder",
        artist: "Method Man & Redman",
        spotifyId: "4anqYZt4APNlFwQixpbdZR",
      },
      {
        title: "Work It",
        artist: "Missy Elliott",
        spotifyId: "3jagJCUbdqhDSPuxP8cAqF",
      },
    ],
  },
  pop: {
    easy: [
      {
        title: "Viva la Vida",
        artist: "Coldplay",
        spotifyId: "4zOfy9kqJlG0ZXvcaSh4gv",
      },
      {
        title: "Happy",
        artist: "Pharrell Williams",
        spotifyId: "60nZcImufyMA1MKQY3dcCH",
      },
      {
        title: "Watermelon Sugar",
        artist: "Harry Styles",
        spotifyId: "6UelLqGlWMcVH1E5c4H7lY",
      },
      {
        title: "Sunflower",
        artist: "Post Malone & Swae Lee",
        spotifyId: "3KkXRkHbMCARz0aVfEt68P",
      },
      { title: "Royals", artist: "Lorde", spotifyId: "2dLLR6qlu5UJ5gk0dKz0h3" },
      {
        title: "I'm Yours",
        artist: "Jason Mraz",
        spotifyId: "1EzrEOXmMH3G43AXT1y7pA",
      },
      {
        title: "Just the Way You Are",
        artist: "Bruno Mars",
        spotifyId: "47Slg6LuqLaX0VodpSCvPt",
      },
      {
        title: "Clocks",
        artist: "Coldplay",
        spotifyId: "0BCPKOYdS2jbQ8iyB56Zns",
      },
      {
        title: "Sunday Morning",
        artist: "Maroon 5",
        spotifyId: "5qII2n90lVdPDcgXEEVHNy",
      },
      {
        title: "As It Was",
        artist: "Harry Styles",
        spotifyId: "4Dvkj6JhhA12EX05fT7y2e",
      },
      {
        title: "Thinking Out Loud",
        artist: "Ed Sheeran",
        spotifyId: "34gCuhDGsG4bRPIf9bb02f",
      },
      {
        title: "BIRDS OF A FEATHER",
        artist: "Billie Eilish",
        spotifyId: "6dOtVTDdiauQNBQEDOtlAB",
      },
      {
        title: "Espresso",
        artist: "Sabrina Carpenter",
        spotifyId: "1vLqigPHwiFnXsfrLMehV1",
      },
      {
        title: "Shape of You",
        artist: "Ed Sheeran",
        spotifyId: "7qiZfU4dY1lWllzX7mPBI3",
      },
      {
        title: "drivers license",
        artist: "Olivia Rodrigo",
        spotifyId: "7lPN2DXiMsVn7XUKtOW1CS",
      },
    ],
    steady: [
      {
        title: "Blinding Lights",
        artist: "The Weeknd",
        spotifyId: "0VjIjW4GlUZAMYd2vXMi3b",
      },
      {
        title: "Levitating",
        artist: "Dua Lipa",
        spotifyId: "39LLxExYz6ewLAcYrzQQyP",
      },
      {
        title: "Shake It Off",
        artist: "Taylor Swift",
        spotifyId: "0cqRj7pUJDkTCEsJkx8snD",
      },
      {
        title: "bad guy",
        artist: "Billie Eilish",
        spotifyId: "2Fxmhks0bxGSBdJ92vM42m",
      },
      {
        title: "Rolling in the Deep",
        artist: "Adele",
        spotifyId: "4OSBTYWVwsQhGLF9NHvIbR",
      },
      {
        title: "Teenage Dream",
        artist: "Katy Perry",
        spotifyId: "235LXPXfi0SmOaS9TaCh3c",
      },
      {
        title: "Cruel Summer",
        artist: "Taylor Swift",
        spotifyId: "1BxfuPKGuaTgP7aM0Bbdwr",
      },
      {
        title: "CAN'T STOP THE FEELING!",
        artist: "Justin Timberlake",
        spotifyId: "6JV2JOEocMgcZxYSZelKcc",
      },
      {
        title: "About Damn Time",
        artist: "Lizzo",
        spotifyId: "4a3D8glGZxhlJfOs1Czc3c",
      },
      {
        title: "Say So",
        artist: "Doja Cat",
        spotifyId: "3Dv1eDb0MEgF93GpLXlucZ",
      },
      {
        title: "Adore You",
        artist: "Harry Styles",
        spotifyId: "3jjujdWJ72nww5eGnfs2E7",
      },
      {
        title: "Flowers",
        artist: "Miley Cyrus",
        spotifyId: "7DSAEUvxU8FajXtRloy8M0",
      },
      {
        title: "Don't Start Now",
        artist: "Dua Lipa",
        spotifyId: "3PfIrDoz19wz7qK7tYeu62",
      },
      {
        title: "24K Magic",
        artist: "Bruno Mars",
        spotifyId: "6b8Be6ljOzmkOmFslEb23P",
      },
      {
        title: "Billie Jean",
        artist: "Michael Jackson",
        spotifyId: "7J1uxwnxfQLu4APicE5Rnj",
      },
    ],
    hard: [
      {
        title: "Uptown Funk",
        artist: "Mark Ronson & Bruno Mars",
        spotifyId: "32OlwWuMpZ6b0aN2RZOeMS",
      },
      {
        title: "Shut Up and Dance",
        artist: "Walk the Moon",
        spotifyId: "4kbj5MwxO1bq9wjT5g9HaA",
      },
      {
        title: "A Sky Full of Stars",
        artist: "Coldplay",
        spotifyId: "0FDzzruyVECATHXKHFs9eJ",
      },
      {
        title: "Roar",
        artist: "Katy Perry",
        spotifyId: "27tNWlhdAryQY04Gb2ZhUI",
      },
      {
        title: "Stronger (What Doesn't Kill You)",
        artist: "Kelly Clarkson",
        spotifyId: "1nInOsHbtotAmEOQhtvnzP",
      },
      {
        title: "Cheap Thrills",
        artist: "Sia",
        spotifyId: "2ONIJ40u0Attbm3miIIpNO",
      },
      {
        title: "Just Dance",
        artist: "Lady Gaga",
        spotifyId: "1dzQoRqT5ucxXVaAhTcT0J",
      },
      {
        title: "Don't Stop the Music",
        artist: "Rihanna",
        spotifyId: "0ByMNEPAPpOR5H69DVrTNy",
      },
      {
        title: "Can't Feel My Face",
        artist: "The Weeknd",
        spotifyId: "22VdIZQfgXJea34mQxlt81",
      },
      {
        title: "Believer",
        artist: "Imagine Dragons",
        spotifyId: "0pqnGHJpmpxLKifKRmU6WP",
      },
      {
        title: "Counting Stars",
        artist: "OneRepublic",
        spotifyId: "2tpWsVSb9UEmDRxAl1zhX1",
      },
      {
        title: "Toxic",
        artist: "Britney Spears",
        spotifyId: "6I9VzXrHxO9rA9A5euc8Ak",
      },
      {
        title: "Crazy in Love",
        artist: "Beyonc\u00e9",
        spotifyId: "5IVuqXILoxVWvWEPm82Jxr",
      },
      { title: "So What", artist: "P!nk", spotifyId: "0JiY190vktuhSGN6aqJdrt" },
      {
        title: "Bad Blood",
        artist: "Taylor Swift",
        spotifyId: "0TvQLMecTE8utzoNmvXRbK",
      },
    ],
    "all-out": [
      {
        title: "Bad Romance",
        artist: "Lady Gaga",
        spotifyId: "0SiywuOBRcynK0uKGWdCnn",
      },
      {
        title: "Physical",
        artist: "Dua Lipa",
        spotifyId: "3AzjcOeAmA57TIOr9zF1ZW",
      },
      {
        title: "TiK ToK",
        artist: "Kesha",
        spotifyId: "0HPD5WQqrq7wPWR7P7Dw1i",
      },
      {
        title: "Poker Face",
        artist: "Lady Gaga",
        spotifyId: "1QV6tiMFM6fSOKOGLMHYYg",
      },
      {
        title: "Run the World (Girls)",
        artist: "Beyonc\u00e9",
        spotifyId: "1uXbwHHfgsXcUKfSZw5ZJ0",
      },
      {
        title: "Only Girl (In The World)",
        artist: "Rihanna",
        spotifyId: "0AH6WMe3OlAlUb5miXt2FQ",
      },
      {
        title: "Give Me Everything",
        artist: "Pitbull",
        spotifyId: "4QNpBfC0zvjKqPJcyqBy9W",
      },
      {
        title: "Party Rock Anthem",
        artist: "LMFAO",
        spotifyId: "1ve0SgTZkv3wdggJLqtBYU",
      },
      {
        title: "Pump It",
        artist: "Black Eyed Peas",
        spotifyId: "2ygMBIctKIAfbEBcT9065L",
      },
      {
        title: "Till the World Ends",
        artist: "Britney Spears",
        spotifyId: "38iU2jg98IZZEIJPrP7aWD",
      },
      {
        title: "DJ Got Us Fallin' In Love",
        artist: "Usher",
        spotifyId: "4356Typ82hUiFAynbLYbPn",
      },
      {
        title: "Good Feeling",
        artist: "Flo Rida",
        spotifyId: "2LEF1A8DOZ9wRYikWgVlZ8",
      },
      {
        title: "Dynamite",
        artist: "Taio Cruz",
        spotifyId: "2CEgGE6aESpnmtfiZwYlbV",
      },
      {
        title: "I Love It",
        artist: "Icona Pop",
        spotifyId: "1rhXXcrYp9RRObN5gsmqCU",
      },
      {
        title: "Gonna Make You Sweat (Everybody Dance Now)",
        artist: "C+C Music Factory",
        spotifyId: "36rXHqN7D1ETFhyKXXKs4w",
      },
    ],
  },
};
