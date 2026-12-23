# Soundreel — Spotify to YouTube Official Music Videos

Full-stack Next.js (App Router, TypeScript, Tailwind CSS) web app that converts Spotify playlists into YouTube playlists of **official music videos**, with smart ranking, quota-aware caching, side-by-side review, and sequential export.

> **Try it without API keys:** Toggle **Demo** in the top bar (or click **Try Demo Playlist**) to explore the complete review, swap, custom URL, manual search, and sequential export flow with zero quota consumed.

---

## Features

- **Server-side OAuth 2.0 & Security:** Spotify and Google client secrets, authorization code exchanges, and refresh tokens stay strictly on the server in `data/store.json` (gitignored). The browser only receives an HMAC-signed `HttpOnly`, `SameSite=Lax` opaque session cookie.
- **Public & Private Spotify Imports:** Paste any public Spotify playlist URL (uses Client Credentials flow when not logged into Spotify) or connect your Spotify account to browse private/collaborative playlists. Automatically paginates playlists with >100 tracks and flags duplicates/unavailable items.
- **Official Music Video Ranking Engine:** Strips noisy suffixes (`- Remastered`, `(feat. ...)`, `- Radio Edit`) while preserving intentional variants (`Live`, `Remix`), boosts VEVO/artist channels and `"Official Music Video"` titles, penalizes lyrics, static audio/Topic Art Tracks, covers, reactions, and live uploads (unless the Spotify track itself is live), and allows a generous intro/outro duration buffer.
- **Interactive Review Table:** Swap with 2–3 ranked fallback alternatives, inspect the exact score breakdown per track, search YouTube manually (`100u`), paste a custom YouTube URL or 11-char video ID (`1u`), skip/uncheck tracks, filter by *Needs review / Skipped / Duplicates*, or bulk-skip low-confidence matches.
- **Quota & Reliability Controls:**
  - Server-side `spotifyTrackId → YouTube match` cache (`data/store.json`) + browser `localStorage` persistence so re-runs and refreshes never waste quota.
  - Local daily YouTube quota meter resetting automatically at midnight Pacific Time.
  - Configurable concurrency (1×–3×), pause/resume, low-quota warning, and clean HTTP 403 `quotaExceeded` pause & recovery.
  - Spotify `429 Retry-After` backoff and automatic token refresh for both Spotify and Google.
- **Sequential Playlist Export:** Customize title, description, and privacy (`private`, `unlisted`, `public`). Inserts videos sequentially in exact Spotify order with a live progress bar, retry option for failed items, and final summary link.

---

## Quick Start

```bash
npm install
cp .env.example .env.local
# Generate SESSION_SECRET:
openssl rand -hex 32
npm run dev
```

Open **http://127.0.0.1:3000** (use `127.0.0.1` instead of `localhost` so Spotify OAuth cookies and redirect URIs match).

---

## Setup Credentials

### 1. Spotify Developer App
1. Go to the [Spotify Developer Dashboard](https://developer.spotify.com/dashboard) and click **Create app**.
2. Set **Redirect URI** to:
   ```text
   http://127.0.0.1:3000/api/auth/spotify/callback
   ```
   *(Spotify requires `127.0.0.1` rather than `localhost` for local HTTP redirect URIs.)*
3. Under **Which API/SDKs are you planning to use?**, select **Web API**.
4. Copy the **Client ID** and **Client Secret** into `.env.local`:
   - `SPOTIFY_CLIENT_ID`
   - `SPOTIFY_CLIENT_SECRET`
5. Scopes requested: `playlist-read-private`, `playlist-read-collaborative`, `user-read-email`.

> Note: While your Spotify app is in Development Mode, add your Spotify account email under **User Management** in the dashboard.

### 2. Google Cloud / YouTube Data API v3
1. Open [Google Cloud Console](https://console.cloud.google.com/) and create or select a project.
2. Go to **APIs & Services → Library**, search for **YouTube Data API v3**, and click **Enable**.
3. Go to **APIs & Services → OAuth consent screen**:
   - Choose **External** (for personal Gmail accounts).
   - Add the scope: `https://www.googleapis.com/auth/youtube`.
   - Under **Test users**, add the Google account you will sign in with.
4. Go to **APIs & Services → Credentials → Create Credentials → OAuth client ID**:
   - Application type: **Web application**.
   - Authorized redirect URI:
     ```text
     http://127.0.0.1:3000/api/auth/google/callback
     ```
5. Copy the **Client ID** and **Client Secret** into `.env.local`:
   - `GOOGLE_CLIENT_ID`
   - `GOOGLE_CLIENT_SECRET`

---

## YouTube API Quota Costs

Default free quota is **10,000 units/day** (resets midnight Pacific Time):

| Operation | Quota Cost |
| --- | ---: |
| `search.list` (per uncached track or manual search) | **100 units** |
| `videos.list` (enrich durations/views or resolve custom URL) | **1 unit** |
| `playlists.insert` (create playlist) | **50 units** |
| `playlistItems.insert` (per video added) | **50 units** |

Matching and exporting a brand-new 50-track playlist uses roughly `50 × 101 + 50 + 50 × 50 = 7,600` units. Cached matches and duplicate tracks cost **0 units**.

---

## Project Structure

```text
src/
├── app/
│   ├── layout.tsx, globals.css, page.tsx
│   └── api/
│       ├── auth/{session,spotify/{login,callback},google/{login,callback}}/route.ts
│       ├── spotify/{playlists,playlist}/route.ts
│       ├── youtube/{match,search,video,quota,playlist,playlist/items}/route.ts
│       └── demo/playlist/route.ts
├── components/
│   ├── SoundreelApp.tsx       # Main client orchestrator + localStorage persistence
│   ├── Header.tsx             # Auth indicators, quota popover, cache clear, Demo toggle
│   ├── StepIndicator.tsx      # 4-step workflow navigation
│   ├── ConnectImportStep.tsx  # OAuth cards, public URL import, user playlists, track preview
│   ├── MatchStep.tsx          # Quota estimator, batching/concurrency, pause/resume
│   ├── ReviewStep.tsx         # Comparison rows, fallbacks, signal breakdown, filters
│   ├── ManualSearchModal.tsx  # Manual search (100u) & custom YouTube URL/ID lookup (1u)
│   └── ExportStep.tsx         # Playlist config, sequential insert, retry, summary
└── lib/
    ├── config.ts, types.ts, utils.ts
    ├── store.ts               # Server-side atomic JSON store (sessions, cache, quota)
    ├── session.ts             # Signed HttpOnly session & OAuth state cookies
    ├── spotify.ts             # Spotify API client (OAuth, client creds, 429 retry, pagination)
    ├── youtube.ts             # YouTube API v3 client (refresh, quota tracking, 403 detection)
    ├── matcher.ts             # Suffix cleaner & music video ranking engine
    └── demo-data.ts           # Quota-free sample playlist & ranked alternatives
```

---

## Scripts

- `npm run dev` — start development server
- `npm run build` — build production bundle
- `npm run start` — run production build
- `npm run lint` — run ESLint
