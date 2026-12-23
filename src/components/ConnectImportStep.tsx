"use client";

import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ExternalLink,
  Link2,
  ListMusic,
  Loader2,
  LogOut,
  Music2,
  Play,
  PlaySquare,
  RefreshCw,
  Search,
  ShieldCheck,
} from "lucide-react";
import type {
  SessionStatus,
  SpotifyPlaylistDetail,
  SpotifyPlaylistSummary,
} from "@/lib/types";
import { cn, formatDuration } from "@/lib/utils";

interface ConnectImportStepProps {
  session: SessionStatus | null;
  demoMode: boolean;
  playlist: SpotifyPlaylistDetail | null;
  onPlaylistLoaded: (playlist: SpotifyPlaylistDetail) => void;
  onLoadDemo: () => Promise<void>;
  onDisconnect: (provider: "spotify" | "google") => Promise<void>;
  onContinue: () => void;
}

export function ConnectImportStep({
  session,
  demoMode,
  playlist,
  onPlaylistLoaded,
  onLoadDemo,
  onDisconnect,
  onContinue,
}: ConnectImportStepProps) {
  const [urlInput, setUrlInput] = useState("");
  const [importing, setImporting] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const [userPlaylists, setUserPlaylists] = useState<SpotifyPlaylistSummary[]>([]);
  const [loadingPlaylists, setLoadingPlaylists] = useState(false);
  const [trackFilter, setTrackFilter] = useState("");
  const [visibleCount, setVisibleCount] = useState(25);

  const fetchUserPlaylists = async () => {
    setLoadingPlaylists(true);
    try {
      const res = await fetch("/api/spotify/playlists");
      if (!res.ok) return;
      const data = await res.json();
      setUserPlaylists(data.playlists || []);
    } finally {
      setLoadingPlaylists(false);
    }
  };

  useEffect(() => {
    if (!session?.spotify.connected) return;
    let cancelled = false;
    fetch("/api/spotify/playlists")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!cancelled && data) {
          setUserPlaylists(data.playlists || []);
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [session?.spotify.connected]);

  const handleImportByUrl = async (urlOrId: string) => {
    const trimmed = urlOrId.trim();
    if (!trimmed) return;
    setImporting(true);
    setImportError(null);
    try {
      const res = await fetch("/api/spotify/playlist", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ urlOrId: trimmed }),
      });
      const data = await res.json();
      if (!res.ok) {
        setImportError(data.error || "Could not import playlist.");
        return;
      }
      if (data.playlist) {
        onPlaylistLoaded(data.playlist);
        setVisibleCount(25);
        setTrackFilter("");
      }
    } catch {
      setImportError("Network error while importing Spotify playlist.");
    } finally {
      setImporting(false);
    }
  };

  const filteredTracks = useMemo(() => {
    if (!playlist) return [];
    const q = trackFilter.trim().toLowerCase();
    if (!q) return playlist.tracks;
    return playlist.tracks.filter(
      (t) =>
        t.title.toLowerCase().includes(q) ||
        t.primaryArtist.toLowerCase().includes(q) ||
        t.album.toLowerCase().includes(q)
    );
  }, [playlist, trackFilter]);

  return (
    <div className="space-y-8">
      {/* Intro Heading */}
      <div className="max-w-2xl">
        <h1 className="text-3xl font-semibold tracking-tight text-[var(--ink)] sm:text-4xl">
          Turn any Spotify playlist into official music videos.
        </h1>
        <p className="mt-2.5 text-[15px] leading-relaxed text-[var(--ink-secondary)]">
          Import a public link or connect your accounts to bring in private playlists. Every
          match is ranked to prefer official uploads over lyrics, static audio, or covers—before
          creating a single YouTube item.
        </p>
      </div>

      {/* Account Connections Grid */}
      <div className="grid gap-4 md:grid-cols-2">
        {/* Spotify Card */}
        <div className="flex flex-col justify-between rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
          <div>
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--spotify-soft)] text-[var(--spotify)]">
                  <Music2 className="h-5 w-5" />
                </span>
                <div>
                  <h2 className="text-sm font-semibold text-[var(--ink)]">Spotify Account</h2>
                  <p className="text-xs text-[var(--ink-secondary)]">
                    Optional for public URLs; required for private playlists
                  </p>
                </div>
              </div>
              {session?.spotify.connected && (
                <span className="inline-flex items-center gap-1 rounded-full bg-[var(--spotify-soft)] px-2.5 py-1 text-[11px] font-semibold text-[var(--spotify)]">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Connected
                </span>
              )}
            </div>

            {session?.spotify.connected && session.spotify.user ? (
              <div className="mt-4 flex items-center justify-between rounded-xl bg-[var(--surface-subtle)] px-3.5 py-2.5">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-[var(--ink)]">
                    {session.spotify.user.displayName}
                  </p>
                  {session.spotify.user.email && (
                    <p className="truncate text-xs text-[var(--ink-tertiary)]">
                      {session.spotify.user.email}
                    </p>
                  )}
                </div>
                <button
                  id="spotify-disconnect-btn"
                  type="button"
                  onClick={() => onDisconnect("spotify")}
                  className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-[var(--ink-secondary)] hover:bg-[var(--surface-muted)] hover:text-[var(--ink)]"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  Disconnect
                </button>
              </div>
            ) : !session?.spotify.configured ? (
              <p className="mt-4 rounded-xl bg-[var(--amber-soft)] px-3.5 py-2.5 text-xs leading-relaxed text-[var(--amber)]">
                Add <code className="font-mono">SPOTIFY_CLIENT_ID</code> and{" "}
                <code className="font-mono">SPOTIFY_CLIENT_SECRET</code> in{" "}
                <code className="font-mono">.env.local</code> to enable live Spotify imports, or
                click <strong>Try Demo Playlist</strong> below.
              </p>
            ) : null}
          </div>

          {!session?.spotify.connected && (
            <div className="mt-4">
              <a
                id="spotify-connect-link"
                href={session?.spotify.configured ? "/api/auth/spotify/login" : undefined}
                aria-disabled={!session?.spotify.configured}
                onClick={(e) => {
                  if (!session?.spotify.configured) e.preventDefault();
                }}
                className={cn(
                  "inline-flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition-colors",
                  session?.spotify.configured
                    ? "bg-[var(--spotify)] text-white hover:bg-green-800"
                    : "cursor-not-allowed bg-[var(--surface-muted)] text-[var(--ink-tertiary)]"
                )}
              >
                <Music2 className="h-4 w-4" />
                Connect Spotify
              </a>
            </div>
          )}
        </div>

        {/* Google / YouTube Card */}
        <div className="flex flex-col justify-between rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
          <div>
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--youtube-soft)] text-[var(--youtube)]">
                  <PlaySquare className="h-5 w-5" />
                </span>
                <div>
                  <h2 className="text-sm font-semibold text-[var(--ink)]">Google / YouTube</h2>
                  <p className="text-xs text-[var(--ink-secondary)]">
                    Required for live search and creating playlists (scope: <code className="font-mono">youtube</code>)
                  </p>
                </div>
              </div>
              {session?.google.connected && (
                <span className="inline-flex items-center gap-1 rounded-full bg-[var(--spotify-soft)] px-2.5 py-1 text-[11px] font-semibold text-[var(--spotify)]">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Connected
                </span>
              )}
            </div>

            {session?.google.connected && session.google.user ? (
              <div className="mt-4 flex items-center justify-between rounded-xl bg-[var(--surface-subtle)] px-3.5 py-2.5">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-[var(--ink)]">
                    {session.google.user.displayName}
                  </p>
                  {session.google.user.email && (
                    <p className="truncate text-xs text-[var(--ink-tertiary)]">
                      {session.google.user.email}
                    </p>
                  )}
                </div>
                <button
                  id="google-disconnect-btn"
                  type="button"
                  onClick={() => onDisconnect("google")}
                  className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-[var(--ink-secondary)] hover:bg-[var(--surface-muted)] hover:text-[var(--ink)]"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  Disconnect
                </button>
              </div>
            ) : !session?.google.configured ? (
              <p className="mt-4 rounded-xl bg-[var(--amber-soft)] px-3.5 py-2.5 text-xs leading-relaxed text-[var(--amber)]">
                Add <code className="font-mono">GOOGLE_CLIENT_ID</code> and{" "}
                <code className="font-mono">GOOGLE_CLIENT_SECRET</code> in{" "}
                <code className="font-mono">.env.local</code> to enable YouTube OAuth, or explore
                immediately in Demo Mode.
              </p>
            ) : null}
          </div>

          {!session?.google.connected && (
            <div className="mt-4">
              <a
                id="google-connect-link"
                href={session?.google.configured ? "/api/auth/google/login" : undefined}
                aria-disabled={!session?.google.configured}
                onClick={(e) => {
                  if (!session?.google.configured) e.preventDefault();
                }}
                className={cn(
                  "inline-flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition-colors",
                  session?.google.configured
                    ? "bg-[var(--ink)] text-white hover:bg-stone-800"
                    : "cursor-not-allowed bg-[var(--surface-muted)] text-[var(--ink-tertiary)]"
                )}
              >
                <PlaySquare className="h-4 w-4" />
                Connect Google (YouTube)
              </a>
            </div>
          )}
        </div>
      </div>

      {/* Paste URL Import Card */}
      <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-[0_1px_2px_rgba(0,0,0,0.03)] sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-[var(--ink)]">Import Spotify Playlist</h2>
            <p className="mt-0.5 text-xs text-[var(--ink-secondary)]">
              Paste a playlist URL, URI, or ID. Playlists over 100 tracks are paginated automatically.
            </p>
          </div>
          <button
            id="load-demo-playlist-btn"
            type="button"
            onClick={onLoadDemo}
            className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-strong)] bg-[var(--canvas)] px-3.5 py-1.5 text-xs font-semibold text-[var(--ink)] transition-colors hover:border-[var(--ink)] hover:bg-[var(--ink)] hover:text-white"
          >
            <Play className="h-3 w-3 fill-current" />
            Try Demo Playlist
          </button>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleImportByUrl(urlInput);
          }}
          className="mt-4 flex flex-col gap-2.5 sm:flex-row"
        >
          <div className="relative flex-1">
            <Link2 className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[var(--ink-tertiary)]" />
            <input
              id="spotify-url-input"
              type="text"
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              placeholder="https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M"
              className="w-full rounded-xl border border-[var(--border)] bg-[var(--canvas)] py-3 pr-3.5 pl-10 text-sm text-[var(--ink)] placeholder:text-[var(--ink-tertiary)] focus:border-[var(--ink)] focus:bg-white focus:outline-none"
            />
          </div>
          <button
            id="import-playlist-submit"
            type="submit"
            disabled={importing || !urlInput.trim()}
            className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-[var(--ink)] px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-stone-800 disabled:opacity-50"
          >
            {importing ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Importing…
              </>
            ) : (
              <>Load Playlist</>
            )}
          </button>
        </form>

        {importError && (
          <div className="mt-3 flex items-start gap-2 rounded-xl border border-red-200 bg-[var(--youtube-soft)] px-3.5 py-2.5 text-xs text-[var(--youtube)]">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{importError}</span>
          </div>
        )}

        <div className="mt-3 flex items-center gap-2 text-[11px] text-[var(--ink-tertiary)]">
          <ShieldCheck className="h-3.5 w-3.5" />
          All OAuth client secrets and token exchanges remain strictly on the server.
        </div>
      </div>

      {/* Signed-in User Playlists Picker */}
      {session?.spotify.connected && (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-[var(--ink)]">
              <ListMusic className="h-4 w-4 text-[var(--ink-secondary)]" />
              Your Spotify Playlists
            </h2>
            <button
              type="button"
              onClick={fetchUserPlaylists}
              disabled={loadingPlaylists}
              className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium text-[var(--ink-secondary)] hover:bg-[var(--surface-muted)]"
            >
              <RefreshCw className={cn("h-3.5 w-3.5", loadingPlaylists && "animate-spin")} />
              Refresh
            </button>
          </div>

          {loadingPlaylists && userPlaylists.length === 0 ? (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {[0, 1, 2].map((i) => (
                <div
                  key={i}
                  className="h-20 animate-pulse rounded-2xl border border-[var(--border)] bg-[var(--surface-muted)]/60"
                />
              ))}
            </div>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {userPlaylists.map((pl) => {
                const isSelected = playlist?.id === pl.id;
                return (
                  <button
                    key={pl.id}
                    type="button"
                    onClick={() => handleImportByUrl(pl.id)}
                    className={cn(
                      "flex items-center gap-3 rounded-2xl border p-2.5 text-left transition-all",
                      isSelected
                        ? "border-[var(--ink)] bg-[var(--surface)] shadow-sm"
                        : "border-[var(--border)] bg-[var(--surface)] hover:border-[var(--border-strong)]"
                    )}
                  >
                    <div className="h-14 w-14 shrink-0 overflow-hidden rounded-xl bg-[var(--surface-muted)]">
                      {pl.coverUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={pl.coverUrl}
                          alt={pl.name}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center text-[var(--ink-tertiary)]">
                          <Music2 className="h-5 w-5" />
                        </div>
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-[var(--ink)]">{pl.name}</p>
                      <p className="truncate text-xs text-[var(--ink-secondary)]">
                        {pl.trackCount} tracks · {pl.isPublic === false ? "Private" : "Public"}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Imported Playlist Preview */}
      {playlist && (
        <section
          aria-label="Imported playlist preview"
          className="overflow-hidden rounded-3xl border border-[var(--border)] bg-[var(--surface)] shadow-sm"
        >
          {/* Playlist Header */}
          <div className="flex flex-col gap-5 border-b border-[var(--border)] bg-[var(--surface-subtle)]/70 p-6 sm:flex-row sm:items-center">
            <div className="h-28 w-28 shrink-0 overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface-muted)] shadow-sm sm:h-32 sm:w-32">
              {playlist.coverUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={playlist.coverUrl}
                  alt={playlist.name}
                  className="h-full w-full object-cover"
                />
              ) : (
                <div className="flex h-full w-full items-center justify-center text-[var(--ink-tertiary)]">
                  <Music2 className="h-10 w-10" />
                </div>
              )}
            </div>

            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2 text-[11px] font-medium text-[var(--ink-tertiary)]">
                <span className="font-mono uppercase tracking-wide">
                  {playlist.source === "demo"
                    ? "Demo Playlist"
                    : playlist.source === "user_oauth"
                      ? "Private / User OAuth"
                      : "Public URL"}
                </span>
                <span>•</span>
                <span>{playlist.ownerName}</span>
                <span>•</span>
                <span className="font-mono text-[var(--ink-secondary)]">
                  {playlist.loadedTracks} tracks
                </span>
              </div>
              <h3 className="mt-1 text-2xl font-semibold tracking-tight text-[var(--ink)]">
                {playlist.name}
              </h3>
              {playlist.description && (
                <p className="mt-1 line-clamp-2 max-w-2xl text-sm text-[var(--ink-secondary)]">
                  {playlist.description}
                </p>
              )}

              <div className="mt-4 flex flex-wrap items-center gap-3">
                <button
                  id="continue-to-match-btn"
                  type="button"
                  onClick={onContinue}
                  className="inline-flex items-center gap-2 rounded-xl bg-[var(--ink)] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-stone-800"
                >
                  {demoMode || playlist.source === "demo"
                    ? "Proceed to Match & Review"
                    : "Continue to Matching"}
                  <ArrowRight className="h-4 w-4" />
                </button>
                <a
                  href={playlist.spotifyUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2.5 text-xs font-semibold text-[var(--ink-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--ink)]"
                >
                  Open on Spotify
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              </div>
            </div>
          </div>

          {/* Warnings */}
          {playlist.warnings.length > 0 && (
            <div className="space-y-1.5 border-b border-[var(--border)] bg-[var(--amber-soft)]/70 px-6 py-3">
              {playlist.warnings.map((w, idx) => (
                <p key={idx} className="flex items-start gap-2 text-xs text-[var(--amber)]">
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span>{w}</span>
                </p>
              ))}
            </div>
          )}

          {/* Track Filter */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] px-6 py-3">
            <div className="relative w-full max-w-xs">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[var(--ink-tertiary)]" />
              <input
                type="text"
                value={trackFilter}
                onChange={(e) => {
                  setTrackFilter(e.target.value);
                  setVisibleCount(25);
                }}
                placeholder="Filter imported tracks…"
                className="w-full rounded-lg border border-[var(--border)] bg-[var(--canvas)] py-1.5 pr-3 pl-8 text-xs text-[var(--ink)] placeholder:text-[var(--ink-tertiary)] focus:border-[var(--ink)] focus:bg-white focus:outline-none"
              />
            </div>
            <span className="font-mono text-[11px] text-[var(--ink-tertiary)]">
              Showing {Math.min(visibleCount, filteredTracks.length)} of {filteredTracks.length}
            </span>
          </div>

          {/* Track Table */}
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-[var(--border)] text-[11px] font-semibold tracking-wide text-[var(--ink-tertiary)] uppercase">
                  <th className="w-12 py-2.5 pr-2 pl-6">#</th>
                  <th className="px-3 py-2.5">Track</th>
                  <th className="hidden px-3 py-2.5 md:table-cell">Album</th>
                  <th className="w-20 px-3 py-2.5 text-right">Time</th>
                  <th className="w-14 py-2.5 pr-6 pl-2 text-right">Link</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]/60">
                {filteredTracks.slice(0, visibleCount).map((track) => (
                  <tr
                    key={track.rowId}
                    className={cn(
                      "transition-colors hover:bg-[var(--surface-subtle)]",
                      track.isUnavailable && "opacity-55"
                    )}
                  >
                    <td className="py-2.5 pr-2 pl-6 font-mono text-xs text-[var(--ink-tertiary)]">
                      {track.index + 1}
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="flex items-center gap-3">
                        <div className="h-9 w-9 shrink-0 overflow-hidden rounded-lg bg-[var(--surface-muted)]">
                          {track.albumArtUrl ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={track.albumArtUrl}
                              alt={track.album}
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            <div className="flex h-full w-full items-center justify-center text-[var(--ink-tertiary)]">
                              <Music2 className="h-4 w-4" />
                            </div>
                          )}
                        </div>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="truncate font-medium text-[var(--ink)]">
                              {track.title}
                            </span>
                            {track.isDuplicate && (
                              <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-[var(--amber)]">
                                Duplicate
                              </span>
                            )}
                            {track.isUnavailable && (
                              <span className="rounded bg-stone-200 px-1.5 py-0.5 text-[10px] font-semibold text-stone-600">
                                Unavailable
                              </span>
                            )}
                          </div>
                          <p className="truncate text-xs text-[var(--ink-secondary)]">
                            {track.artists.join(", ") || track.primaryArtist}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="hidden max-w-[220px] truncate px-3 py-2.5 text-xs text-[var(--ink-secondary)] md:table-cell">
                      {track.album}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono text-xs text-[var(--ink-secondary)]">
                      {formatDuration(track.durationMs)}
                    </td>
                    <td className="py-2.5 pr-6 pl-2 text-right">
                      {track.spotifyUrl ? (
                        <a
                          href={track.spotifyUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-[var(--ink-tertiary)] transition-colors hover:bg-[var(--surface-muted)] hover:text-[var(--spotify)]"
                          title="Open on Spotify"
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                        </a>
                      ) : (
                        <span className="text-xs text-[var(--ink-tertiary)]">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {filteredTracks.length > visibleCount && (
            <div className="border-t border-[var(--border)] p-3 text-center">
              <button
                type="button"
                onClick={() => setVisibleCount((c) => c + 50)}
                className="rounded-xl px-4 py-2 text-xs font-semibold text-[var(--ink-secondary)] transition-colors hover:bg-[var(--surface-muted)] hover:text-[var(--ink)]"
              >
                Show {Math.min(50, filteredTracks.length - visibleCount)} more tracks
              </button>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
