"use client";

import { useCallback, useEffect, useState } from "react";
import { AlertCircle, CheckCircle2, X } from "lucide-react";
import type {
  QuotaStatus,
  SessionStatus,
  SpotifyPlaylistDetail,
  TrackMatchState,
  YouTubeCandidate,
} from "@/lib/types";
import { ConnectImportStep } from "./ConnectImportStep";
import { ExportStep } from "./ExportStep";
import { Header } from "./Header";
import { MatchStep } from "./MatchStep";
import { ReviewStep } from "./ReviewStep";
import { StepIndicator, type WorkflowStep } from "./StepIndicator";

const STORAGE_KEY = "soundreel_workspace_v1";

interface PersistedWorkspace {
  demoMode: boolean;
  step: WorkflowStep;
  playlist: SpotifyPlaylistDetail | null;
  matches: Record<string, TrackMatchState>;
}

const AUTH_ERROR_MESSAGES: Record<string, string> = {
  spotify_not_configured:
    "Spotify OAuth is not configured yet. Set SPOTIFY_CLIENT_ID and SPOTIFY_CLIENT_SECRET in .env.local.",
  google_not_configured:
    "Google OAuth is not configured yet. Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in .env.local.",
  spotify_invalid_state: "Spotify sign-in could not be verified (expired state). Please try again.",
  google_invalid_state: "Google sign-in could not be verified (expired state). Please try again.",
  spotify_exchange_failed: "Failed to exchange Spotify authorization code. Check your redirect URI.",
  google_exchange_failed: "Failed to exchange Google authorization code. Check your redirect URI.",
};

