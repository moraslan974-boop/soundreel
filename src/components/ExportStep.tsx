"use client";

import { useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  Globe,
  Link2,
  Loader2,
  Lock,
  RefreshCw,
  Sparkles,
  XCircle,
  PlaySquare,
} from "lucide-react";
import { YOUTUBE_QUOTA_COSTS } from "@/lib/config";
import type {
  ExportItemResult,
  ExportSummary,
  QuotaStatus,
  SessionStatus,
  SpotifyPlaylistDetail,
  TrackMatchState,
  YouTubePrivacyStatus,
} from "@/lib/types";
import { cn } from "@/lib/utils";

interface ExportStepProps {
  playlist: SpotifyPlaylistDetail;
  matches: Record<string, TrackMatchState>;
  session: SessionStatus | null;
  demoMode: boolean;
  onQuotaUpdate: (quota: QuotaStatus) => void;
  onBack: () => void;
  onStartOver: () => void;
}

export function ExportStep({
  playlist,
  matches,
  session,
  demoMode,
  onQuotaUpdate,
  onBack,
  onStartOver,
}: ExportStepProps) {
  const [title, setTitle] = useState(`${playlist.name} — Official Music Videos`);
  const [description, setDescription] = useState(
    playlist.description
      ? `${playlist.description}\n\nConverted from Spotify using Soundreel.`
      : `Official music videos converted from Spotify playlist "${playlist.name}" using Soundreel.`
  );
  const [privacyStatus, setPrivacyStatus] = useState<YouTubePrivacyStatus>("private");
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const [items, setItems] = useState<ExportItemResult[]>([]);
  const [summary, setSummary] = useState<ExportSummary | null>(null);

  const selectedTracks = useMemo(() => {
    return playlist.tracks.filter((t) => {
      const m = matches[t.rowId];
      return Boolean(m && !m.skipped && m.selectedCandidate);
    });
  }, [playlist.tracks, matches]);

  const skippedCount = playlist.tracks.length - selectedTracks.length;
  const estQuota = demoMode
    ? 0
    : YOUTUBE_QUOTA_COSTS.playlistInsert +
      selectedTracks.length * YOUTUBE_QUOTA_COSTS.playlistItemInsert;
  const canExport = demoMode || Boolean(session?.google.connected);

  const completedCount = items.filter(
    (i) => i.status === "added" || i.status === "failed" || i.status === "skipped"
  ).length;
  const progressPct =
    items.length > 0 ? Math.round((completedCount / items.length) * 100) : 0;

  const handleExport = async () => {
    if (!title.trim() || selectedTracks.length === 0) return;
    setExporting(true);
    setExportError(null);
    setSummary(null);

    const initialItems: ExportItemResult[] = selectedTracks.map((t) => ({
      rowId: t.rowId,
      videoId: matches[t.rowId]?.selectedCandidate?.videoId ?? null,
      title: matches[t.rowId]?.selectedCandidate?.title || t.title,
      artist: t.primaryArtist,
      status: "pending",
    }));
    setItems(initialItems);

    try {
      // 1. Create the empty YouTube playlist
      const createRes = await fetch("/api/youtube/playlist", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: title.trim(),
          description: description.trim(),
          privacyStatus,
          demo: demoMode,
        }),
      });
      const createData = await createRes.json();
      if (createData.quota) onQuotaUpdate(createData.quota);
      if (!createRes.ok) {
        setExportError(createData.error || "Failed to create YouTube playlist.");
        setExporting(false);
        return;
      }

      const createdPlaylist = createData.playlist as { id: string; title: string; url: string };

      // 2. Insert videos sequentially to preserve exact Spotify order
      let addedCount = 0;
      let failedCount = 0;
      let hitQuota = false;

      for (let i = 0; i < initialItems.length; i++) {
        const entry = initialItems[i];
        if (!entry.videoId) {
          failedCount += 1;
          setItems((prev) =>
            prev.map((it) =>
              it.rowId === entry.rowId
                ? { ...it, status: "failed", error: "Missing video ID" }
                : it
            )
          );
          continue;
        }

        if (hitQuota) {
          failedCount += 1;
          setItems((prev) =>
            prev.map((it) =>
              it.rowId === entry.rowId
                ? {
                    ...it,
                    status: "failed",
                    error: "Skipped after quota exceeded",
                    quotaExceeded: true,
                  }
                : it
            )
          );
          continue;
        }

        setItems((prev) =>
          prev.map((it) => (it.rowId === entry.rowId ? { ...it, status: "adding" } : it))
        );

        try {
          const itemRes = await fetch("/api/youtube/playlist/items", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              playlistId: createdPlaylist.id,
              videoId: entry.videoId,
              position: i,
              demo: demoMode,
            }),
          });
          const itemData = await itemRes.json();
          if (itemData.quota) onQuotaUpdate(itemData.quota);

          if (!itemRes.ok) {
            failedCount += 1;
            if (itemData.isQuotaExceeded || itemRes.status === 403) {
              hitQuota = true;
              setExportError(
                itemData.error ||
                  "YouTube API daily quota exceeded while inserting videos. Retry remaining items after reset."
              );
            }
            setItems((prev) =>
              prev.map((it) =>
                it.rowId === entry.rowId
                  ? {
                      ...it,
                      status: "failed",
                      error: itemData.error || "Failed to insert video",
                      quotaExceeded: Boolean(itemData.isQuotaExceeded),
                    }
                  : it
              )
            );
            continue;
          }

          addedCount += 1;
          setItems((prev) =>
            prev.map((it) =>
              it.rowId === entry.rowId
                ? { ...it, status: "added", playlistItemId: itemData.playlistItemId }
                : it
            )
          );
        } catch {
          failedCount += 1;
          setItems((prev) =>
            prev.map((it) =>
              it.rowId === entry.rowId
                ? { ...it, status: "failed", error: "Network error" }
                : it
            )
          );
        }
      }

      setSummary({
        playlistId: createdPlaylist.id,
        playlistUrl: createdPlaylist.url,
        title: createdPlaylist.title,
        description: description.trim(),
        privacyStatus,
        addedCount,
        skippedCount,
        failedCount,
        isDemo: Boolean(createData.isDemo),
        createdAt: new Date().toISOString(),
      });
    } catch {
      setExportError("Network error while creating the YouTube playlist.");
    } finally {
      setExporting(false);
    }
  };

  const handleRetryFailed = async () => {
    if (!summary) return;
    const failedEntries = items.filter((i) => i.status === "failed" && i.videoId);
    if (failedEntries.length === 0) return;

    setExporting(true);
    setExportError(null);
    let newlyAdded = 0;

    for (const entry of failedEntries) {
      setItems((prev) =>
        prev.map((it) =>
          it.rowId === entry.rowId ? { ...it, status: "adding", error: undefined } : it
        )
      );

      try {
        const res = await fetch("/api/youtube/playlist/items", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            playlistId: summary.playlistId,
            videoId: entry.videoId,
            demo: demoMode,
          }),
        });
        const data = await res.json();
        if (data.quota) onQuotaUpdate(data.quota);

        if (!res.ok) {
          setItems((prev) =>
            prev.map((it) =>
              it.rowId === entry.rowId
                ? { ...it, status: "failed", error: data.error || "Retry failed" }
                : it
            )
          );
          if (data.isQuotaExceeded) {
            setExportError(data.error || "YouTube quota exceeded again.");
            break;
          }
          continue;
        }

        newlyAdded += 1;
        setItems((prev) =>
          prev.map((it) =>
            it.rowId === entry.rowId
              ? { ...it, status: "added", playlistItemId: data.playlistItemId }
              : it
          )
        );
      } catch {
        setItems((prev) =>
          prev.map((it) =>
            it.rowId === entry.rowId
              ? { ...it, status: "failed", error: "Network error" }
              : it
          )
        );
      }
    }

    setSummary((prev) =>
      prev
        ? {
            ...prev,
            addedCount: prev.addedCount + newlyAdded,
            failedCount: Math.max(0, prev.failedCount - newlyAdded),
          }
        : null
    );
    setExporting(false);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight text-[var(--ink)]">
            Create YouTube Playlist
          </h2>
          <p className="mt-1 text-sm text-[var(--ink-secondary)]">
            Videos are inserted sequentially in exact Spotify playlist order with live status and
            per-item retry.
          </p>
        </div>
        {!exporting && (
          <button
            type="button"
            onClick={onBack}
            className="text-xs font-medium text-[var(--ink-secondary)] hover:text-[var(--ink)]"
          >
            ← Back to Review
          </button>
        )}
      </div>

      {!canExport && (
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[var(--border-strong)] bg-[var(--surface)] p-5">
          <div className="flex items-start gap-3">
            <PlaySquare className="mt-0.5 h-5 w-5 text-[var(--youtube)]" />
            <div>
              <p className="text-sm font-semibold text-[var(--ink)]">
                Connect Google / YouTube to create this playlist
              </p>
              <p className="mt-0.5 text-xs text-[var(--ink-secondary)]">
                Or turn on Demo Mode in the header to preview the sequential export flow locally.
              </p>
            </div>
          </div>
          <a
            href="/api/auth/google/login"
            className="rounded-xl bg-[var(--ink)] px-4 py-2 text-xs font-semibold text-white hover:bg-stone-800"
          >
            Connect Google
          </a>
        </div>
      )}

      {/* Summary Banner after creation */}
      {summary && (
        <div className="rounded-3xl border border-green-200 bg-[var(--spotify-soft)] p-6 shadow-sm">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--spotify)]">
                <CheckCircle2 className="h-4 w-4" />
                {summary.isDemo ? "Demo Playlist Created" : "YouTube Playlist Created"}
              </span>
              <h3 className="mt-1 text-xl font-semibold text-[var(--ink)]">{summary.title}</h3>
              <div className="mt-2 flex flex-wrap gap-4 text-xs text-[var(--ink-secondary)]">
                <span>
                  <strong className="font-mono text-[var(--spotify)]">{summary.addedCount}</strong>{" "}
                  added
                </span>
                <span>
                  <strong className="font-mono text-[var(--ink)]">{summary.skippedCount}</strong>{" "}
                  skipped
                </span>
                <span>
                  <strong
                    className={cn(
                      "font-mono",
                      summary.failedCount > 0 ? "text-[var(--youtube)]" : "text-[var(--ink)]"
                    )}
                  >
                    {summary.failedCount}
                  </strong>{" "}
                  failed
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              {summary.failedCount > 0 && (
                <button
                  id="retry-failed-export-btn"
                  type="button"
                  disabled={exporting}
                  onClick={handleRetryFailed}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-strong)] bg-[var(--surface)] px-4 py-2.5 text-xs font-semibold text-[var(--ink)] hover:bg-[var(--surface-muted)]"
                >
                  <RefreshCw className={cn("h-3.5 w-3.5", exporting && "animate-spin")} />
                  Retry Failed ({summary.failedCount})
                </button>
              )}
              {!summary.isDemo && (
                <a
                  id="open-youtube-playlist-link"
                  href={summary.playlistUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-2 rounded-xl bg-[var(--youtube)] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-red-700"
                >
                  Open on YouTube
                  <ExternalLink className="h-4 w-4" />
                </a>
              )}
              <button
                type="button"
                onClick={onStartOver}
                className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 py-2.5 text-xs font-semibold text-[var(--ink-secondary)] hover:text-[var(--ink)]"
              >
                Convert Another
              </button>
            </div>
          </div>

          {summary.isDemo && (
            <p className="mt-3 inline-flex items-center gap-1.5 text-[11px] text-[var(--ink-secondary)]">
              <Sparkles className="h-3.5 w-3.5" />
              Simulated ID <code className="font-mono">{summary.playlistId}</code>. Connect Google
              OAuth with real credentials to create playlists on your YouTube channel.
            </p>
          )}
        </div>
      )}

      {exportError && (
        <div className="flex items-start gap-2.5 rounded-2xl border border-red-200 bg-[var(--youtube-soft)] px-4 py-3 text-xs text-[var(--youtube)]">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{exportError}</span>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-5">
        {/* Settings Form */}
        <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-sm lg:col-span-2">
          <h3 className="text-sm font-semibold text-[var(--ink)]">Playlist Details</h3>

          <div className="mt-4 space-y-4">
            <div>
              <label
                htmlFor="yt-playlist-title"
                className="block text-xs font-medium text-[var(--ink-secondary)]"
              >
                Title
              </label>
              <input
                id="yt-playlist-title"
                type="text"
                maxLength={150}
                disabled={exporting}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-[var(--border)] bg-[var(--canvas)] px-3.5 py-2.5 text-sm text-[var(--ink)] focus:border-[var(--ink)] focus:bg-white focus:outline-none disabled:opacity-60"
              />
            </div>

            <div>
              <label
                htmlFor="yt-playlist-description"
                className="block text-xs font-medium text-[var(--ink-secondary)]"
              >
                Description
              </label>
              <textarea
                id="yt-playlist-description"
                rows={4}
                maxLength={5000}
                disabled={exporting}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="mt-1.5 w-full resize-none rounded-xl border border-[var(--border)] bg-[var(--canvas)] px-3.5 py-2.5 text-sm text-[var(--ink)] focus:border-[var(--ink)] focus:bg-white focus:outline-none disabled:opacity-60"
              />
            </div>

            <div>
              <span className="block text-xs font-medium text-[var(--ink-secondary)]">
                Privacy
              </span>
              <div className="mt-1.5 grid grid-cols-3 gap-2">
                {(
                  [
                    { id: "private", label: "Private", icon: Lock },
                    { id: "unlisted", label: "Unlisted", icon: Link2 },
                    { id: "public", label: "Public", icon: Globe },
                  ] as const
                ).map((opt) => {
                  const Icon = opt.icon;
                  const active = privacyStatus === opt.id;
                  return (
                    <button
                      key={opt.id}
                      id={`privacy-${opt.id}`}
                      type="button"
                      disabled={exporting}
                      onClick={() => setPrivacyStatus(opt.id)}
                      className={cn(
                        "flex flex-col items-center gap-1 rounded-xl border px-2 py-2.5 text-xs font-medium transition-colors",
                        active
                          ? "border-[var(--ink)] bg-[var(--ink)] text-white"
                          : "border-[var(--border)] bg-[var(--canvas)] text-[var(--ink-secondary)] hover:border-[var(--border-strong)]"
                      )}
                    >
                      <Icon className="h-3.5 w-3.5" />
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <dl className="space-y-1.5 border-t border-[var(--border)] pt-4 text-xs">
              <div className="flex justify-between">
                <dt className="text-[var(--ink-secondary)]">Videos to insert</dt>
                <dd className="font-mono font-semibold text-[var(--ink)]">
                  {selectedTracks.length}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-[var(--ink-secondary)]">Skipped tracks</dt>
                <dd className="font-mono text-[var(--ink-secondary)]">{skippedCount}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-[var(--ink-secondary)]">Est. quota cost</dt>
                <dd className="font-mono font-semibold text-[var(--ink)]">
                  {demoMode ? "0 units" : `${estQuota.toLocaleString()} units`}
                </dd>
              </div>
            </dl>

            <button
              id="create-youtube-playlist-btn"
              type="button"
              disabled={!canExport || exporting || !title.trim() || selectedTracks.length === 0}
              onClick={handleExport}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[var(--youtube)] px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-red-700 disabled:opacity-45"
            >
              {exporting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Creating Playlist…
                </>
              ) : (
                <>
                  <PlaySquare className="h-4 w-4" />
                  {summary ? "Create Another Copy" : "Create YouTube Playlist"}
                </>
              )}
            </button>
          </div>
        </div>

        {/* Sequential Progress & Queue */}
        <div className="flex flex-col overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface)] shadow-sm lg:col-span-3">
          <div className="border-b border-[var(--border)] px-5 py-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-[var(--ink)]">
                {items.length > 0 ? "Insertion Progress" : "Track Order Preview"}
              </h3>
              <span className="font-mono text-xs text-[var(--ink-secondary)]">
                {items.length > 0
                  ? `${completedCount} / ${items.length} (${progressPct}%)`
                  : `${selectedTracks.length} queued`}
              </span>
            </div>
            {items.length > 0 && (
              <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-[var(--surface-muted)]">
                <div
                  className="h-full rounded-full bg-[var(--spotify)] transition-all duration-300"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
            )}
          </div>

          <ul className="max-h-[430px] divide-y divide-[var(--border)]/60 overflow-y-auto">
            {(items.length > 0
              ? items
              : selectedTracks.map((t) => ({
                  rowId: t.rowId,
                  videoId: matches[t.rowId]?.selectedCandidate?.videoId ?? null,
                  title: matches[t.rowId]?.selectedCandidate?.title || t.title,
                  artist: t.primaryArtist,
                  status: "pending" as const,
                }))
            ).map((item, idx) => (
              <li key={item.rowId} className="flex items-center gap-3 px-5 py-3 text-sm">
                <span className="w-6 shrink-0 font-mono text-xs text-[var(--ink-tertiary)]">
                  {idx + 1}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium text-[var(--ink)]">{item.title}</p>
                  <p className="truncate text-xs text-[var(--ink-secondary)]">
                    {item.artist}
                    {item.videoId && (
                      <span className="ml-2 font-mono text-[10px] text-[var(--ink-tertiary)]">
                        {item.videoId}
                      </span>
                    )}
                  </p>
                  {"error" in item && item.error && (
                    <p className="mt-0.5 text-[11px] text-[var(--youtube)]">{item.error}</p>
                  )}
                </div>
                <span className="shrink-0">
                  {item.status === "added" && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-[var(--spotify-soft)] px-2 py-0.5 text-[11px] font-semibold text-[var(--spotify)]">
                      <CheckCircle2 className="h-3 w-3" /> Added
                    </span>
                  )}
                  {item.status === "adding" && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-[var(--surface-muted)] px-2 py-0.5 text-[11px] font-semibold text-[var(--ink)]">
                      <Loader2 className="h-3 w-3 animate-spin" /> Adding
                    </span>
                  )}
                  {item.status === "failed" && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-[var(--youtube-soft)] px-2 py-0.5 text-[11px] font-semibold text-[var(--youtube)]">
                      <XCircle className="h-3 w-3" /> Failed
                    </span>
                  )}
                  {item.status === "pending" && (
                    <span className="font-mono text-[11px] text-[var(--ink-tertiary)]">Queued</span>
                  )}
                </span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}
