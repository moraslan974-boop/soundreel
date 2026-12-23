import type { MatchSignal, SpotifyTrack, YouTubeCandidate } from "./types";

/**
 * Strip noisy edition/feature suffixes from a Spotify track title when building YouTube search queries.
 */
export function cleanTrackTitle(title: string): string {
  let cleaned = title;

  // Remove trailing dash editions like "- Remastered 2011", "- 2009 Remaster", "- Radio Edit", "- Single Version"
  cleaned = cleaned.replace(
    /\s*[-–—]\s*(?:\d{4}\s+)?(?:remaster(?:ed)?|radio edit|single version|album version|explicit|clean|bonus track|deluxe(?: edition)?|expanded(?: edition)?|anniversary(?: edition)?|mono|stereo|original mix)(?:\s+\d{4})?\b.*$/i,
    ""
  );

  // Remove parenthetical/bracketed feat. or remaster tags (preserve Live / Remix / Acoustic!)
  cleaned = cleaned.replace(
    /\s*[\(\[](?:feat\.?|ft\.?|featuring)\s+[^\)\]]+[\)\]]/gi,
    ""
  );
  cleaned = cleaned.replace(
    /\s*[\(\[](?:\d{4}\s+)?(?:remaster(?:ed)?|radio edit|single version|album version|explicit|clean|bonus track|deluxe(?: edition)?|expanded(?: edition)?|mono|stereo|from\s+["']?[^)\]]+)[\)\]]/gi,
    ""
  );

  // Remove inline "feat. ..." suffix
  cleaned = cleaned.replace(/\s+(?:feat\.?|ft\.?|featuring)\s+.+$/i, "");

  return cleaned.replace(/\s+/g, " ").trim() || title.trim();
}

export function buildYouTubeSearchQuery(track: Pick<SpotifyTrack, "title" | "primaryArtist">): string {
  const cleanTitle = cleanTrackTitle(track.title);
  const cleanArtist = track.primaryArtist.trim();
  const isLive = /\blive\b/i.test(track.title);
  const isRemix = /\bremix\b/i.test(track.title);

  if (isLive) {
    return `${cleanArtist} ${cleanTitle} official live video`;
  }
  if (isRemix) {
    return `${cleanArtist} ${cleanTitle} official video`;
  }
  return `${cleanArtist} ${cleanTitle} official music video`;
}

export interface RawYouTubeVideo {
  videoId: string;
  title: string;
  channelTitle: string;
  channelId: string;
  thumbnailUrl: string;
  durationMs: number;
  publishedAt: string;
  viewCount: number | null;
  categoryId?: string;
}

function normalize(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function tokenOverlapRatio(needle: string, haystack: string): number {
  const needleTokens = normalize(needle)
    .split(" ")
    .filter((t) => t.length >= 2);
  if (needleTokens.length === 0) return 0;
  const haySet = new Set(normalize(haystack).split(" "));
  let hits = 0;
  for (const token of needleTokens) {
    if (haySet.has(token)) hits += 1;
  }
  return hits / needleTokens.length;
}

export function scoreYouTubeCandidate(
  track: Pick<SpotifyTrack, "title" | "primaryArtist" | "artists" | "durationMs">,
  video: RawYouTubeVideo
): YouTubeCandidate {
  let score = 40; // neutral baseline
  const signals: MatchSignal[] = [];

  const addSignal = (label: string, points: number, kind?: "positive" | "negative" | "neutral") => {
    score += points;
    signals.push({
      label,
      points,
      kind: kind ?? (points > 0 ? "positive" : points < 0 ? "negative" : "neutral"),
    });
  };

  const titleLower = video.title.toLowerCase();
  const channelLower = video.channelTitle.toLowerCase();
  const normArtist = normalize(track.primaryArtist);
  const normChannel = normalize(video.channelTitle);
  const cleanedTitle = cleanTrackTitle(track.title);

  // Track intent flags from Spotify metadata
  const spotifyIsLive = /\blive\b|\bunplugged\b|\bin concert\b/i.test(track.title);
  const spotifyIsRemix = /\bremix\b|\bflip\b|\bedit\b|\bclub mix\b/i.test(track.title);
  const spotifyIsAcoustic = /\bacoustic\b/i.test(track.title);
  const spotifyIsInstrumental = /\binstrumental\b|\bkaraoke\b/i.test(track.title);
  const spotifyIsSlowed = /\bslowed\b|\breverb\b|\bsped up\b/i.test(track.title);

  // Channel authority signals
  const isVevo = /vevo\b/i.test(video.channelTitle);
  const isTopic = /\s*-\s*topic$/i.test(video.channelTitle);
  const artistMatchesChannel =
    normArtist.length >= 2 &&
    (normChannel.includes(normArtist) ||
      tokenOverlapRatio(track.primaryArtist, video.channelTitle) >= 0.8);
  const isOfficialChannel =
    isVevo ||
    /official\s*artist/i.test(channelLower) ||
    /records\b|recordings\b|music\b/i.test(channelLower) ||
    artistMatchesChannel;

  if (isVevo) {
    addSignal("VEVO channel", 22);
  } else if (isTopic) {
    addSignal("Auto-generated Topic (Art Track)", -16);
  } else if (artistMatchesChannel) {
    addSignal("Artist channel", 16);
  } else if (/\b(?:records|recordings|entertainment|label|music)\b/i.test(channelLower)) {
    addSignal("Label / music channel", 9);
  }

  // Title relevance
  const titleRatio = tokenOverlapRatio(cleanedTitle, video.title);
  if (titleRatio >= 0.99) {
    addSignal("Exact title match", 14);
  } else if (titleRatio >= 0.65) {
    addSignal("Strong title match", 7);
  } else if (titleRatio < 0.4) {
    addSignal("Weak title match", -22);
  }

  const artistInTitleOrChannel =
    tokenOverlapRatio(track.primaryArtist, `${video.title} ${video.channelTitle}`) >= 0.7;
  if (!artistInTitleOrChannel) {
    addSignal("Artist mismatch", -20);
  }

  // Official Music Video positive signals
  if (/\bofficial\s+music\s+video\b|\bm\/v\b|\bofficial\s+m\/v\b|\bofficial\s+mv\b/i.test(titleLower)) {
    addSignal("Official Music Video", 28);
  } else if (/\bofficial\s+video\b|\bmusic\s+video\b/i.test(titleLower)) {
    addSignal("Official Video", 20);
  } else if (/\bvideo\s+oficial\b|\bclip\s+officiel\b|\boffizielles\s+video\b/i.test(titleLower)) {
    addSignal("Official localized video", 22);
  } else if (/\bofficial\s+visualizer\b|\bvisualizer\b/i.test(titleLower)) {
    addSignal("Visualizer (not full MV)", -6);
  }

  // Unwanted format penalties (unless Spotify track itself matches that variant)
  if (/\blyrics?\s*video\b|\blyrics?\b|\bcon\s+letra\b|\bletra\b/i.test(titleLower)) {
    addSignal("Lyric video", -26);
  }
  if (/\bofficial\s+audio\b|\b\(audio\)|\b\[audio\]|\baudio\s+only\b|\bfull\s+audio\b/i.test(titleLower)) {
    addSignal("Static audio upload", -24);
  }
  if (!spotifyIsLive && /\blive\b|\bconcert\b|\bfestival\b|\bsession\b|\btiny\s+desk\b|\bunplugged\b/i.test(titleLower)) {
    addSignal("Live performance", -22);
  }
  if (!spotifyIsRemix && /\bremix\b|\bbootleg\b|\bmashup\b|\bflip\b/i.test(titleLower)) {
    addSignal("Remix variant", -18);
  }
  if (!spotifyIsAcoustic && /\bacoustic\b|\bpiano\s+version\b/i.test(titleLower)) {
    addSignal("Acoustic variant", -16);
  }
  if (!spotifyIsInstrumental && /\binstrumental\b|\bkaraoke\b/i.test(titleLower)) {
    addSignal("Instrumental / karaoke", -28);
  }
  if (!spotifyIsSlowed && /\bslowed\b|\bsped\s+up\b|\bnightcore\b|\breverb\b|\b8d\s+audio\b/i.test(titleLower)) {
    addSignal("Altered speed/reverb", -26);
  }
  if (/\bcover\b|\breaction\b|\breacts?\b|\breview\b|\btutorial\b|\bparody\b|\bshorts\b|#shorts/i.test(titleLower)) {
    addSignal("Cover / reaction / short", -32);
  }
  if (/\bteaser\b|\btrailer\b|\bbehind\s+the\s+scenes\b|\bmaking\s+of\b|\bpreview\b/i.test(titleLower)) {
    addSignal("Teaser / BTS clip", -30);
  }

  // Duration comparison (music videos often have 5-45s cinematic intros/outros)
  let durationDiffSec: number | null = null;
  if (track.durationMs > 0 && video.durationMs > 0) {
    durationDiffSec = (video.durationMs - track.durationMs) / 1000;
    const absDiff = Math.abs(durationDiffSec);
    if (absDiff <= 5) {
      addSignal("Exact duration", 12);
    } else if (durationDiffSec > 5 && durationDiffSec <= 45) {
      addSignal("MV intro/outro buffer", 6);
    } else if (absDiff <= 15) {
      addSignal("Close duration", 5);
    } else if (absDiff > 90 && absDiff <= 180) {
      addSignal("Noticeable length gap", -10);
    } else if (absDiff > 180) {
      addSignal("Major length mismatch", -25);
    }
  }

  // Subtle view count credibility signal
  if (video.viewCount !== null) {
    if (video.viewCount >= 10_000_000) {
      addSignal("10M+ views", 6);
    } else if (video.viewCount >= 1_000_000) {
      addSignal("1M+ views", 3);
    } else if (video.viewCount < 5_000) {
      addSignal("Very low views", -5);
    }
  }

  // Music category bonus (YouTube categoryId 10 = Music)
  if (video.categoryId === "10") {
    score += 3;
  }

  const clampedScore = Math.max(0, Math.min(100, Math.round(score)));
  const confidence: "high" | "medium" | "low" =
    clampedScore >= 75 ? "high" : clampedScore >= 50 ? "medium" : "low";

  return {
    videoId: video.videoId,
    title: video.title,
    channelTitle: video.channelTitle,
    channelId: video.channelId,
    thumbnailUrl: video.thumbnailUrl,
    durationMs: video.durationMs,
    publishedAt: video.publishedAt,
    viewCount: video.viewCount,
    isVevo,
    isOfficialChannel: isOfficialChannel && !isTopic,
    score: clampedScore,
    confidence,
    signals,
    durationDiffSec,
    youtubeUrl: `https://www.youtube.com/watch?v=${video.videoId}`,
  };
}

export function rankYouTubeCandidates(
  track: Pick<SpotifyTrack, "title" | "primaryArtist" | "artists" | "durationMs">,
  videos: RawYouTubeVideo[]
): YouTubeCandidate[] {
  return videos
    .map((v) => scoreYouTubeCandidate(track, v))
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      return (b.viewCount ?? 0) - (a.viewCount ?? 0);
    });
}