export function SoundreelApp() {
  const [session, setSession] = useState<SessionStatus | null>(null);
  const [step, setStep] = useState<WorkflowStep>(1);
  const [demoMode, setDemoMode] = useState(false);
  const [playlist, setPlaylist] = useState<SpotifyPlaylistDetail | null>(null);
  const [matches, setMatches] = useState<Record<string, TrackMatchState>>({});
  const [hydrated, setHydrated] = useState(false);
  const [toast, setToast] = useState<{ kind: "success" | "error"; text: string } | null>(null);

  const loadSession = useCallback(async () => {
    try {
      const res = await fetch("/api/auth/session", { cache: "no-store" });
      if (res.ok) {
        const data = (await res.json()) as SessionStatus;
        setSession(data);
      }
    } catch {
      // keep existing session state
    }
  }, []);

  // Hydrate workspace from localStorage and handle OAuth callback query params
  useEffect(() => {
    let cancelled = false;

    fetch("/api/auth/session", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: SessionStatus | null) => {
        if (!cancelled && data) setSession(data);
      })
      .catch(() => undefined);

    queueMicrotask(() => {
      if (cancelled) return;
      try {
        const saved = window.localStorage.getItem(STORAGE_KEY);
        if (saved) {
          const parsed = JSON.parse(saved) as Partial<PersistedWorkspace>;
          if (parsed.playlist) setPlaylist(parsed.playlist);
          if (parsed.matches) setMatches(parsed.matches);
          if (typeof parsed.demoMode === "boolean") setDemoMode(parsed.demoMode);
          if (parsed.step && parsed.playlist) setStep(parsed.step);
        }
      } catch {
        // ignore corrupted localStorage
      }
      setHydrated(true);

      const params = new URLSearchParams(window.location.search);
      const connected = params.get("connected");
      const authError = params.get("authError");
      if (connected) {
        setToast({
          kind: "success",
          text: `${connected === "spotify" ? "Spotify" : "Google / YouTube"} account connected.`,
        });
        window.history.replaceState({}, "", window.location.pathname);
      } else if (authError) {
        setToast({
          kind: "error",
          text: AUTH_ERROR_MESSAGES[authError] || `Authentication error: ${authError}`,
        });
        window.history.replaceState({}, "", window.location.pathname);
      }
    });

    return () => {
      cancelled = true;
    };
  }, []);

  // Persist workspace state to localStorage so refreshes / quota resets never lose progress
  useEffect(() => {
    if (!hydrated) return;
    try {
      const payload: PersistedWorkspace = { demoMode, step, playlist, matches };
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // ignore storage quota errors on very large playlists
    }
  }, [hydrated, demoMode, step, playlist, matches]);

  // Auto-dismiss toast after 6s
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 6000);
    return () => clearTimeout(timer);
  }, [toast]);

  const handleLoadDemo = async () => {
    try {
      const res = await fetch("/api/demo/playlist", { cache: "no-store" });
      if (!res.ok) throw new Error("Failed");
      const data = (await res.json()) as {
        playlist: SpotifyPlaylistDetail;
        matches: Record<string, TrackMatchState>;
      };
      setDemoMode(true);
      setPlaylist(data.playlist);
      setMatches(data.matches);
      setStep(3); // jump straight to Review so users immediately see the rich matching UI!
      setToast({
        kind: "success",
        text: "Demo playlist loaded with ranked music videos, fallbacks, duplicate & unavailable examples.",
      });
    } catch {
      setToast({ kind: "error", text: "Could not load demo playlist." });
    }
  };

  const handleToggleDemo = async (enabled: boolean) => {
    setDemoMode(enabled);
    if (enabled && (!playlist || playlist.source !== "demo")) {
      await handleLoadDemo();
    } else if (!enabled && playlist?.source === "demo") {
      setPlaylist(null);
      setMatches({});
      setStep(1);
    }
  };

  const handlePlaylistLoaded = (nextPlaylist: SpotifyPlaylistDetail) => {
    setPlaylist(nextPlaylist);
    setDemoMode(nextPlaylist.source === "demo");
    // Initialize match slots cleanly while marking unavailable tracks immediately
    const initial: Record<string, TrackMatchState> = {};
    for (const track of nextPlaylist.tracks) {
      if (track.isUnavailable) {
        initial[track.rowId] = {
          status: "unavailable",
          searchQuery: "",
          selectedVideoId: null,
          selectedCandidate: null,
          alternatives: [],
          skipped: true,
          error: "Removed or unavailable on Spotify.",
        };
      }
    }
    setMatches(initial);
    setToast({
      kind: "success",
      text: `Loaded "${nextPlaylist.name}" (${nextPlaylist.loadedTracks} tracks).`,
    });
  };

  const handleUpdateMatch = useCallback((rowId: string, state: TrackMatchState) => {
    setMatches((prev) => ({ ...prev, [rowId]: state }));
  }, []);

  const handleToggleSkip = (rowId: string, skipped: boolean) => {
    setMatches((prev) => {
      const existing = prev[rowId];
      if (!existing) return prev;
      return { ...prev, [rowId]: { ...existing, skipped } };
    });
  };

  const handleSwapCandidate = (rowId: string, candidate: YouTubeCandidate) => {
    setMatches((prev) => {
      const existing = prev[rowId];
      const oldSelected = existing?.selectedCandidate ?? null;
      const filteredAlts = (existing?.alternatives || []).filter(
        (a) => a.videoId !== candidate.videoId
      );
      const nextAlts =
        oldSelected && oldSelected.videoId !== candidate.videoId
          ? [oldSelected, ...filteredAlts].slice(0, 4)
          : filteredAlts;

      return {
        ...prev,
        [rowId]: {
          status: "matched",
          searchQuery: existing?.searchQuery || "",
          selectedVideoId: candidate.videoId,
          selectedCandidate: candidate,
          alternatives: nextAlts,
          skipped: false,
          fromCache: false,
          matchedAt: new Date().toISOString(),
        },
      };
    });
    setToast({ kind: "success", text: `Updated match to "${candidate.title}".` });
  };

  const handleBulkSkipLowConfidence = () => {
    setMatches((prev) => {
      const next = { ...prev };
      let skippedNow = 0;
      for (const [rowId, m] of Object.entries(next)) {
        if (m.selectedCandidate && m.selectedCandidate.confidence === "low" && !m.skipped) {
          next[rowId] = { ...m, skipped: true };
          skippedNow += 1;
        }
      }
      setToast({
        kind: "success",
        text:
          skippedNow > 0
            ? `Skipped ${skippedNow} low-confidence track${skippedNow === 1 ? "" : "s"}.`
            : "No low-confidence tracks were selected.",
      });
      return next;
    });
  };

  const handleBulkSelectAll = () => {
    setMatches((prev) => {
      const next = { ...prev };
      for (const [rowId, m] of Object.entries(next)) {
        if (m.selectedCandidate) {
          next[rowId] = { ...m, skipped: false };
        }
      }
      return next;
    });
  };

  const handleQuotaUpdate = useCallback((quota: QuotaStatus) => {
    setSession((prev) => (prev ? { ...prev, quota } : prev));
  }, []);

  const handleDisconnect = async (provider: "spotify" | "google") => {
    await fetch(`/api/auth/session?provider=${provider}`, { method: "DELETE" });
    await loadSession();
    setToast({
      kind: "success",
      text: `Disconnected ${provider === "spotify" ? "Spotify" : "Google / YouTube"}.`,
    });
  };

  const handleClearCache = async () => {
    const res = await fetch("/api/youtube/quota", { method: "DELETE" });
    if (res.ok) {
      const data = await res.json();
      setSession((prev) => (prev ? { ...prev, cacheEntries: 0 } : prev));
      setToast({
        kind: "success",
        text: `Cleared ${data.removed ?? 0} cached track match${data.removed === 1 ? "" : "es"}.`,
      });
    }
  };

  const handleResetWorkspace = () => {
    setStep(1);
  };

  const handleStartOver = () => {
    setPlaylist(null);
    setMatches({});
    setDemoMode(false);
    setStep(1);
    try {
      window.localStorage.removeItem(STORAGE_KEY);
    } catch {
      // ignore
    }
  };

  const hasAnyMatches = Object.values(matches).some((m) => Boolean(m.selectedCandidate));

  const canAccessStep = (target: WorkflowStep): boolean => {
    if (target === 1) return true;
    if (!playlist) return false;
    if (target === 2) return true;
    if (target === 3) return hasAnyMatches || playlist.source === "demo";
    if (target === 4) return hasAnyMatches;
    return false;
  };

  return (
    <div className="flex min-h-screen flex-col">
      <Header
        session={session}
        demoMode={demoMode}
        onToggleDemo={handleToggleDemo}
        onClearCache={handleClearCache}
        onResetWorkspace={handleResetWorkspace}
      />

      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-8 sm:px-6 lg:px-8">
        {/* Toast notification */}
        {toast && (
          <div
            role="status"
            className={`mb-6 flex items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-xs font-medium shadow-sm ${
              toast.kind === "success"
                ? "border-green-200 bg-[var(--spotify-soft)] text-[var(--spotify)]"
                : "border-red-200 bg-[var(--youtube-soft)] text-[var(--youtube)]"
            }`}
          >
            <span className="flex items-center gap-2">
              {toast.kind === "success" ? (
                <CheckCircle2 className="h-4 w-4 shrink-0" />
              ) : (
                <AlertCircle className="h-4 w-4 shrink-0" />
              )}
              {toast.text}
            </span>
            <button
              type="button"
              onClick={() => setToast(null)}
              aria-label="Dismiss message"
              className="rounded-lg p-1 opacity-70 hover:opacity-100"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        <StepIndicator
          currentStep={step}
          canAccessStep={canAccessStep}
          onSelectStep={(s) => setStep(s)}
        />

        {step === 1 && (
          <ConnectImportStep
            session={session}
            demoMode={demoMode}
            playlist={playlist}
            onPlaylistLoaded={handlePlaylistLoaded}
            onLoadDemo={handleLoadDemo}
            onDisconnect={handleDisconnect}
            onContinue={() => setStep(playlist?.source === "demo" ? 3 : 2)}
          />
        )}

        {step === 2 && playlist && (
          <MatchStep
            playlist={playlist}
            matches={matches}
            session={session}
            demoMode={demoMode}
            onUpdateMatch={handleUpdateMatch}
            onQuotaUpdate={handleQuotaUpdate}
            onContinueToReview={() => setStep(3)}
            onBack={() => setStep(1)}
          />
        )}

        {step === 3 && playlist && (
          <ReviewStep
            playlist={playlist}
            matches={matches}
            demoMode={demoMode}
            onToggleSkip={handleToggleSkip}
            onSwapCandidate={handleSwapCandidate}
            onBulkSkipLowConfidence={handleBulkSkipLowConfidence}
            onBulkSelectAll={handleBulkSelectAll}
            onQuotaUpdate={handleQuotaUpdate}
            onContinueToExport={() => setStep(4)}
            onBack={() => setStep(2)}
          />
        )}

        {step === 4 && playlist && (
          <ExportStep
            playlist={playlist}
            matches={matches}
            session={session}
            demoMode={demoMode}
            onQuotaUpdate={handleQuotaUpdate}
            onBack={() => setStep(3)}
            onStartOver={handleStartOver}
          />
        )}
      </main>

      <footer className="border-t border-[var(--border)] py-6 text-center text-xs text-[var(--ink-tertiary)]">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          Soundreel keeps OAuth secrets server-side and caches Spotify-to-YouTube matches to protect
          your daily YouTube Data API v3 quota.
        </div>
      </footer>
    </div>
  );
}
