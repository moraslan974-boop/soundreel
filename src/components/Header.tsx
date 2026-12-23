"use client";

import { useState } from "react";
import { Database, Disc3, Gauge, Play, Trash2 } from "lucide-react";
import type { SessionStatus } from "@/lib/types";
import { cn } from "@/lib/utils";

interface HeaderProps {
  session: SessionStatus | null;
  demoMode: boolean;
  onToggleDemo: (enabled: boolean) => void;
  onClearCache: () => Promise<void>;
  onResetWorkspace: () => void;
}

export function Header({
  session,
  demoMode,
  onToggleDemo,
  onClearCache,
  onResetWorkspace,
}: HeaderProps) {
  const [quotaOpen, setQuotaOpen] = useState(false);
  const [clearing, setClearing] = useState(false);

  const quota = session?.quota;
  const usedPct = quota ? Math.min(100, Math.round((quota.usedUnits / quota.dailyLimit) * 100)) : 0;
  const lowQuota = quota ? quota.remainingUnits < 1000 : false;

  const handleClear = async () => {
    setClearing(true);
    try {
      await onClearCache();
    } finally {
      setClearing(false);
    }
  };

  return (
    <header className="sticky top-0 z-30 border-b border-[var(--border)] bg-[var(--canvas)]/92 backdrop-blur-md">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3 sm:px-6 lg:px-8">
        {/* Brand */}
        <button
          id="brand-home-btn"
          type="button"
          onClick={onResetWorkspace}
          className="group flex items-center gap-2.5 text-left focus:outline-none"
        >
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--ink)] text-white shadow-sm transition-transform duration-200 group-hover:scale-[1.03]">
            <Disc3 className="h-4.5 w-4.5" strokeWidth={1.8} />
          </span>
          <div className="leading-tight">
            <span className="block text-[15px] font-semibold tracking-tight text-[var(--ink)]">
              Soundreel
            </span>
            <span className="hidden text-[11px] font-medium text-[var(--ink-tertiary)] sm:block">
              Spotify → Official Music Videos
            </span>
          </div>
        </button>

        {/* Right Controls */}
        <div className="flex items-center gap-2 sm:gap-3">
          {/* Connection status dots (desktop) */}
          <div className="hidden items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 text-xs md:flex">
            <span
              className={cn(
                "inline-flex items-center gap-1.5 px-1.5 py-0.5 font-medium",
                session?.spotify.connected ? "text-[var(--spotify)]" : "text-[var(--ink-tertiary)]"
              )}
              title={
                session?.spotify.connected
                  ? `Spotify connected: ${session.spotify.user?.displayName}`
                  : "Spotify not connected (public URLs still work)"
              }
            >
              <span
                className={cn(
                  "h-1.5 w-1.5 rounded-full",
                  session?.spotify.connected ? "bg-[var(--spotify)]" : "bg-stone-300"
                )}
              />
              Spotify
            </span>
            <span className="h-3 w-px bg-[var(--border)]" />
            <span
              className={cn(
                "inline-flex items-center gap-1.5 px-1.5 py-0.5 font-medium",
                session?.google.connected ? "text-[var(--youtube)]" : "text-[var(--ink-tertiary)]"
              )}
              title={
                session?.google.connected
                  ? `YouTube connected: ${session.google.user?.displayName}`
                  : "Google / YouTube not connected"
              }
            >
              <span
                className={cn(
                  "h-1.5 w-1.5 rounded-full",
                  session?.google.connected ? "bg-[var(--youtube)]" : "bg-stone-300"
                )}
              />
              YouTube
            </span>
          </div>

          {/* Quota Meter Popover */}
          <div className="relative">
            <button
              id="quota-popover-btn"
              type="button"
              onClick={() => setQuotaOpen((prev) => !prev)}
              className={cn(
                "inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors",
                lowQuota
                  ? "border-amber-200 bg-[var(--amber-soft)] text-[var(--amber)] hover:bg-amber-100/70"
                  : "border-[var(--border)] bg-[var(--surface)] text-[var(--ink-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--ink)]"
              )}
            >
              <Gauge className="h-3.5 w-3.5" />
              <span className="font-mono tabular-nums">
                {quota ? `${quota.remainingUnits.toLocaleString()}` : "10,000"}
              </span>
              <span className="hidden text-[var(--ink-tertiary)] sm:inline">quota</span>
            </button>

            {quotaOpen && (
              <>
                <div
                  className="fixed inset-0 z-10"
                  onClick={() => setQuotaOpen(false)}
                />
                <div className="absolute right-0 z-20 mt-2 w-72 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-lg">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-semibold tracking-wide text-[var(--ink)] uppercase">
                      YouTube Daily Quota
                    </h3>
                    <span className="font-mono text-[11px] text-[var(--ink-tertiary)]">
                      {quota?.datePt} PT
                    </span>
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-[var(--ink-secondary)]">
                    Tracked locally against YouTube&apos;s default daily budget (resets midnight Pacific).
                  </p>

                  <div className="mt-3">
                    <div className="flex items-baseline justify-between text-xs">
                      <span className="font-mono font-semibold text-[var(--ink)]">
                        {quota ? quota.usedUnits.toLocaleString() : 0} used
                      </span>
                      <span className="font-mono text-[var(--ink-tertiary)]">
                        / {quota ? quota.dailyLimit.toLocaleString() : "10,000"}
                      </span>
                    </div>
                    <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-[var(--surface-muted)]">
                      <div
                        className={cn(
                          "h-full rounded-full transition-all duration-300",
                          lowQuota ? "bg-[var(--amber)]" : "bg-[var(--ink)]"
                        )}
                        style={{ width: `${usedPct}%` }}
                      />
                    </div>
                  </div>

                  <dl className="mt-3 grid grid-cols-2 gap-2 rounded-xl bg-[var(--surface-subtle)] p-2.5 text-[11px]">
                    <div>
                      <dt className="text-[var(--ink-tertiary)]">search.list</dt>
                      <dd className="font-mono font-medium text-[var(--ink)]">100 units</dd>
                    </div>
                    <div>
                      <dt className="text-[var(--ink-tertiary)]">videos.list</dt>
                      <dd className="font-mono font-medium text-[var(--ink)]">1 unit</dd>
                    </div>
                    <div>
                      <dt className="text-[var(--ink-tertiary)]">playlists.insert</dt>
                      <dd className="font-mono font-medium text-[var(--ink)]">50 units</dd>
                    </div>
                    <div>
                      <dt className="text-[var(--ink-tertiary)]">playlistItems.insert</dt>
                      <dd className="font-mono font-medium text-[var(--ink)]">50 units</dd>
                    </div>
                  </dl>

                  <div className="mt-3 flex items-center justify-between border-t border-[var(--border)] pt-3">
                    <span className="inline-flex items-center gap-1.5 text-xs text-[var(--ink-secondary)]">
                      <Database className="h-3.5 w-3.5" />
                      <strong className="font-mono text-[var(--ink)]">
                        {session?.cacheEntries ?? 0}
                      </strong>{" "}
                      cached tracks
                    </span>
                    <button
                      id="clear-cache-btn"
                      type="button"
                      disabled={clearing || !session?.cacheEntries}
                      onClick={handleClear}
                      className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium text-[var(--ink-secondary)] transition-colors hover:bg-[var(--surface-muted)] hover:text-[var(--youtube)] disabled:opacity-40"
                    >
                      <Trash2 className="h-3 w-3" />
                      {clearing ? "Clearing…" : "Clear"}
                    </button>
                  </div>
                </div>
              </>
            )}
          </div>

          {/* Demo Mode Toggle */}
          <button
            id="demo-mode-toggle"
            type="button"
            onClick={() => onToggleDemo(!demoMode)}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition-all",
              demoMode
                ? "border-[var(--ink)] bg-[var(--ink)] text-white shadow-sm hover:bg-stone-800"
                : "border-[var(--border)] bg-[var(--surface)] text-[var(--ink-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--ink)]"
            )}
            title="Test the full conversion flow with sample tracks and zero API quota"
          >
            <Play className="h-3 w-3 fill-current" />
            <span>Demo{demoMode ? " On" : ""}</span>
          </button>
        </div>
      </div>
    </header>
  );
}
