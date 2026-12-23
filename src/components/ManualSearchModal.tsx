"use client";

import { useState } from "react";
import {
  Check,
  ExternalLink,
  Link2,
  Loader2,
  Search,
  Sparkles,
  X,
} from "lucide-react";
import type { QuotaStatus, SpotifyTrack, YouTubeCandidate } from "@/lib/types";
import { cn, formatCompactNumber, formatDuration, formatDurationDelta } from "@/lib/utils";

interface ManualSearchModalProps {
  open: boolean;
  track: SpotifyTrack | null;
  initialQuery: string;
  demoMode: boolean;
  onClose: () => void;
  onSelectCandidate: (rowId: string, candidate: YouTubeCandidate) => void;
  onQuotaUpdate: (quota: QuotaStatus) => void;
}

export function ManualSearchModal({
  open,
  track,
  initialQuery,
  demoMode,
  onClose,
  onSelectCandidate,
  onQuotaUpdate,
}: ManualSearchModalProps) {
  const [tab, setTab] = useState<"search" | "url">("search");
  const [query, setQuery] = useState(initialQuery);
  const [customUrl, setCustomUrl] = useState("");
  const [results, setResults] = useState<YouTubeCandidate[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open || !track) return null;

  const handleSearch = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!query.trim()) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/youtube/search", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          query: query.trim(),
          trackTitle: track.title,
          primaryArtist: track.primaryArtist,
          durationMs: track.durationMs,
          demo: demoMode,
        }),
      });
      const data = await res.json();
      if (data.quota) onQuotaUpdate(data.quota);
      if (!res.ok) {
        setError(data.error || "Search failed.");
        return;
      }
      setResults(data.results || []);
      if ((data.results || []).length === 0) {
        setError("No YouTube videos found for that query. Try simplifying the keywords.");
      }
    } catch {
      setError("Network error while searching YouTube.");
    } finally {
      setLoading(false);
    }
  };

  const handleResolveUrl = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customUrl.trim()) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/youtube/video", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          urlOrId: customUrl.trim(),
          trackTitle: track.title,
          primaryArtist: track.primaryArtist,
          durationMs: track.durationMs,
          demo: demoMode,
        }),
      });
      const data = await res.json();
      if (data.quota) onQuotaUpdate(data.quota);
      if (!res.ok) {
        setError(data.error || "Could not load video.");
        return;
      }
      if (data.candidate) {
        onSelectCandidate(track.rowId, data.candidate);
        onClose();
      }
    } catch {
      setError("Network error while looking up that YouTube video.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="manual-search-title"
    >
      <div className="flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-3xl border border-[var(--border)] bg-[var(--surface)] shadow-2xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-[var(--border)] px-6 py-4">
          <div className="min-w-0">
            <h2
              id="manual-search-title"
              className="text-base font-semibold tracking-tight text-[var(--ink)]"
            >
              Replace Match
            </h2>
            <p className="mt-0.5 truncate text-xs text-[var(--ink-secondary)]">
              For <strong className="text-[var(--ink)]">{track.title}</strong> ·{" "}
              {track.primaryArtist} ·{" "}
              <span className="font-mono">{formatDuration(track.durationMs)}</span>
            </p>
          </div>
          <button
            id="manual-search-close"
            type="button"
            onClick={onClose}
            className="rounded-full p-1.5 text-[var(--ink-tertiary)] transition-colors hover:bg-[var(--surface-muted)] hover:text-[var(--ink)]"
            aria-label="Close modal"
          >
            <X className="h-4.5 w-4.5" />
          </button>
        </div>

        {/* Mode Tabs */}
        <div className="flex gap-2 border-b border-[var(--border)] bg-[var(--surface-subtle)] px-6 py-2.5">
          <button
            id="modal-tab-search"
            type="button"
            onClick={() => {
              setTab("search");
              setError(null);
            }}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium transition-colors",
              tab === "search"
                ? "bg-[var(--ink)] text-white"
                : "text-[var(--ink-secondary)] hover:bg-[var(--surface-muted)]"
            )}
          >
            <Search className="h-3.5 w-3.5" />
            Search YouTube
            <span className="font-mono text-[10px] opacity-70">100u</span>
          </button>
          <button
            id="modal-tab-url"
            type="button"
            onClick={() => {
              setTab("url");
              setError(null);
            }}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium transition-colors",
              tab === "url"
                ? "bg-[var(--ink)] text-white"
                : "text-[var(--ink-secondary)] hover:bg-[var(--surface-muted)]"
            )}
          >
            <Link2 className="h-3.5 w-3.5" />
            Paste URL / Video ID
            <span className="font-mono text-[10px] opacity-70">1u</span>
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-6 py-5">
          {tab === "search" ? (
            <>
              <form onSubmit={handleSearch} className="flex gap-2">
                <div className="relative flex-1">
                  <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[var(--ink-tertiary)]" />
                  <input
                    id="manual-youtube-query-input"
                    type="text"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Artist song official music video..."
                    className="w-full rounded-xl border border-[var(--border)] bg-[var(--canvas)] py-2.5 pr-3 pl-10 text-sm text-[var(--ink)] placeholder:text-[var(--ink-tertiary)] focus:border-[var(--ink)] focus:bg-white focus:outline-none"
                  />
                </div>
                <button
                  id="manual-youtube-search-submit"
                  type="submit"
                  disabled={loading || !query.trim()}
                  className="inline-flex shrink-0 items-center gap-2 rounded-xl bg-[var(--ink)] px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-stone-800 disabled:opacity-50"
                >
                  {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : "Search"}
                </button>
              </form>

              {demoMode && (
                <p className="mt-2 inline-flex items-center gap-1.5 text-[11px] text-[var(--ink-tertiary)]">
                  <Sparkles className="h-3 w-3" />
                  Demo Mode returns simulated ranked candidates with zero quota cost.
                </p>
              )}

              {error && (
                <div className="mt-4 rounded-xl border border-red-200 bg-[var(--youtube-soft)] px-3.5 py-2.5 text-xs text-[var(--youtube)]">
                  {error}
                </div>
              )}

              {results.length > 0 && (
                <ul className="mt-4 space-y-2.5">
                  {results.map((cand) => (
                    <li
                      key={cand.videoId}
                      className="flex items-center gap-3.5 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-2.5 transition-colors hover:border-[var(--border-strong)]"
                    >
                      <div className="relative h-16 w-28 shrink-0 overflow-hidden rounded-xl bg-[var(--surface-muted)]">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={cand.thumbnailUrl}
                          alt={cand.title}
                          className="h-full w-full object-cover"
                        />
                        <span className="absolute right-1 bottom-1 rounded bg-black/75 px-1 py-0.5 font-mono text-[10px] font-medium text-white">
                          {formatDuration(cand.durationMs)}
                        </span>
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <a
                            href={cand.youtubeUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="line-clamp-1 text-sm font-semibold text-[var(--ink)] hover:underline"
                          >
                            {cand.title}
                          </a>
                          <ExternalLink className="h-3 w-3 shrink-0 text-[var(--ink-tertiary)]" />
                        </div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[var(--ink-secondary)]">
                          <span className="truncate">{cand.channelTitle}</span>
                          {cand.isVevo && (
                            <span className="rounded bg-stone-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[var(--ink)]">
                              VEVO
                            </span>
                          )}
                          <span className="font-mono text-[11px] text-[var(--ink-tertiary)]">
                            Δ {formatDurationDelta(cand.durationDiffSec)}
                          </span>
                          {cand.viewCount !== null && (
                            <span className="font-mono text-[11px] text-[var(--ink-tertiary)]">
                              {formatCompactNumber(cand.viewCount)} views
                            </span>
                          )}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          onSelectCandidate(track.rowId, cand);
                          onClose();
                        }}
                        className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-[var(--border)] bg-[var(--canvas)] px-3 py-2 text-xs font-semibold text-[var(--ink)] transition-colors hover:border-[var(--ink)] hover:bg-[var(--ink)] hover:text-white"
                      >
                        <Check className="h-3.5 w-3.5" />
                        Use
                      </button>
                    </li>
                  ))}
                </ul>
              )}

              {!loading && results.length === 0 && !error && (
                <div className="mt-8 rounded-2xl border border-dashed border-[var(--border-strong)] py-10 text-center">
                  <Search className="mx-auto h-5 w-5 text-[var(--ink-tertiary)]" />
                  <p className="mt-2 text-xs text-[var(--ink-secondary)]">
                    Run a search above to compare alternative music videos.
                  </p>
                </div>
              )}
            </>
          ) : (
            <form onSubmit={handleResolveUrl} className="space-y-4">
              <div>
                <label
                  htmlFor="custom-youtube-url-input"
                  className="block text-xs font-semibold text-[var(--ink)]"
                >
                  YouTube Watch URL or 11-Character Video ID
                </label>
                <p className="mt-1 text-xs text-[var(--ink-secondary)]">
                  Uses <code className="font-mono">videos.list</code> (only 1 quota unit vs 100 for search).
                </p>
                <input
                  id="custom-youtube-url-input"
                  type="text"
                  value={customUrl}
                  onChange={(e) => setCustomUrl(e.target.value)}
                  placeholder="https://www.youtube.com/watch?v=4NRXx6U8ABQ or 4NRXx6U8ABQ"
                  className="mt-2.5 w-full rounded-xl border border-[var(--border)] bg-[var(--canvas)] px-3.5 py-2.5 font-mono text-sm text-[var(--ink)] placeholder:text-[var(--ink-tertiary)] focus:border-[var(--ink)] focus:bg-white focus:outline-none"
                />
              </div>

              {error && (
                <div className="rounded-xl border border-red-200 bg-[var(--youtube-soft)] px-3.5 py-2.5 text-xs text-[var(--youtube)]">
                  {error}
                </div>
              )}

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-xl border border-[var(--border)] px-4 py-2 text-xs font-medium text-[var(--ink-secondary)] hover:bg-[var(--surface-muted)]"
                >
                  Cancel
                </button>
                <button
                  id="custom-youtube-url-submit"
                  type="submit"
                  disabled={loading || !customUrl.trim()}
                  className="inline-flex items-center gap-2 rounded-xl bg-[var(--ink)] px-4 py-2 text-xs font-semibold text-white hover:bg-stone-800 disabled:opacity-50"
                >
                  {loading && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  Resolve &amp; Select
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
