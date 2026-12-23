"use client";

import { useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  Check,
  ChevronDown,
  ChevronUp,
  Database,
  ExternalLink,
  Music2,
  Search,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { buildYouTubeSearchQuery } from "@/lib/matcher";
import type {
  QuotaStatus,
  SpotifyPlaylistDetail,
  SpotifyTrack,
  TrackMatchState,
  YouTubeCandidate,
} from "@/lib/types";
import { cn, formatCompactNumber, formatDuration, formatDurationDelta } from "@/lib/utils";
import { ManualSearchModal } from "./ManualSearchModal";

type FilterMode = "all" | "needs_review" | "skipped" | "duplicates";

interface ReviewStepProps {
  playlist: SpotifyPlaylistDetail;
  matches: Record<string, TrackMatchState>;
  demoMode: boolean;
  onToggleSkip: (rowId: string, skipped: boolean) => void;
  onSwapCandidate: (rowId: string, candidate: YouTubeCandidate) => void;
  onBulkSkipLowConfidence: () => void;
  onBulkSelectAll: () => void;
  onQuotaUpdate: (quota: QuotaStatus) => void;
  onContinueToExport: () => void;
  onBack: () => void;
}

export function ReviewStep({
  playlist,
  matches,
  demoMode,
  onToggleSkip,
  onSwapCandidate,
  onBulkSkipLowConfidence,
  onBulkSelectAll,
  onQuotaUpdate,
  onContinueToExport,
  onBack,
}: ReviewStepProps) {
  const [filter, setFilter] = useState<FilterMode>("all");
  const [expandedRowId, setExpandedRowId] = useState<string | null>(null);
  const [modalTrack, setModalTrack] = useState<SpotifyTrack | null>(null);
  const [signalOpenId, setSignalOpenId] = useState<string | null>(null);

  const summary = useMemo(() => {
    let included = 0;
    let skipped = 0;
    let needsReview = 0;
    let duplicates = 0;

    for (const track of playlist.tracks) {
      const m = matches[track.rowId];
      if (track.isDuplicate) duplicates += 1;
      if (!m || m.skipped || !m.selectedCandidate) {
        skipped += 1;
      } else {
        included += 1;
        if (m.selectedCandidate.confidence !== "high") {
          needsReview += 1;
        }
      }
      if (m && (m.status === "error" || m.status === "no_results" || m.status === "quota_exceeded")) {
        needsReview += 1;
      }
    }
    return { included, skipped, needsReview, duplicates };
  }, [playlist.tracks, matches]);

  const filteredTracks = useMemo(() => {
    return playlist.tracks.filter((track) => {
      const m = matches[track.rowId];
      if (filter === "skipped") return !m || m.skipped || !m.selectedCandidate;
      if (filter === "duplicates") return track.isDuplicate;
      if (filter === "needs_review") {
        if (!m) return !track.isUnavailable;
        if (m.status === "error" || m.status === "no_results" || m.status === "quota_exceeded") {
          return true;
        }
        return Boolean(m.selectedCandidate && m.selectedCandidate.confidence !== "high");
      }
      return true;
    });
  }, [playlist.tracks, matches, filter]);

  return (
    <div className="space-y-6">
      {/* Header Row */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight text-[var(--ink)]">
            Review &amp; Fine-Tune Matches
          </h2>
          <p className="mt-1 text-sm text-[var(--ink-secondary)]">
            Inspect confidence signals, swap fallback music videos, paste a custom YouTube URL, or
            uncheck tracks before export.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onBack}
            className="rounded-xl px-3 py-2 text-xs font-medium text-[var(--ink-secondary)] hover:bg-[var(--surface-muted)]"
          >
            ← Back
          </button>
          <button
            id="continue-to-export-btn"
            type="button"
            disabled={summary.included === 0}
            onClick={onContinueToExport}
            className="inline-flex items-center gap-2 rounded-xl bg-[var(--ink)] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-stone-800 disabled:opacity-45"
          >
            Create Playlist ({summary.included})
            <ArrowRight className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Filter & Bulk Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--border)] bg-[var(--surface)] px-4 py-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: "all", label: "All", count: playlist.tracks.length },
              { id: "needs_review", label: "Needs review", count: summary.needsReview },
              { id: "skipped", label: "Skipped", count: summary.skipped },
              { id: "duplicates", label: "Duplicates", count: summary.duplicates },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              id={`review-filter-${tab.id}`}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium transition-colors",
                filter === tab.id
                  ? "bg-[var(--ink)] text-white"
                  : "text-[var(--ink-secondary)] hover:bg-[var(--surface-muted)]"
              )}
            >
              <span>{tab.label}</span>
              <span
                className={cn(
                  "font-mono text-[10px]",
                  filter === tab.id ? "text-stone-300" : "text-[var(--ink-tertiary)]"
                )}
              >
                {tab.count}
              </span>
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <button
            type="button"
            onClick={onBulkSelectAll}
            className="rounded-lg px-2.5 py-1.5 font-medium text-[var(--ink-secondary)] hover:bg-[var(--surface-muted)] hover:text-[var(--ink)]"
          >
            Include all matched
          </button>
          <span className="h-3 w-px bg-[var(--border)]" />
          <button
            type="button"
            onClick={onBulkSkipLowConfidence}
            className="rounded-lg px-2.5 py-1.5 font-medium text-[var(--amber)] hover:bg-[var(--amber-soft)]"
          >
            Skip low confidence
          </button>
        </div>
      </div>

      {/* Review List */}
      <div className="space-y-3">
        {filteredTracks.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[var(--border-strong)] bg-[var(--surface)] py-14 text-center">
            <p className="text-sm font-medium text-[var(--ink)]">No tracks match this filter.</p>
            <button
              type="button"
              onClick={() => setFilter("all")}
              className="mt-2 text-xs font-semibold text-[var(--ink-secondary)] underline hover:text-[var(--ink)]"
            >
              Show all tracks
            </button>
          </div>
        ) : (
          filteredTracks.map((track) => {
            const match = matches[track.rowId];
            const candidate = match?.selectedCandidate ?? null;
            const isExpanded = expandedRowId === track.rowId;
            const isSignalOpen = signalOpenId === track.rowId;
            const hasAlts = (match?.alternatives?.length ?? 0) > 0;
            const isSkipped = Boolean(!match || match.skipped || !candidate);

            return (
              <article
                key={track.rowId}
                className={cn(
                  "overflow-hidden rounded-2xl border bg-[var(--surface)] transition-all",
                  isSkipped
                    ? "border-[var(--border)]/70 opacity-72"
                    : "border-[var(--border)] shadow-[0_1px_2px_rgba(0,0,0,0.025)]"
                )}
              >
                <div className="grid gap-4 p-4 lg:grid-cols-[auto_minmax(0,1fr)_minmax(0,1.4fr)_auto] lg:items-center">
                  {/* Include Checkbox + Index */}
                  <div className="flex items-center gap-3">
                    <input
                      id={`skip-checkbox-${track.index}`}
                      type="checkbox"
                      aria-label={`Include ${track.title}`}
                      disabled={track.isUnavailable || !candidate}
                      checked={!isSkipped && Boolean(candidate)}
                      onChange={(e) => onToggleSkip(track.rowId, !e.target.checked)}
                      className="h-4.5 w-4.5 cursor-pointer rounded border-stone-300 accent-[var(--ink)] disabled:cursor-not-allowed disabled:opacity-40"
                    />
                    <span className="w-6 font-mono text-xs text-[var(--ink-tertiary)]">
                      {track.index + 1}
                    </span>
                  </div>

                  {/* Spotify Track Column */}
                  <div className="flex min-w-0 items-center gap-3">
                    <div className="h-12 w-12 shrink-0 overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface-muted)]">
                      {track.albumArtUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={track.albumArtUrl}
                          alt={track.album}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center text-[var(--ink-tertiary)]">
                          <Music2 className="h-4.5 w-4.5" />
                        </div>
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="truncate text-sm font-semibold text-[var(--ink)]">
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
                        {track.primaryArtist}
                        <span className="mx-1.5 text-[var(--border-strong)]">•</span>
                        <span className="font-mono">{formatDuration(track.durationMs)}</span>
                      </p>
                      {track.spotifyUrl && (
                        <a
                          href={track.spotifyUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="mt-0.5 inline-flex items-center gap-1 text-[11px] font-medium text-[var(--spotify)] hover:underline"
                        >
                          Spotify
                          <ExternalLink className="h-2.5 w-2.5" />
                        </a>
                      )}
                    </div>
                  </div>

                  {/* Matched YouTube Video Column */}
                  <div className="min-w-0 border-t border-[var(--border)]/60 pt-3 lg:border-t-0 lg:border-l lg:pt-0 lg:pl-4">
                    {candidate ? (
                      <div className="flex items-start gap-3">
                        <a
                          href={candidate.youtubeUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="group relative h-16 w-28 shrink-0 overflow-hidden rounded-xl bg-[var(--surface-muted)]"
                        >
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={candidate.thumbnailUrl}
                            alt={candidate.title}
                            className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-105"
                          />
                          <span className="absolute right-1 bottom-1 rounded bg-black/75 px-1 py-0.5 font-mono text-[10px] font-medium text-white">
                            {formatDuration(candidate.durationMs)}
                          </span>
                        </a>
                        <div className="min-w-0 flex-1">
                          <a
                            href={candidate.youtubeUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="line-clamp-1 text-sm font-semibold text-[var(--ink)] hover:text-[var(--youtube)] hover:underline"
                          >
                            {candidate.title}
                          </a>
                          <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[var(--ink-secondary)]">
                            <span className="truncate font-medium">{candidate.channelTitle}</span>
                            {candidate.isVevo && (
                              <span className="inline-flex items-center gap-0.5 rounded bg-stone-900 px-1.5 py-0.5 font-mono text-[9px] font-semibold tracking-wide text-white">
                                VEVO
                              </span>
                            )}
                            {!candidate.isVevo && candidate.isOfficialChannel && (
                              <span className="inline-flex items-center gap-0.5 rounded bg-stone-100 px-1.5 py-0.5 text-[10px] font-semibold text-[var(--ink)]">
                                <ShieldCheck className="h-2.5 w-2.5" />
                                Official
                              </span>
                            )}
                            {match?.fromCache && (
                              <span
                                className="inline-flex items-center gap-0.5 rounded bg-[var(--surface-muted)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--ink-secondary)]"
                                title="Served from match cache (0 quota)"
                              >
                                <Database className="h-2.5 w-2.5" />
                                Cached
                              </span>
                            )}
                          </div>

                          <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[11px]">
                            <button
                              type="button"
                              onClick={() =>
                                setSignalOpenId(isSignalOpen ? null : track.rowId)
                              }
                              className={cn(
                                "inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-mono font-semibold transition-colors",
                                candidate.confidence === "high"
                                  ? "bg-[var(--spotify-soft)] text-[var(--spotify)] hover:bg-green-100"
                                  : candidate.confidence === "medium"
                                    ? "bg-[var(--amber-soft)] text-[var(--amber)] hover:bg-amber-100"
                                    : "bg-[var(--youtube-soft)] text-[var(--youtube)] hover:bg-red-100"
                              )}
                            >
                              {candidate.score}% {candidate.confidence}
                            </button>
                            <span className="font-mono text-[var(--ink-tertiary)]">
                              Δ {formatDurationDelta(candidate.durationDiffSec)}
                            </span>
                            {candidate.viewCount !== null && (
                              <span className="hidden font-mono text-[var(--ink-tertiary)] sm:inline">
                                {formatCompactNumber(candidate.viewCount)} views
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    ) : (
                      <div className="flex items-center gap-2 text-xs text-[var(--ink-secondary)]">
                        <AlertTriangle className="h-4 w-4 shrink-0 text-[var(--amber)]" />
                        <span>
                          {match?.error ||
                            (track.isUnavailable
                              ? "Track removed or unavailable on Spotify."
                              : "No match selected yet.")}
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Row Actions */}
                  <div className="flex flex-wrap items-center gap-1.5 lg:flex-col lg:items-end">
                    {!track.isUnavailable && (
                      <button
                        id={`manual-search-btn-${track.index}`}
                        type="button"
                        onClick={() => setModalTrack(track)}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--canvas)] px-3 py-1.5 text-xs font-semibold text-[var(--ink)] transition-colors hover:border-[var(--ink)] hover:bg-white"
                      >
                        <Search className="h-3 w-3" />
                        Search / URL
                      </button>
                    )}
                    {hasAlts && (
                      <button
                        id={`alternatives-btn-${track.index}`}
                        type="button"
                        onClick={() => setExpandedRowId(isExpanded ? null : track.rowId)}
                        className="inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-xs font-medium text-[var(--ink-secondary)] transition-colors hover:bg-[var(--surface-muted)] hover:text-[var(--ink)]"
                      >
                        {match.alternatives.length} fallback{match.alternatives.length === 1 ? "" : "s"}
                        {isExpanded ? (
                          <ChevronUp className="h-3.5 w-3.5" />
                        ) : (
                          <ChevronDown className="h-3.5 w-3.5" />
                        )}
                      </button>
                    )}
                  </div>
                </div>

                {/* Ranking Signal Breakdown Drawer */}
                {isSignalOpen && candidate && (
                  <div className="border-t border-[var(--border)] bg-[var(--surface-subtle)] px-5 py-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--ink-secondary)]">
                        <Sparkles className="h-3 w-3" />
                        Score breakdown:
                      </span>
                      {candidate.signals.map((sig, i) => (
                        <span
                          key={i}
                          className={cn(
                            "rounded-full px-2 py-0.5 text-[11px] font-medium",
                            sig.kind === "positive"
                              ? "bg-[var(--spotify-soft)] text-[var(--spotify)]"
                              : sig.kind === "negative"
                                ? "bg-[var(--youtube-soft)] text-[var(--youtube)]"
                                : "bg-stone-200/70 text-[var(--ink-secondary)]"
                          )}
                        >
                          {sig.label}{" "}
                          {sig.points !== 0 && (
                            <span className="font-mono">
                              ({sig.points > 0 ? `+${sig.points}` : sig.points})
                            </span>
                          )}
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                {/* Fallback Alternatives Strip */}
                {isExpanded && hasAlts && (
                  <div className="border-t border-[var(--border)] bg-[var(--surface-subtle)]/70 px-5 py-4">
                    <p className="mb-2.5 text-[11px] font-semibold tracking-wide text-[var(--ink-tertiary)] uppercase">
                      Fallback Alternatives (click to swap)
                    </p>
                    <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                      {match.alternatives.map((alt) => (
                        <button
                          key={alt.videoId}
                          type="button"
                          onClick={() => {
                            onSwapCandidate(track.rowId, alt);
                            setExpandedRowId(null);
                          }}
                          className="group flex items-start gap-2.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-2 text-left transition-all hover:border-[var(--ink)] hover:shadow-sm"
                        >
                          <div className="relative h-12 w-20 shrink-0 overflow-hidden rounded-lg bg-[var(--surface-muted)]">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={alt.thumbnailUrl}
                              alt={alt.title}
                              className="h-full w-full object-cover"
                            />
                            <span className="absolute right-0.5 bottom-0.5 rounded bg-black/75 px-1 font-mono text-[9px] text-white">
                              {formatDuration(alt.durationMs)}
                            </span>
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="line-clamp-2 text-xs font-semibold text-[var(--ink)]">
                              {alt.title}
                            </p>
                            <p className="mt-0.5 truncate text-[11px] text-[var(--ink-secondary)]">
                              {alt.channelTitle}
                            </p>
                            <div className="mt-1 flex items-center justify-between text-[10px]">
                              <span className="font-mono font-semibold text-[var(--ink-tertiary)]">
                                {alt.score}% · Δ {formatDurationDelta(alt.durationDiffSec)}
                              </span>
                              <span className="inline-flex items-center gap-0.5 font-semibold text-[var(--ink)] opacity-0 transition-opacity group-hover:opacity-100">
                                <Check className="h-3 w-3" /> Swap
                              </span>
                            </div>
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </article>
            );
          })
        )}
      </div>

      {/* Bottom Sticky CTA */}
      <div className="sticky bottom-4 z-20 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--border-strong)] bg-[var(--surface)]/95 px-5 py-3.5 shadow-lg backdrop-blur-md">
        <div className="text-xs text-[var(--ink-secondary)]">
          <strong className="font-mono text-sm text-[var(--ink)]">{summary.included}</strong> videos
          selected ·{" "}
          <strong className="font-mono text-[var(--ink)]">{summary.skipped}</strong> skipped
          {summary.needsReview > 0 && (
            <>
              {" "}
              ·{" "}
              <span className="font-medium text-[var(--amber)]">
                {summary.needsReview} flagged for review
              </span>
            </>
          )}
        </div>
        <button
          type="button"
          disabled={summary.included === 0}
          onClick={onContinueToExport}
          className="inline-flex items-center gap-2 rounded-xl bg-[var(--ink)] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-stone-800 disabled:opacity-45"
        >
          Proceed to Export
          <ArrowRight className="h-4 w-4" />
        </button>
      </div>

      {/* Manual Search / Custom URL Modal */}
      <ManualSearchModal
        key={modalTrack?.rowId || "closed"}
        open={Boolean(modalTrack)}
        track={modalTrack}
        initialQuery={
          modalTrack
            ? matches[modalTrack.rowId]?.searchQuery || buildYouTubeSearchQuery(modalTrack)
            : ""
        }
        demoMode={demoMode}
        onClose={() => setModalTrack(null)}
        onSelectCandidate={onSwapCandidate}
        onQuotaUpdate={onQuotaUpdate}
      />
    </div>
  );
}
