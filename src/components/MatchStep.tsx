"use client";

import { useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Database,
  Gauge,
  Loader2,
  Pause,
  Play,
  RefreshCw,
  SlidersHorizontal,
  Sparkles,
  PlaySquare,
} from "lucide-react";
import { YOUTUBE_QUOTA_COSTS } from "@/lib/config";
import type {
  QuotaStatus,
  SessionStatus,
  SpotifyPlaylistDetail,
  SpotifyTrack,
  TrackMatchState,
} from "@/lib/types";
import { cn } from "@/lib/utils";

interface MatchStepProps {
  playlist: SpotifyPlaylistDetail;
  matches: Record<string, TrackMatchState>;
  session: SessionStatus | null;
  demoMode: boolean;
  onUpdateMatch: (rowId: string, state: TrackMatchState) => void;
  onQuotaUpdate: (quota: QuotaStatus) => void;
  onContinueToReview: () => void;
  onBack: () => void;
}

export function MatchStep({
  playlist,
  matches,
  session,
  demoMode,
  onUpdateMatch,
  onQuotaUpdate,
  onContinueToReview,
  onBack,
}: MatchStepProps) {
  const [useCache, setUseCache] = useState(true);
  const [concurrency, setConcurrency] = useState(2);
  const [isRunning, setIsRunning] = useState(false);
  const [quotaError, setQuotaError] = useState<string | null>(null);
  const [currentLabel, setCurrentLabel] = useState<string | null>(null);
  const [recentLog, setRecentLog] = useState<Array<{ rowId: string; title: string; status: string }>>([]);
  const cancelRef = useRef(false);

  const stats = useMemo(() => {
    let matched = 0;
    let cached = 0;
    let unavailable = 0;
    let errors = 0;
    let unmatched = 0;

    for (const track of playlist.tracks) {
      const m = matches[track.rowId];
      if (track.isUnavailable) {
        unavailable += 1;
        continue;
      }
      if (!m || m.status === "unmatched" || m.status === "matching") {
        unmatched += 1;
      } else if (m.status === "cached") {
        cached += 1;
      } else if (m.status === "matched") {
        matched += 1;
      } else if (m.status === "quota_exceeded" || m.status === "error" || m.status === "no_results") {
        errors += 1;
      }
    }

    const totalSearchable = playlist.tracks.length - unavailable;
    const uniquePendingIds = new Set<string>();
    let uncachedPendingCount = 0;

    for (const t of playlist.tracks) {
      if (t.isUnavailable) continue;
      const m = matches[t.rowId];
      if (m && (m.status === "matched" || m.status === "cached")) continue;
      if (t.id) {
        if (!uniquePendingIds.has(t.id)) {
          uniquePendingIds.add(t.id);
          uncachedPendingCount += 1;
        }
      } else {
        uncachedPendingCount += 1;
      }
    }

    const estimatedSearchCost = demoMode
      ? 0
      : uncachedPendingCount * (YOUTUBE_QUOTA_COSTS.searchList + YOUTUBE_QUOTA_COSTS.videosList);
    const estimatedExportCost = demoMode
      ? 0
      : YOUTUBE_QUOTA_COSTS.playlistInsert +
        totalSearchable * YOUTUBE_QUOTA_COSTS.playlistItemInsert;

    return {
      matched,
      cached,
      unavailable,
      errors,
      unmatched,
      doneCount: matched + cached,
      totalSearchable,
      uncachedPendingCount,
      estimatedSearchCost,
      estimatedExportCost,
    };
  }, [playlist.tracks, matches, demoMode]);

  const remainingUnits = session?.quota.remainingUnits ?? 10_000;
  const nearQuota = !demoMode && stats.estimatedSearchCost > remainingUnits;
  const canMatch = demoMode || Boolean(session?.google.connected);
  const progressPct =
    stats.totalSearchable > 0
      ? Math.round((stats.doneCount / stats.totalSearchable) * 100)
      : 0;

  const runMatching = async (onlyFailed = false) => {
    cancelRef.current = false;
    setIsRunning(true);
    setQuotaError(null);

    const queue: SpotifyTrack[] = playlist.tracks.filter((track) => {
      if (track.isUnavailable) return false;
      const existing = matches[track.rowId];
      if (onlyFailed) {
        return (
          !existing ||
          existing.status === "error" ||
          existing.status === "quota_exceeded" ||
          existing.status === "no_results" ||
          existing.status === "unmatched"
        );
      }
      return (
        !existing ||
        existing.status === "unmatched" ||
        existing.status === "quota_exceeded" ||
        existing.status === "error"
      );
    });

    // Track in-session results by Spotify track ID so duplicates never burn extra API calls!
    const sessionMatchesById = new Map<string, TrackMatchState>();
    for (const track of playlist.tracks) {
      const m = matches[track.rowId];
      if (track.id && m && (m.status === "matched" || m.status === "cached") && m.selectedCandidate) {
        sessionMatchesById.set(track.id, m);
      }
    }

    let cursor = 0;
    let hitQuota = false;

    const worker = async () => {
      while (!cancelRef.current && !hitQuota) {
        const idx = cursor++;
        if (idx >= queue.length) break;
        const track = queue[idx];
        setCurrentLabel(`${track.primaryArtist} — ${track.title}`);

        // Duplicate fast-path (0 quota)
        if (useCache && track.id && sessionMatchesById.has(track.id)) {
          const prior = sessionMatchesById.get(track.id)!;
          const dupState: TrackMatchState = {
            ...prior,
            status: "cached",
            fromCache: true,
            skipped: track.isDuplicate ? true : prior.skipped,
          };
          onUpdateMatch(track.rowId, dupState);
          setRecentLog((prev) => [
            { rowId: track.rowId, title: track.title, status: "cached (duplicate)" },
            ...prev.slice(0, 6),
          ]);
          continue;
        }

        onUpdateMatch(track.rowId, {
          status: "matching",
          searchQuery: `${track.primaryArtist} ${track.title}`,
          selectedVideoId: null,
          selectedCandidate: null,
          alternatives: [],
          skipped: false,
        });

        try {
          const res = await fetch("/api/youtube/match", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              track: {
                id: track.id,
                title: track.title,
                primaryArtist: track.primaryArtist,
                artists: track.artists,
                durationMs: track.durationMs,
              },
              useCache,
              demo: demoMode,
            }),
          });
          const data = await res.json();
          if (data.quota) onQuotaUpdate(data.quota);

          if (!res.ok) {
            if (data.isQuotaExceeded || res.status === 403) {
              hitQuota = true;
              setQuotaError(
                data.error ||
                  "YouTube API daily quota exceeded (HTTP 403). Your completed matches are preserved."
              );
              onUpdateMatch(track.rowId, {
                status: "quota_exceeded",
                searchQuery: `${track.primaryArtist} ${track.title}`,
                selectedVideoId: null,
                selectedCandidate: null,
                alternatives: [],
                skipped: true,
                error: "Quota exceeded (HTTP 403)",
              });
              break;
            }
            onUpdateMatch(track.rowId, {
              status: "error",
              searchQuery: `${track.primaryArtist} ${track.title}`,
              selectedVideoId: null,
              selectedCandidate: null,
              alternatives: [],
              skipped: true,
              error: data.error || "Match request failed.",
            });
            setRecentLog((prev) => [
              { rowId: track.rowId, title: track.title, status: "error" },
              ...prev.slice(0, 6),
            ]);
            continue;
          }

          if (!data.topMatch) {
            onUpdateMatch(track.rowId, {
              status: "no_results",
              searchQuery: data.searchQuery || "",
              selectedVideoId: null,
              selectedCandidate: null,
              alternatives: [],
              skipped: true,
              error: "No official music videos found.",
            });
            setRecentLog((prev) => [
              { rowId: track.rowId, title: track.title, status: "no results" },
              ...prev.slice(0, 6),
            ]);
            continue;
          }

          const newState: TrackMatchState = {
            status: data.fromCache ? "cached" : "matched",
            searchQuery: data.searchQuery,
            selectedVideoId: data.topMatch.videoId,
            selectedCandidate: data.topMatch,
            alternatives: data.alternatives || [],
            skipped: track.isDuplicate,
            fromCache: Boolean(data.fromCache),
            matchedAt: new Date().toISOString(),
          };
          if (track.id) {
            sessionMatchesById.set(track.id, newState);
          }
          onUpdateMatch(track.rowId, newState);
          setRecentLog((prev) => [
            {
              rowId: track.rowId,
              title: track.title,
              status: data.fromCache ? "cache hit" : `${data.topMatch.score}% match`,
            },
            ...prev.slice(0, 6),
          ]);
        } catch {
          onUpdateMatch(track.rowId, {
            status: "error",
            searchQuery: `${track.primaryArtist} ${track.title}`,
            selectedVideoId: null,
            selectedCandidate: null,
            alternatives: [],
            skipped: true,
            error: "Network error while matching.",
          });
        }
      }
    };

    const workers = Array.from({ length: Math.min(concurrency, Math.max(queue.length, 1)) }, () =>
      worker()
    );
    await Promise.all(workers);

    setIsRunning(false);
    setCurrentLabel(null);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight text-[var(--ink)]">
            Match Official Music Videos
          </h2>
          <p className="mt-1 text-sm text-[var(--ink-secondary)]">
            Strips noisy suffixes (<code className="font-mono text-xs">- Remastered</code>,{" "}
            <code className="font-mono text-xs">feat.</code>), checks VEVO &amp; official channels,
            penalizes lyrics/audio/covers, and compares video duration.
          </p>
        </div>
        <button
          type="button"
          onClick={onBack}
          className="text-xs font-medium text-[var(--ink-secondary)] hover:text-[var(--ink)]"
        >
          ← Back to Import
        </button>
      </div>

      {/* Quota Exceeded Banner */}
      {quotaError && (
        <div className="flex items-start gap-3 rounded-2xl border border-red-200 bg-[var(--youtube-soft)] p-4 text-sm text-[var(--youtube)]">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" />
          <div className="flex-1">
            <p className="font-semibold">Matching paused — YouTube quota limit reached</p>
            <p className="mt-1 text-xs leading-relaxed opacity-90">{quotaError}</p>
            <p className="mt-2 text-xs font-medium">
              All {stats.doneCount} matched tracks are saved in your browser &amp; server cache. You
              can review &amp; export what matched so far, or resume after midnight Pacific Time.
            </p>
          </div>
        </div>
      )}

      {/* Low Quota Warning */}
      {nearQuota && !quotaError && (
        <div className="flex items-start gap-3 rounded-2xl border border-amber-200 bg-[var(--amber-soft)] p-4 text-xs text-[var(--amber)]">
          <Gauge className="mt-0.5 h-4.5 w-4.5 shrink-0" />
          <div>
            <p className="font-semibold">Estimated search cost exceeds remaining daily quota</p>
            <p className="mt-0.5 leading-relaxed">
              Matching {stats.uncachedPendingCount} uncached tracks requires ~
              <strong className="font-mono">{stats.estimatedSearchCost.toLocaleString()}</strong>{" "}
              units, and you have ~
              <strong className="font-mono">{remainingUnits.toLocaleString()}</strong> units left
              today. Keep cache enabled, or match in smaller batches — completed tracks are saved
              automatically if HTTP 403 <code className="font-mono">quotaExceeded</code> occurs.
            </p>
          </div>
        </div>
      )}

      {/* Not Connected Warning */}
      {!canMatch && (
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[var(--border-strong)] bg-[var(--surface)] p-5">
          <div className="flex items-start gap-3">
            <PlaySquare className="mt-0.5 h-5 w-5 shrink-0 text-[var(--youtube)]" />
            <div>
              <p className="text-sm font-semibold text-[var(--ink)]">
                Connect Google / YouTube to run live searches
              </p>
              <p className="mt-0.5 text-xs text-[var(--ink-secondary)]">
                Each <code className="font-mono">search.list</code> call uses your OAuth session
                server-side, or switch on <strong>Demo Mode</strong> in the header to test with zero
                API calls.
              </p>
            </div>
          </div>
          <a
            href="/api/auth/google/login"
            className="inline-flex items-center gap-2 rounded-xl bg-[var(--ink)] px-4 py-2 text-xs font-semibold text-white hover:bg-stone-800"
          >
            Connect Google
          </a>
        </div>
      )}

      {/* Control Panel */}
      <div className="grid gap-4 lg:grid-cols-3">
        {/* Progress & Run */}
        <div className="flex flex-col justify-between rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-sm lg:col-span-2">
          <div>
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="text-sm font-semibold text-[var(--ink)]">
                  Matching Progress
                </span>
                {demoMode && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-[var(--surface-muted)] px-2 py-0.5 text-[10px] font-semibold text-[var(--ink-secondary)]">
                    <Sparkles className="h-3 w-3" />
                    Demo
                  </span>
                )}
              </div>
              <span className="font-mono text-sm font-semibold text-[var(--ink)]">
                {stats.doneCount} / {stats.totalSearchable}
              </span>
            </div>

            <div className="mt-3 h-3 w-full overflow-hidden rounded-full bg-[var(--surface-muted)]">
              <div
                className={cn(
                  "h-full rounded-full transition-all duration-300",
                  isRunning
                    ? "animate-shimmer bg-gradient-to-r from-[var(--ink)] via-stone-600 to-[var(--ink)]"
                    : "bg-[var(--spotify)]"
                )}
                style={{ width: `${progressPct}%` }}
              />
            </div>

            <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
              <StatMini label="Matched" value={stats.matched} tone="green" />
              <StatMini label="Cached" value={stats.cached} tone="neutral" />
              <StatMini label="Pending" value={stats.unmatched} tone="neutral" />
              <StatMini label="Issues" value={stats.errors} tone={stats.errors > 0 ? "amber" : "neutral"} />
            </div>

            {currentLabel && isRunning && (
              <p className="mt-4 flex items-center gap-2 truncate rounded-xl bg-[var(--surface-subtle)] px-3 py-2 text-xs text-[var(--ink-secondary)]">
                <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-[var(--ink)]" />
                <span className="truncate">Searching: {currentLabel}</span>
              </p>
            )}
          </div>

          <div className="mt-5 flex flex-wrap items-center gap-2.5">
            {!isRunning ? (
              <>
                <button
                  id="start-matching-btn"
                  type="button"
                  disabled={!canMatch || (stats.unmatched === 0 && stats.errors === 0)}
                  onClick={() => runMatching(false)}
                  className="inline-flex items-center gap-2 rounded-xl bg-[var(--ink)] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-stone-800 disabled:opacity-45"
                >
                  <Play className="h-4 w-4 fill-current" />
                  {stats.doneCount > 0 && stats.unmatched > 0
                    ? `Resume Matching (${stats.unmatched} left)`
                    : stats.doneCount === stats.totalSearchable
                      ? "All Tracks Matched"
                      : "Start Matching"}
                </button>
                {stats.errors > 0 && (
                  <button
                    id="retry-failed-matches-btn"
                    type="button"
                    disabled={!canMatch}
                    onClick={() => runMatching(true)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-strong)] px-4 py-2.5 text-xs font-semibold text-[var(--ink)] hover:bg-[var(--surface-muted)]"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    Retry Issues ({stats.errors})
                  </button>
                )}
              </>
            ) : (
              <button
                id="pause-matching-btn"
                type="button"
                onClick={() => {
                  cancelRef.current = true;
                }}
                className="inline-flex items-center gap-2 rounded-xl border border-[var(--border-strong)] bg-[var(--surface)] px-5 py-2.5 text-sm font-semibold text-[var(--ink)] hover:bg-[var(--surface-muted)]"
              >
                <Pause className="h-4 w-4" />
                Pause
              </button>
            )}

            <button
              id="go-to-review-btn"
              type="button"
              disabled={stats.doneCount === 0}
              onClick={onContinueToReview}
              className={cn(
                "ml-auto inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold transition-colors disabled:opacity-40",
                stats.doneCount > 0 && stats.unmatched === 0
                  ? "bg-[var(--spotify)] text-white hover:bg-green-800"
                  : "border border-[var(--border)] bg-[var(--surface)] text-[var(--ink)] hover:border-[var(--ink)]"
              )}
            >
              Review Matches
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Settings & Quota Estimator */}
        <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-sm">
          <h3 className="flex items-center gap-2 text-sm font-semibold text-[var(--ink)]">
            <SlidersHorizontal className="h-4 w-4 text-[var(--ink-secondary)]" />
            Quota &amp; Batch Controls
          </h3>

          <label className="mt-4 flex cursor-pointer items-start gap-2.5 rounded-xl bg-[var(--surface-subtle)] p-3">
            <input
              type="checkbox"
              checked={useCache}
              onChange={(e) => setUseCache(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-stone-300 accent-[var(--ink)]"
            />
            <div className="text-xs">
              <span className="flex items-center gap-1 font-semibold text-[var(--ink)]">
                <Database className="h-3 w-3" />
                Reuse cached track matches
              </span>
              <span className="mt-0.5 block text-[var(--ink-secondary)]">
                Skips API search for duplicate or previously matched Spotify IDs.
              </span>
            </div>
          </label>

          <div className="mt-4">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-[var(--ink-secondary)]">Concurrency</span>
              <span className="font-mono font-semibold text-[var(--ink)]">{concurrency}×</span>
            </div>
            <input
              type="range"
              min={1}
              max={3}
              step={1}
              value={concurrency}
              onChange={(e) => setConcurrency(Number(e.target.value))}
              className="mt-2 w-full accent-[var(--ink)]"
            />
            <p className="mt-1 text-[11px] text-[var(--ink-tertiary)]">
              Keep at 1–2 to pause cleanly if quota runs low.
            </p>
          </div>

          <dl className="mt-4 space-y-2 border-t border-[var(--border)] pt-4 text-xs">
            <div className="flex justify-between">
              <dt className="text-[var(--ink-secondary)]">Est. matching cost</dt>
              <dd className="font-mono font-semibold text-[var(--ink)]">
                {demoMode ? "0 units" : `~${stats.estimatedSearchCost.toLocaleString()} units`}
              </dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-[var(--ink-secondary)]">Est. export cost</dt>
              <dd className="font-mono text-[var(--ink-secondary)]">
                {demoMode ? "0 units" : `~${stats.estimatedExportCost.toLocaleString()} units`}
              </dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-[var(--ink-secondary)]">Remaining today</dt>
              <dd
                className={cn(
                  "font-mono font-semibold",
                  nearQuota ? "text-[var(--amber)]" : "text-[var(--spotify)]"
                )}
              >
                {remainingUnits.toLocaleString()} units
              </dd>
            </div>
          </dl>
        </div>
      </div>

      {/* Live Activity Feed */}
      {recentLog.length > 0 && (
        <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4">
          <h4 className="mb-2 text-[11px] font-semibold tracking-wide text-[var(--ink-tertiary)] uppercase">
            Recent Activity
          </h4>
          <ul className="space-y-1.5 text-xs">
            {recentLog.map((item, i) => (
              <li
                key={`${item.rowId}-${i}`}
                className="flex items-center justify-between gap-2 rounded-lg bg-[var(--surface-subtle)] px-3 py-1.5"
              >
                <span className="flex items-center gap-2 truncate text-[var(--ink)]">
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[var(--spotify)]" />
                  <span className="truncate">{item.title}</span>
                </span>
                <span className="shrink-0 font-mono text-[11px] text-[var(--ink-secondary)]">
                  {item.status}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

function StatMini({
  label,
  value,
  tone,
}: {
  label: string;
  value: number;
  tone: "green" | "amber" | "neutral";
}) {
  return (
    <div className="rounded-xl bg-[var(--surface-subtle)] px-3 py-2.5">
      <div className="text-[11px] font-medium text-[var(--ink-tertiary)]">{label}</div>
      <div
        className={cn(
          "mt-0.5 font-mono text-lg font-semibold",
          tone === "green"
            ? "text-[var(--spotify)]"
            : tone === "amber"
              ? "text-[var(--amber)]"
              : "text-[var(--ink)]"
        )}
      >
        {value}
      </div>
    </div>
  );
}
