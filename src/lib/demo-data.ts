import { buildYouTubeSearchQuery, rankYouTubeCandidates, type RawYouTubeVideo } from "./matcher";
import type { SpotifyPlaylistDetail, SpotifyTrack, TrackMatchState } from "./types";

function svgDataUri(svg: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

function makeThumb(label: string, accent: string, bg1: string, bg2: string): string {
  const safe = label.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  return svgDataUri(
    `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180" viewBox="0 0 320 180">
      <defs>
        <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="${bg1}"/>
          <stop offset="100%" stop-color="${bg2}"/>
        </linearGradient>
      </defs>
      <rect width="320" height="180" fill="url(#g)"/>
      <circle cx="265" cy="36" r="64" fill="${accent}" fill-opacity="0.16"/>
      <rect x="20" y="132" width="46" height="4" rx="2" fill="${accent}"/>
      <text x="20" y="114" fill="#ffffff" font-family="system-ui,sans-serif" font-size="18" font-weight="700" letter-spacing="-0.02em">${safe.slice(0, 24)}</text>
      <text x="20" y="154" fill="rgba(255,255,255,0.72)" font-family="monospace" font-size="10">OFFICIAL VIDEO PREVIEW</text>
      <circle cx="282" cy="144" r="18" fill="rgba(0,0,0,0.45)"/>
      <polygon points="277,136 277,152 291,144" fill="#ffffff"/>
    </svg>`
  );
}

function makeCover(title: string, subtitle: string, bg1: string, bg2: string, accent: string): string {
  return svgDataUri(
    `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="400" viewBox="0 0 400 400">
      <defs>
        <linearGradient id="c" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="${bg1}"/>
          <stop offset="100%" stop-color="${bg2}"/>
        </linearGradient>
      </defs>
      <rect width="400" height="400" fill="url(#c)"/>
      <circle cx="200" cy="176" r="96" fill="none" stroke="${accent}" stroke-opacity="0.45" stroke-width="2"/>
      <circle cx="200" cy="176" r="62" fill="${accent}" fill-opacity="0.2"/>
      <circle cx="200" cy="176" r="14" fill="#111110"/>
      <text x="32" y="326" fill="#ffffff" font-family="system-ui,sans-serif" font-size="28" font-weight="700" letter-spacing="-0.03em">${title}</text>
      <text x="32" y="358" fill="rgba(255,255,255,0.72)" font-family="monospace" font-size="13">${subtitle}</text>
    </svg>`
  );
}

interface DemoSeed {
  id: string | null;
  title: string;
  primaryArtist: string;
  artists: string[];
  album: string;
  durationMs: number;
  isLocal?: boolean;
  isUnavailable?: boolean;
  palette: [string, string, string];
  candidates: Array<{
    videoId: string;
    title: string;
    channelTitle: string;
    durationMs: number;
    viewCount: number;
    publishedAt: string;
  }>;
}

const DEMO_SEEDS: DemoSeed[] = [
  {
    id: "0VjIjW4GlUZAMYd2vXMi3b",
    title: "Blinding Lights",
    primaryArtist: "The Weeknd",
    artists: ["The Weeknd"],
    album: "After Hours",
    durationMs: 200_040,
    palette: ["#1e1312", "#7f1d1d", "#f59e0b"],
    candidates: [
      {
        videoId: "4NRXx6U8ABQ",
        title: "The Weeknd - Blinding Lights (Official Video)",
        channelTitle: "TheWeekndVEVO",
        durationMs: 263_000,
        viewCount: 912_400_000,
        publishedAt: "2020-01-21T18:00:00Z",
      },
      {
        videoId: "fHI8X4OXluQ",
        title: "The Weeknd - Blinding Lights (Official Audio)",
        channelTitle: "TheWeekndVEVO",
        durationMs: 201_000,
        viewCount: 745_000_000,
        publishedAt: "2019-11-29T05:00:00Z",
      },
      {
        videoId: "XwxLwG2_Sxk",
        title: "The Weeknd - Blinding Lights (Official Lyric Video)",
        channelTitle: "The Weeknd",
        durationMs: 203_000,
        viewCount: 118_000_000,
        publishedAt: "2019-12-06T17:00:00Z",
      },
      {
        videoId: "demoBLive01",
        title: "The Weeknd - Blinding Lights (Live at Jimmy Kimmel)",
        channelTitle: "Jimmy Kimmel Live",
        durationMs: 215_000,
        viewCount: 14_200_000,
        publishedAt: "2020-01-23T09:00:00Z",
      },
    ],
  },
  {
    id: "2TpxZ7JUBn3uw46aR7qd6V",
    title: "Instant Crush (feat. Julian Casablancas) - Remastered",
    primaryArtist: "Daft Punk",
    artists: ["Daft Punk", "Julian Casablancas"],
    album: "Random Access Memories",
    durationMs: 337_560,
    palette: ["#101820", "#1e3a5f", "#38bdf8"],
    candidates: [
      {
        videoId: "a5uQMwRMHcs",
        title: "Daft Punk - Instant Crush (Official Video) ft. Julian Casablancas",
        channelTitle: "DaftPunkVEVO",
        durationMs: 339_000,
        viewCount: 735_000_000,
        publishedAt: "2013-12-06T16:00:00Z",
      },
      {
        videoId: "demoICaud01",
        title: "Instant Crush (feat. Julian Casablancas) - Audio",
        channelTitle: "Daft Punk - Topic",
        durationMs: 337_000,
        viewCount: 82_000_000,
        publishedAt: "2013-05-17T00:00:00Z",
      },
      {
        videoId: "demoIClyr02",
        title: "Daft Punk ft. Julian Casablancas - Instant Crush (Lyrics)",
        channelTitle: "Indie Vibes",
        durationMs: 336_000,
        viewCount: 6_400_000,
        publishedAt: "2018-04-12T12:00:00Z",
      },
    ],
  },
  {
    id: "6lanRgr6wXibZr8KgzXxBl",
    title: "Midnight City",
    primaryArtist: "M83",
    artists: ["M83"],
    album: "Hurry Up, We're Dreaming",
    durationMs: 243_960,
    palette: ["#0f172a", "#334155", "#f97316"],
    candidates: [
      {
        videoId: "dX3k_QDnzHE",
        title: "M83 'Midnight City' Official video",
        channelTitle: "M83",
        durationMs: 243_000,
        viewCount: 382_000_000,
        publishedAt: "2011-10-17T14:00:00Z",
      },
      {
        videoId: "demoMCrmx01",
        title: "M83 - Midnight City (Eric Prydz Private Remix)",
        channelTitle: "Electronic Classics",
        durationMs: 312_000,
        viewCount: 28_000_000,
        publishedAt: "2012-03-08T10:00:00Z",
      },
      {
        videoId: "demoMCliv02",
        title: "M83 - Midnight City (Live at Glastonbury)",
        channelTitle: "BBC Music",
        durationMs: 268_000,
        viewCount: 9_100_000,
        publishedAt: "2016-06-25T20:00:00Z",
      },
    ],
  },
  {
    id: "4VqPOruhp5EdPBeR92t6lQ",
    title: "The Less I Know The Better",
    primaryArtist: "Tame Impala",
    artists: ["Tame Impala"],
    album: "Currents",
    durationMs: 216_320,
    palette: ["#1f2937", "#0f766e", "#f43f5e"],
    candidates: [
      {
        videoId: "sBzrzS1Ag_g",
        title: "Tame Impala - The Less I Know The Better (Official Video)",
        channelTitle: "tameimpalaVEVO",
        durationMs: 230_000,
        viewCount: 295_000_000,
        publishedAt: "2015-11-27T11:00:00Z",
      },
      {
        videoId: "demoTIaud01",
        title: "Tame Impala - The Less I Know The Better (Official Audio)",
        channelTitle: "Tame Impala",
        durationMs: 217_000,
        viewCount: 189_000_000,
        publishedAt: "2015-07-17T00:00:00Z",
      },
      {
        videoId: "demoTIslw02",
        title: "the less i know the better (slowed + reverb)",
        channelTitle: "Late Night Edits",
        durationMs: 254_000,
        viewCount: 18_500_000,
        publishedAt: "2021-02-14T18:00:00Z",
      },
    ],
  },
  {
    id: "0e7ipj03S05BNilyu5bRzt",
    title: "Electric Feel",
    primaryArtist: "MGMT",
    artists: ["MGMT"],
    album: "Oracular Spectacular",
    durationMs: 229_640,
    palette: ["#14532d", "#065f46", "#eab308"],
    candidates: [
      {
        videoId: "MmZexg8sxyk",
        title: "MGMT - Electric Feel (Official HD Video)",
        channelTitle: "MGMTVEVO",
        durationMs: 228_000,
        viewCount: 241_000_000,
        publishedAt: "2009-10-25T15:00:00Z",
      },
      {
        videoId: "demoEFrmx01",
        title: "MGMT - Electric Feel (Justice Remix)",
        channelTitle: "Indie Dance Archive",
        durationMs: 325_000,
        viewCount: 31_000_000,
        publishedAt: "2010-08-19T12:00:00Z",
      },
      {
        videoId: "demoEFlyr02",
        title: "Electric Feel - MGMT (Lyrics)",
        channelTitle: "Lyrics Vault",
        durationMs: 230_000,
        viewCount: 4_100_000,
        publishedAt: "2019-07-02T14:00:00Z",
      },
    ],
  },
  {
    id: "2WfaOiMkCvy7F5fcp2zZ8L",
    title: "Take On Me - 2015 Remaster",
    primaryArtist: "a-ha",
    artists: ["a-ha"],
    album: "Hunting High and Low",
    durationMs: 225_280,
    palette: ["#1c1917", "#44403c", "#f59e0b"],
    candidates: [
      {
        videoId: "djV11Xbc914",
        title: "a-ha - Take On Me (Official Video) [4K]",
        channelTitle: "a-ha",
        durationMs: 244_000,
        viewCount: 2_100_000_000,
        publishedAt: "2010-01-06T12:00:00Z",
      },
      {
        videoId: "demoTOliv01",
        title: "a-ha - Take On Me (Live From MTV Unplugged)",
        channelTitle: "a-ha",
        durationMs: 266_000,
        viewCount: 142_000_000,
        publishedAt: "2017-10-06T14:00:00Z",
      },
      {
        videoId: "demoTOcov02",
        title: "Take On Me - Acoustic Cover",
        channelTitle: "Bedroom Covers",
        durationMs: 214_000,
        viewCount: 920_000,
        publishedAt: "2020-05-11T09:00:00Z",
      },
    ],
  },
  {
    id: "3n3Ppam7vgaVa1iaRUc9Lp",
    title: "Mr. Brightside",
    primaryArtist: "The Killers",
    artists: ["The Killers"],
    album: "Hot Fuss",
    durationMs: 222_973,
    palette: ["#27272a", "#52525b", "#10b981"],
    candidates: [
      {
        videoId: "gGdGFtwCNBE",
        title: "The Killers - Mr. Brightside (Official Music Video)",
        channelTitle: "TheKillersVEVO",
        durationMs: 227_000,
        viewCount: 684_000_000,
        publishedAt: "2009-06-16T21:00:00Z",
      },
      {
        videoId: "demoMBliv01",
        title: "The Killers - Mr. Brightside (Live at Royal Albert Hall)",
        channelTitle: "TheKillersVEVO",
        durationMs: 264_000,
        viewCount: 52_000_000,
        publishedAt: "2011-02-10T10:00:00Z",
      },
      {
        videoId: "demoMBlyr02",
        title: "The Killers - Mr. Brightside Lyrics",
        channelTitle: "Rock Lyrics Hub",
        durationMs: 223_000,
        viewCount: 19_000_000,
        publishedAt: "2014-03-22T09:00:00Z",
      },
    ],
  },
  {
    id: "5W3cjX2J3tjhG8zb6u0qHn",
    title: "Harder, Better, Faster, Stronger (Live)",
    primaryArtist: "Daft Punk",
    artists: ["Daft Punk"],
    album: "Alive 2007",
    durationMs: 264_000,
    palette: ["#09090b", "#18181b", "#ef4444"],
    candidates: [
      {
        videoId: "demoHBliv01",
        title: "Daft Punk - Around The World / Harder Better Faster Stronger (Live)",
        channelTitle: "Daft Punk",
        durationMs: 312_000,
        viewCount: 44_000_000,
        publishedAt: "2014-04-01T10:00:00Z",
      },
      {
        videoId: "gAjR4_CbPpQ",
        title: "Daft Punk - Harder, Better, Faster, Stronger (Official Video)",
        channelTitle: "Daft Punk",
        durationMs: 225_000,
        viewCount: 274_000_000,
        publishedAt: "2009-02-19T12:00:00Z",
      },
      {
        videoId: "demoHBcov02",
        title: "Harder Better Faster Stronger reaction video",
        channelTitle: "First Time Listeners",
        durationMs: 495_000,
        viewCount: 120_000,
        publishedAt: "2022-09-12T18:00:00Z",
      },
    ],
  },
  {
    id: "6RUKPb4LETWmmr3iAEQktW",
    title: "Something Just Like This",
    primaryArtist: "The Chainsmokers",
    artists: ["The Chainsmokers", "Coldplay"],
    album: "Memories...Do Not Open",
    durationMs: 247_160,
    palette: ["#1e293b", "#0369a1", "#22d3ee"],
    candidates: [
      {
        videoId: "FM7MFYoylVs",
        title: "The Chainsmokers & Coldplay - Something Just Like This (Lyric)",
        channelTitle: "ChainsmokersVEVO",
        durationMs: 247_000,
        viewCount: 2_300_000_000,
        publishedAt: "2017-02-22T14:00:00Z",
      },
      {
        videoId: "demoSJaud01",
        title: "Something Just Like This (Official Audio)",
        channelTitle: "The Chainsmokers - Topic",
        durationMs: 247_000,
        viewCount: 14_000_000,
        publishedAt: "2017-02-22T00:00:00Z",
      },
      {
        videoId: "demoSJliv02",
        title: "Coldplay & Chainsmokers - Something Just Like This (BRITs Live)",
        channelTitle: "BRITs",
        durationMs: 256_000,
        viewCount: 38_000_000,
        publishedAt: "2017-02-23T01:00:00Z",
      },
    ],
  },
  {
    id: "4VqPOruhp5EdPBeR92t6lQ", // intentional duplicate to demonstrate dedupe & cache reuse!
    title: "The Less I Know The Better",
    primaryArtist: "Tame Impala",
    artists: ["Tame Impala"],
    album: "Currents",
    durationMs: 216_320,
    palette: ["#1f2937", "#0f766e", "#f43f5e"],
    candidates: [
      {
        videoId: "sBzrzS1Ag_g",
        title: "Tame Impala - The Less I Know The Better (Official Video)",
        channelTitle: "tameimpalaVEVO",
        durationMs: 230_000,
        viewCount: 295_000_000,
        publishedAt: "2015-11-27T11:00:00Z",
      },
    ],
  },
  {
    id: null,
    title: "Unavailable Region-Locked Track",
    primaryArtist: "Unknown Artist",
    artists: [],
    album: "—",
    durationMs: 0,
    isUnavailable: true,
    palette: ["#3f3f46", "#27272a", "#71717a"],
    candidates: [],
  },
  {
    id: "1rfofaqEpACxVEHIZBJe6W",
    title: "Do I Wanna Know?",
    primaryArtist: "Arctic Monkeys",
    artists: ["Arctic Monkeys"],
    album: "AM",
    durationMs: 272_394,
    palette: ["#09090b", "#262626", "#e5e5e5"],
    candidates: [
      {
        videoId: "bpOSxM0rNPM",
        title: "Arctic Monkeys - Do I Wanna Know? (Official Video)",
        channelTitle: "Official Arctic Monkeys",
        durationMs: 266_000,
        viewCount: 1_700_000_000,
        publishedAt: "2013-06-19T12:00:00Z",
      },
      {
        videoId: "demoDIlyr01",
        title: "Arctic Monkeys - Do I Wanna Know? (Lyrics)",
        channelTitle: "Soundwave Lyrics",
        durationMs: 272_000,
        viewCount: 41_000_000,
        publishedAt: "2018-11-04T08:00:00Z",
      },
      {
        videoId: "demoDIcov02",
        title: "Do I Wanna Know - Acoustic Guitar Cover",
        channelTitle: "Strings Daily",
        durationMs: 245_000,
        viewCount: 3_200_000,
        publishedAt: "2019-09-14T16:00:00Z",
      },
    ],
  },
];

export function getDemoPlaylistBundle(): {
  playlist: SpotifyPlaylistDetail;
  matches: Record<string, TrackMatchState>;
} {
  const seen = new Map<string, string>();
  const tracks: SpotifyTrack[] = [];
  const matches: Record<string, TrackMatchState> = {};

  DEMO_SEEDS.forEach((seed, index) => {
    const rowId = `demo-row-${index}-${seed.id || "unavailable"}`;
    let isDuplicate = false;
    let duplicateOfRowId: string | null = null;
    if (seed.id) {
      const prev = seen.get(seed.id);
      if (prev) {
        isDuplicate = true;
        duplicateOfRowId = prev;
      } else {
        seen.set(seed.id, rowId);
      }
    }

    const cover = makeCover(
      seed.title.slice(0, 14),
      seed.primaryArtist,
      seed.palette[0],
      seed.palette[1],
      seed.palette[2]
    );

    const track: SpotifyTrack = {
      rowId,
      index,
      id: seed.id,
      title: seed.title,
      primaryArtist: seed.primaryArtist,
      artists: seed.artists,
      album: seed.album,
      albumArtUrl: seed.isUnavailable ? null : cover,
      durationMs: seed.durationMs,
      spotifyUrl: seed.id ? `https://open.spotify.com/track/${seed.id}` : null,
      isLocal: Boolean(seed.isLocal),
      isUnavailable: Boolean(seed.isUnavailable),
      isDuplicate,
      duplicateOfRowId,
    };

    tracks.push(track);

    if (track.isUnavailable) {
      matches[rowId] = {
        status: "unavailable",
        searchQuery: "",
        selectedVideoId: null,
        selectedCandidate: null,
        alternatives: [],
        skipped: true,
        error: "Track removed or unavailable on Spotify.",
      };
      return;
    }

    const query = buildYouTubeSearchQuery(track);
    const rawVideos: RawYouTubeVideo[] = seed.candidates.map((c) => ({
      ...c,
      channelId: `UC_demo_${c.videoId.slice(0, 8)}`,
      thumbnailUrl: makeThumb(seed.title, seed.palette[2], seed.palette[0], seed.palette[1]),
      categoryId: "10",
    }));
    const ranked = rankYouTubeCandidates(track, rawVideos);
    const top = ranked[0] || null;
    const alts = ranked.slice(1, 4);

    matches[rowId] = {
      status: isDuplicate ? "cached" : "matched",
      searchQuery: query,
      selectedVideoId: top?.videoId ?? null,
      selectedCandidate: top,
      alternatives: alts,
      skipped: isDuplicate, // default duplicate to skipped so users notice dedupe immediately
      fromCache: isDuplicate,
      matchedAt: new Date().toISOString(),
    };
  });

  const playlist: SpotifyPlaylistDetail = {
    id: "demo-night-drive-mvs",
    name: "Late Night Music Videos (Demo)",
    description:
      "Sample playlist with remastered suffixes, a live version, a lyric-only top video, one duplicate track, and one unavailable track to test Soundreel without using API quota.",
    coverUrl: makeCover("Late Night", "12 TRACKS · DEMO REEL", "#111827", "#3f3f46", "#16a34a"),
    ownerName: "Soundreel Studio",
    totalTracks: tracks.length,
    loadedTracks: tracks.length,
    isPublic: true,
    spotifyUrl: "https://open.spotify.com",
    tracks,
    source: "demo",
    warnings: [
      "Demo Mode active: simulated tracks & YouTube rankings run locally with zero quota consumed.",
      "1 unavailable or removed track detected and will be skipped automatically.",
      "1 duplicate track found. It reuses the matched video and is unchecked by default.",
    ],
  };

  return { playlist, matches };
}

export function searchDemoCandidates(trackTitle: string, query: string) {
  const baseLabel = query || trackTitle || "Music Video";
  const seed = DEMO_SEEDS.find(
    (s) =>
      s.title.toLowerCase().includes(trackTitle.toLowerCase()) ||
      query.toLowerCase().includes(s.primaryArtist.toLowerCase())
  );
  const palette = seed?.palette ?? ["#18181b", "#27272a", "#dc2626"];

  const raw: RawYouTubeVideo[] = [
    {
      videoId: `demoSrchA${Math.abs(hashString(baseLabel)) % 90 + 10}`,
      title: `${baseLabel} (Official Music Video)`,
      channelTitle: `${seed?.primaryArtist || "Artist"}VEVO`,
      channelId: "UC_demo_search_a",
      thumbnailUrl: makeThumb(baseLabel, palette[2], palette[0], palette[1]),
      durationMs: (seed?.durationMs || 218_000) + 12_000,
      publishedAt: "2020-04-12T15:00:00Z",
      viewCount: 145_000_000,
      categoryId: "10",
    },
    {
      videoId: `demoSrchB${Math.abs(hashString(baseLabel)) % 90 + 10}`,
      title: `${baseLabel} (Director's Cut Official Video)`,
      channelTitle: seed?.primaryArtist || "Official Artist",
      channelId: "UC_demo_search_b",
      thumbnailUrl: makeThumb("Director Cut", "#f59e0b", "#1c1917", "#44403c"),
      durationMs: (seed?.durationMs || 218_000) + 34_000,
      publishedAt: "2020-06-03T18:00:00Z",
      viewCount: 38_000_000,
      categoryId: "10",
    },
    {
      videoId: `demoSrchC${Math.abs(hashString(baseLabel)) % 90 + 10}`,
      title: `${baseLabel} (Lyrics)`,
      channelTitle: "Pop Lyrics Daily",
      channelId: "UC_demo_search_c",
      thumbnailUrl: makeThumb("Lyrics Video", "#38bdf8", "#0f172a", "#1e293b"),
      durationMs: seed?.durationMs || 218_000,
      publishedAt: "2021-01-19T12:00:00Z",
      viewCount: 11_000_000,
      categoryId: "10",
    },
  ];

  return rankYouTubeCandidates(
    {
      title: seed?.title || trackTitle,
      primaryArtist: seed?.primaryArtist || baseLabel.split(" ")[0] || "Artist",
      artists: seed?.artists || [],
      durationMs: seed?.durationMs || 218_000,
    },
    raw
  );
}

function hashString(input: string): number {
  let h = 0;
  for (let i = 0; i < input.length; i++) {
    h = (Math.imul(31, h) + input.charCodeAt(i)) | 0;
  }
  return h;
}
