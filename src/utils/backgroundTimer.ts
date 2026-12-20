import { WebsiteCampaign } from '../types';

export interface BackgroundSurfCredit {
  visitId: string;
  siteId: string;
  siteTitle: string;
  siteUrl: string;
  earnedPoints: number;
  pointsCost: number;
  durationSec: number;
  httpStatus: number;
  latencyMs: number;
  completedAt: number;
  mode: 'background' | 'agent';
}

export interface ServerSurfSessionSnapshot {
  sessionId: string;
  userId: string;
  mode: 'background' | 'agent';
  agentLabel: string | null;
  isRunning: boolean;
  currentIdx: number;
  currentSite: {
    id: string;
    title: string;
    url: string;
    durationSec: number;
    pointsCostPerVisit: number;
  } | null;
  remainingSec: number;
  targetDurationSec: number;
  siteEndsAt: number;
  totalHitsCompleted: number;
  totalPointsEarned: number;
  pendingCreditsCount: number;
  pendingCredits: BackgroundSurfCredit[];
  recentVisits: BackgroundSurfCredit[];
  queueLength: number;
  serverTime: number;
}

/**
 * Creates a lightweight inline Web Worker ticker that resists main-thread
 * background tab throttling in Chrome/Edge/Safari/Firefox.
 * Falls back gracefully to window.setInterval if Blob Workers are restricted.
 */
export function createUnthrottledTicker(onTick: (now: number) => void, intervalMs = 1000): () => void {
  if (typeof window === 'undefined') return () => {};

  let worker: Worker | null = null;
  let blobUrl: string | null = null;
  let fallbackTimer: number | null = null;

  try {
    const workerSource = `
      let timerId = null;
      self.onmessage = function(e) {
        if (e.data && e.data.cmd === 'start') {
          if (timerId) clearInterval(timerId);
          timerId = setInterval(function() {
            self.postMessage({ now: Date.now() });
          }, e.data.intervalMs || 1000);
        } else if (e.data && e.data.cmd === 'stop') {
          if (timerId) clearInterval(timerId);
          timerId = null;
        }
      };
    `;
    const blob = new Blob([workerSource], { type: 'application/javascript' });
    blobUrl = URL.createObjectURL(blob);
    worker = new Worker(blobUrl);
    worker.onmessage = (event: MessageEvent<{ now?: number }>) => {
      onTick(event.data?.now ?? Date.now());
    };
    worker.postMessage({ cmd: 'start', intervalMs });
  } catch {
    fallbackTimer = window.setInterval(() => onTick(Date.now()), intervalMs);
  }

  return () => {
    if (worker) {
      try {
        worker.postMessage({ cmd: 'stop' });
        worker.terminate();
      } catch {
        // ignore cleanup error
      }
      worker = null;
    }
    if (blobUrl) {
      URL.revokeObjectURL(blobUrl);
      blobUrl = null;
    }
    if (fallbackTimer !== null) {
      window.clearInterval(fallbackTimer);
      fallbackTimer = null;
    }
  };
}

/**
 * Optional Screen Wake Lock helper so mobile/desktop browsers don't sleep
 * while an active browsing session is open. Fails silently when unsupported.
 */
export async function requestOptionalWakeLock(): Promise<(() => void) | null> {
  if (typeof navigator === 'undefined') return null;
  const nav = navigator as Navigator & {
    wakeLock?: {
      request: (type: 'screen') => Promise<{ release: () => Promise<void> }>;
    };
  };
  if (!nav.wakeLock) return null;
  try {
    const sentinel = await nav.wakeLock.request('screen');
    return () => {
      sentinel.release().catch(() => {});
    };
  } catch {
    return null;
  }
}

export async function startServerSurfSession(params: {
  userId: string;
  mode: 'background' | 'agent';
  agentLabel?: string;
  surfRatio: number;
  sites: WebsiteCampaign[];
  currentIdx: number;
  remainingSec?: number;
}): Promise<ServerSurfSessionSnapshot | null> {
  try {
    const res = await fetch('/api/surf-session/start', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        userId: params.userId,
        mode: params.mode,
        agentLabel: params.agentLabel,
        surfRatio: params.surfRatio,
        currentIdx: params.currentIdx,
        remainingSec: params.remainingSec,
        sites: params.sites.map((s) => ({
          id: s.id,
          title: s.title,
          url: s.url,
          durationSec: s.durationSec,
          pointsCostPerVisit: s.pointsCostPerVisit,
        })),
      }),
    });
    if (!res.ok) return null;
    const data = await res.json();
    return data?.ok && data.session ? (data.session as ServerSurfSessionSnapshot) : null;
  } catch {
    return null;
  }
}

export async function fetchServerSurfStatus(
  userId: string
): Promise<ServerSurfSessionSnapshot | null> {
  try {
    const res = await fetch(`/api/surf-session/status?userId=${encodeURIComponent(userId)}`, {
      method: 'GET',
      cache: 'no-store',
    });
    if (!res.ok) return null;
    const data = await res.json();
    return data?.ok && data.session ? (data.session as ServerSurfSessionSnapshot) : null;
  } catch {
    return null;
  }
}

export async function claimServerSurfCredits(
  userId: string,
  upToVisitId?: string
): Promise<{ claimed: BackgroundSurfCredit[]; session: ServerSurfSessionSnapshot | null }> {
  try {
    const res = await fetch('/api/surf-session/claim', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId, upToVisitId }),
    });
    if (!res.ok) return { claimed: [], session: null };
    const data = await res.json();
    return {
      claimed: Array.isArray(data?.claimed) ? (data.claimed as BackgroundSurfCredit[]) : [],
      session: data?.session ? (data.session as ServerSurfSessionSnapshot) : null,
    };
  } catch {
    return { claimed: [], session: null };
  }
}

export async function skipServerSurfSite(
  userId: string
): Promise<ServerSurfSessionSnapshot | null> {
  try {
    const res = await fetch('/api/surf-session/skip', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId }),
    });
    if (!res.ok) return null;
    const data = await res.json();
    return data?.ok && data.session ? (data.session as ServerSurfSessionSnapshot) : null;
  } catch {
    return null;
  }
}

export async function stopServerSurfSession(userId: string): Promise<void> {
  try {
    await fetch('/api/surf-session/stop', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId }),
    });
  } catch {
    // ignore offline errors
  }
}
