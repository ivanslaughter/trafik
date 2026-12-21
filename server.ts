import express from 'express';
import dns from 'node:dns/promises';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { createServer as createViteServer } from 'vite';

/** Minimal standard PKZIP archive builder (Deflate + CRC32) for dynamic extension downloads */
function buildZipBuffer(entries: Array<{ name: string; data: Buffer }>): Buffer {
  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBuf = Buffer.from(entry.name.replace(/^\/+/, ''), 'utf8');
    const crc = (zlib.crc32(entry.data) >>> 0);
    const compressed = zlib.deflateRawSync(entry.data, { level: 6 });

    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0); // Local file header signature
    localHeader.writeUInt16LE(20, 4); // Version needed (2.0)
    localHeader.writeUInt16LE(0, 6); // Flags
    localHeader.writeUInt16LE(8, 8); // Compression method: Deflate
    localHeader.writeUInt16LE(0, 10); // Mod time
    localHeader.writeUInt16LE(0, 12); // Mod date
    localHeader.writeUInt32LE(crc, 14);
    localHeader.writeUInt32LE(compressed.length, 18);
    localHeader.writeUInt32LE(entry.data.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28); // Extra length

    const localRecord = Buffer.concat([localHeader, nameBuf, compressed]);
    localParts.push(localRecord);

    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0); // Central directory signature
    centralHeader.writeUInt16LE(20, 4); // Version made by
    centralHeader.writeUInt16LE(20, 6); // Version needed
    centralHeader.writeUInt16LE(0, 8); // Flags
    centralHeader.writeUInt16LE(8, 10); // Deflate
    centralHeader.writeUInt16LE(0, 12); // Mod time
    centralHeader.writeUInt16LE(0, 14); // Mod date
    centralHeader.writeUInt32LE(crc, 16);
    centralHeader.writeUInt32LE(compressed.length, 20);
    centralHeader.writeUInt32LE(entry.data.length, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30); // Extra length
    centralHeader.writeUInt16LE(0, 32); // Comment length
    centralHeader.writeUInt16LE(0, 34); // Disk start
    centralHeader.writeUInt16LE(0, 36); // Internal attrs
    centralHeader.writeUInt32LE(0, 38); // External attrs
    centralHeader.writeUInt32LE(offset, 42); // Offset of local header

    centralParts.push(Buffer.concat([centralHeader, nameBuf]));
    offset += localRecord.length;
  }

  const centralDir = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0); // End of central directory signature
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralDir.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, centralDir, eocd]);
}

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function isPrivateOrReservedIpv4(ip: string): boolean {
  const parts = ip.split('.').map(Number);
  if (parts.length !== 4 || parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) {
    return true;
  }
  const [a, b] = parts;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
  if (a === 169 && b === 254) return true; // Link-local / Cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a >= 224) return true; // Multicast / reserved
  return false;
}

function isPrivateOrReservedIp(ip: string): boolean {
  if (net.isIPv4(ip)) {
    return isPrivateOrReservedIpv4(ip);
  }
  if (net.isIPv6(ip)) {
    const lower = ip.toLowerCase();
    if (lower === '::1' || lower === '::') return true;
    if (lower.startsWith('fc') || lower.startsWith('fd') || lower.startsWith('fe80:')) return true;
    if (lower.startsWith('::ffff:')) {
      return isPrivateOrReservedIpv4(lower.replace('::ffff:', ''));
    }
    return false;
  }
  return true;
}

async function resolveAndVerifyPublicHost(hostname: string): Promise<{ ok: boolean; error?: string }> {
  try {
    const records = await dns.lookup(hostname, { all: true });
    if (!records || records.length === 0) {
      return { ok: false, error: `Domain "${hostname}" tidak memiliki catatan DNS aktif.` };
    }
    for (const rec of records) {
      if (isPrivateOrReservedIp(rec.address)) {
        return {
          ok: false,
          error: `Domain "${hostname}" mengarah ke alamat IP privat/lokal dan tidak diperbolehkan.`,
        };
      }
    }
    return { ok: true };
  } catch (err: unknown) {
    const code = (err as NodeJS.ErrnoException)?.code;
    if (code === 'ENOTFOUND' || code === 'EAI_AGAIN') {
      return {
        ok: false,
        error: `Domain "${hostname}" tidak ditemukan di DNS (NXDOMAIN). Pastikan domain sudah aktif.`,
      };
    }
    return {
      ok: false,
      error: `Gagal menyelesaikan DNS untuk "${hostname}".`,
    };
  }
}

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT) || 3000;

  app.use(express.json({ limit: '64kb' }));

  // Server-side HTTP HEAD URL verification API (bypasses browser CORS to read exact HTTP 200 OK status)
  app.post('/api/websites/head-check', async (req, res) => {
    const rawUrl = typeof req.body?.url === 'string' ? req.body.url.trim() : '';

    if (!rawUrl || !/^https?:\/\//i.test(rawUrl)) {
      res.status(400).json({
        ok200: false,
        reachable: false,
        statusCode: 0,
        statusText: 'Bad Request',
        method: 'HEAD',
        message: 'URL harus diawali dengan http:// atau https://.',
      });
      return;
    }

    let parsed: URL;
    try {
      parsed = new URL(rawUrl);
    } catch {
      res.status(400).json({
        ok200: false,
        reachable: false,
        statusCode: 0,
        statusText: 'Invalid URL',
        method: 'HEAD',
        message: 'Format URL tidak valid.',
      });
      return;
    }

    const hostname = parsed.hostname.toLowerCase().replace(/\.$/, '');
    if (
      !hostname ||
      hostname === 'localhost' ||
      net.isIP(hostname) !== 0 ||
      hostname.endsWith('.local') ||
      hostname.endsWith('.internal')
    ) {
      res.status(400).json({
        ok200: false,
        reachable: false,
        statusCode: 0,
        statusText: 'Forbidden Host',
        method: 'HEAD',
        message: 'Domain lokal atau alamat IP langsung tidak diperbolehkan.',
      });
      return;
    }

    const dnsCheck = await resolveAndVerifyPublicHost(hostname);
    if (!dnsCheck.ok) {
      res.status(200).json({
        ok200: false,
        reachable: false,
        statusCode: 0,
        statusText: 'DNS Error',
        method: 'HEAD',
        message: dnsCheck.error,
      });
      return;
    }

    const controller = new AbortController();
    const timeoutMs = 8000;
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const startedAt = performance.now();

    try {
      const headers = {
        'User-Agent': 'TrafikIndonesia-URLValidator/1.0 (+https://trafik.velocity.web.id)',
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      };

      let usedMethod: 'HEAD' | 'HEAD->GET' = 'HEAD';
      let response = await fetch(parsed.href, {
        method: 'HEAD',
        redirect: 'follow',
        headers,
        signal: controller.signal,
      });

      // Some servers/CDNs reject HEAD with 405 Method Not Allowed or 501 Not Implemented
      if (response.status === 405 || response.status === 501) {
        usedMethod = 'HEAD->GET';
        response = await fetch(parsed.href, {
          method: 'GET',
          redirect: 'follow',
          headers,
          signal: controller.signal,
        });
        // Cancel body stream immediately so we don't download full page payload
        if (response.body) {
          await response.body.cancel().catch(() => {});
        }
      }

      const latencyMs = Math.max(1, Math.round(performance.now() - startedAt));
      const statusCode = response.status;
      const statusText = response.statusText || (statusCode === 200 ? 'OK' : '');
      const ok200 = statusCode === 200;

      res.status(200).json({
        ok200,
        reachable: true,
        statusCode,
        statusText,
        method: usedMethod,
        latencyMs,
        finalUrl: response.url || parsed.href,
        message: ok200
          ? `Server merespons HTTP 200 OK via ${usedMethod} (${latencyMs} ms).`
          : `Server merespons HTTP ${statusCode}${statusText ? ` ${statusText}` : ''} — hanya domain dengan status 200 OK yang dapat didaftarkan.`,
      });
    } catch (err: unknown) {
      const isTimeout = err instanceof DOMException && err.name === 'AbortError';
      res.status(200).json({
        ok200: false,
        reachable: false,
        statusCode: 0,
        statusText: isTimeout ? 'Timeout' : 'Network Error',
        method: 'HEAD',
        message: isTimeout
          ? `Permintaan HEAD ke "${hostname}" melebihi batas waktu (${timeoutMs / 1000} detik).`
          : `Gagal menghubungi "${hostname}" melalui permintaan HEAD. Pastikan server aktif dan SSL valid.`,
      });
    } finally {
      clearTimeout(timer);
    }
  });

  // =========================================================================
  // Persistent Server-Side Background Surf Session Runner & AI Agent Bridge
  // Keeps sessions running even when the user switches tabs, minimizes, or
  // closes the browser, and allows companion AI agents (e.g. AntiGravity) to
  // accompany, inspect, and control sessions cleanly via HTTP.
  // =========================================================================
  interface ServerSurfSite {
    id: string;
    title: string;
    url: string;
    durationSec: number;
    pointsCostPerVisit: number;
  }

  interface ServerSurfCredit {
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

  interface ServerSurfSession {
    sessionId: string;
    userId: string;
    mode: 'background' | 'agent';
    agentLabel?: string;
    surfRatio: number;
    isRunning: boolean;
    sites: ServerSurfSite[];
    currentIdx: number;
    siteStartedAt: number;
    siteEndsAt: number;
    createdAt: number;
    lastUpdatedAt: number;
    totalHitsCompleted: number;
    totalPointsEarned: number;
    pendingCredits: ServerSurfCredit[];
    recentVisits: ServerSurfCredit[];
    inFlightProbe?: boolean;
  }

  const surfSessions = new Map<string, ServerSurfSession>();
  let visitCounter = 0;

  async function probeSiteSafe(rawUrl: string): Promise<{ httpStatus: number; latencyMs: number }> {
    const startedAt = performance.now();
    try {
      const parsed = new URL(rawUrl);
      if (!/^https?:$/i.test(parsed.protocol)) {
        return { httpStatus: 0, latencyMs: 0 };
      }
      const hostname = parsed.hostname.toLowerCase().replace(/\.$/, '');
      if (
        !hostname ||
        hostname === 'localhost' ||
        net.isIP(hostname) !== 0 ||
        hostname.endsWith('.local') ||
        hostname.endsWith('.internal')
      ) {
        return { httpStatus: 0, latencyMs: 0 };
      }
      const dnsCheck = await resolveAndVerifyPublicHost(hostname);
      if (!dnsCheck.ok) {
        return { httpStatus: 0, latencyMs: Math.round(performance.now() - startedAt) };
      }

      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 4500);
      try {
        let resp = await fetch(parsed.href, {
          method: 'HEAD',
          redirect: 'follow',
          headers: {
            'User-Agent': 'TrafikIndonesia-BackgroundRunner/1.0 (+https://trafik.velocity.web.id)',
          },
          signal: controller.signal,
        });
        if (resp.status === 405 || resp.status === 501) {
          resp = await fetch(parsed.href, {
            method: 'GET',
            redirect: 'follow',
            headers: {
              'User-Agent': 'TrafikIndonesia-BackgroundRunner/1.0 (+https://trafik.velocity.web.id)',
            },
            signal: controller.signal,
          });
          if (resp.body) {
            await resp.body.cancel().catch(() => {});
          }
        }
        return {
          httpStatus: resp.status,
          latencyMs: Math.max(1, Math.round(performance.now() - startedAt)),
        };
      } finally {
        clearTimeout(timeout);
      }
    } catch {
      return { httpStatus: 0, latencyMs: Math.max(1, Math.round(performance.now() - startedAt)) };
    }
  }

  async function advanceSessionIfDue(session: ServerSurfSession): Promise<void> {
    if (!session.isRunning || session.sites.length === 0 || session.inFlightProbe) return;

    const now = Date.now();
    if (now < session.siteEndsAt) return;

    session.inFlightProbe = true;
    try {
      // Catch up at most 5 overdue cycles per tick to avoid runaway loops after host sleep
      let steps = 0;
      while (session.isRunning && session.sites.length > 0 && Date.now() >= session.siteEndsAt && steps < 5) {
        steps += 1;
        const safeIdx = session.currentIdx % session.sites.length;
        const completedSite = session.sites[safeIdx];
        const probe = await probeSiteSafe(completedSite.url);

        const earned = Number((completedSite.pointsCostPerVisit * session.surfRatio).toFixed(2));
        visitCounter += 1;
        const credit: ServerSurfCredit = {
          visitId: `bgv_${Date.now()}_${visitCounter}`,
          siteId: completedSite.id,
          siteTitle: completedSite.title,
          siteUrl: completedSite.url,
          earnedPoints: earned,
          pointsCost: completedSite.pointsCostPerVisit,
          durationSec: completedSite.durationSec,
          httpStatus: probe.httpStatus,
          latencyMs: probe.latencyMs,
          completedAt: Date.now(),
          mode: session.mode,
        };

        session.totalHitsCompleted += 1;
        session.totalPointsEarned = Number((session.totalPointsEarned + earned).toFixed(2));
        session.pendingCredits.push(credit);
        if (session.pendingCredits.length > 200) {
          session.pendingCredits.shift();
        }
        session.recentVisits.unshift(credit);
        if (session.recentVisits.length > 30) {
          session.recentVisits.pop();
        }

        const nextIdx = (safeIdx + 1) % session.sites.length;
        const nextSite = session.sites[nextIdx];
        const nextStart = Date.now();
        session.currentIdx = nextIdx;
        session.siteStartedAt = nextStart;
        session.siteEndsAt = nextStart + Math.max(5, nextSite.durationSec) * 1000;
        session.lastUpdatedAt = nextStart;
      }
    } finally {
      session.inFlightProbe = false;
    }
  }

  // Server background scheduler ticks every 2 seconds even with zero connected browsers
  setInterval(() => {
    for (const session of surfSessions.values()) {
      if (session.isRunning) {
        void advanceSessionIfDue(session);
      }
    }
  }, 2000);

  function serializeSession(session: ServerSurfSession) {
    const now = Date.now();
    const safeIdx = session.sites.length > 0 ? session.currentIdx % session.sites.length : 0;
    const currentSite = session.sites[safeIdx] ?? null;
    const remainingSec = session.isRunning
      ? Math.max(0, Math.ceil((session.siteEndsAt - now) / 1000))
      : currentSite
      ? currentSite.durationSec
      : 0;

    return {
      sessionId: session.sessionId,
      userId: session.userId,
      mode: session.mode,
      agentLabel: session.agentLabel || null,
      isRunning: session.isRunning,
      currentIdx: safeIdx,
      currentSite,
      remainingSec,
      targetDurationSec: currentSite?.durationSec ?? 30,
      siteEndsAt: session.siteEndsAt,
      totalHitsCompleted: session.totalHitsCompleted,
      totalPointsEarned: session.totalPointsEarned,
      pendingCreditsCount: session.pendingCredits.length,
      pendingCredits: session.pendingCredits,
      recentVisits: session.recentVisits.slice(0, 10),
      queueLength: session.sites.length,
      serverTime: now,
    };
  }

  // Allow Chrome & Firefox WebExtensions (chrome-extension://, moz-extension://) to call surf endpoints
  app.use(['/api/surf-session', '/api/agent'], (req, res, next) => {
    const origin = req.headers.origin;
    if (
      origin &&
      (origin.startsWith('chrome-extension://') ||
        origin.startsWith('moz-extension://') ||
        origin.startsWith('http://localhost') ||
        origin.startsWith('https://'))
    ) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    }
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  app.post('/api/surf-session/start', async (req, res) => {
    const userId = typeof req.body?.userId === 'string' && req.body.userId.trim()
      ? req.body.userId.trim().slice(0, 64)
      : 'default_user';
    const mode: 'background' | 'agent' = req.body?.mode === 'agent' ? 'agent' : 'background';
    const agentLabel =
      typeof req.body?.agentLabel === 'string' ? req.body.agentLabel.trim().slice(0, 80) : undefined;
    const rawRatio = Number(req.body?.surfRatio);
    const surfRatio = Number.isFinite(rawRatio) && rawRatio > 0 && rawRatio <= 2 ? rawRatio : 0.7;
    const rawSites = Array.isArray(req.body?.sites) ? req.body.sites : [];

    const sites: ServerSurfSite[] = rawSites
      .slice(0, 100)
      .filter(
        (s: unknown): s is Record<string, unknown> =>
          Boolean(s && typeof s === 'object' && typeof (s as Record<string, unknown>).url === 'string')
      )
      .map((s: Record<string, unknown>, idx: number) => ({
        id: typeof s.id === 'string' && s.id ? s.id.slice(0, 64) : `site_${idx}`,
        title: typeof s.title === 'string' && s.title ? s.title.slice(0, 140) : 'Untitled Site',
        url: String(s.url).trim(),
        durationSec: Math.max(5, Math.min(180, Number(s.durationSec) || 30)),
        pointsCostPerVisit: Math.max(0.1, Math.min(50, Number(s.pointsCostPerVisit) || 1)),
      }));

    if (sites.length === 0) {
      res.status(400).json({ ok: false, message: 'Antrean situs kosong.' });
      return;
    }

    const requestedIdx = Number.isInteger(req.body?.currentIdx)
      ? Math.max(0, Number(req.body.currentIdx)) % sites.length
      : 0;
    const requestedRemaining = Number(req.body?.remainingSec);

    const existing = surfSessions.get(userId);
    const now = Date.now();

    if (existing) {
      await advanceSessionIfDue(existing);
      const wasRunning = existing.isRunning;
      existing.sites = sites;
      existing.mode = mode;
      existing.agentLabel = agentLabel || existing.agentLabel;
      existing.surfRatio = surfRatio;
      existing.isRunning = true;
      existing.lastUpdatedAt = now;

      if (!wasRunning) {
        existing.currentIdx = requestedIdx;
        const activeSite = sites[requestedIdx];
        const durSec =
          Number.isFinite(requestedRemaining) && requestedRemaining >= 3 && requestedRemaining <= activeSite.durationSec
            ? requestedRemaining
            : activeSite.durationSec;
        existing.siteStartedAt = now;
        existing.siteEndsAt = now + durSec * 1000;
      }

      res.status(200).json({ ok: true, session: serializeSession(existing) });
      return;
    }

    const activeSite = sites[requestedIdx];
    const initialDur =
      Number.isFinite(requestedRemaining) && requestedRemaining >= 3 && requestedRemaining <= activeSite.durationSec
        ? requestedRemaining
        : activeSite.durationSec;

    const created: ServerSurfSession = {
      sessionId: `bgs_${Math.random().toString(36).slice(2, 10)}`,
      userId,
      mode,
      agentLabel,
      surfRatio,
      isRunning: true,
      sites,
      currentIdx: requestedIdx,
      siteStartedAt: now,
      siteEndsAt: now + initialDur * 1000,
      createdAt: now,
      lastUpdatedAt: now,
      totalHitsCompleted: 0,
      totalPointsEarned: 0,
      pendingCredits: [],
      recentVisits: [],
    };

    surfSessions.set(userId, created);
    res.status(200).json({ ok: true, session: serializeSession(created) });
  });

  app.get('/api/surf-session/status', async (req, res) => {
    const userId =
      typeof req.query.userId === 'string' && req.query.userId.trim()
        ? req.query.userId.trim().slice(0, 64)
        : 'default_user';

    const session = surfSessions.get(userId);
    if (!session) {
      res.status(200).json({ ok: true, active: false, session: null, serverTime: Date.now() });
      return;
    }

    await advanceSessionIfDue(session);
    res.status(200).json({ ok: true, active: true, session: serializeSession(session) });
  });

  app.post('/api/surf-session/claim', (req, res) => {
    const userId =
      typeof req.body?.userId === 'string' && req.body.userId.trim()
        ? req.body.userId.trim().slice(0, 64)
        : 'default_user';
    const upToVisitId = typeof req.body?.upToVisitId === 'string' ? req.body.upToVisitId : '';

    const session = surfSessions.get(userId);
    if (!session) {
      res.status(200).json({ ok: true, claimed: [] });
      return;
    }

    let claimed: ServerSurfCredit[] = [];
    if (upToVisitId) {
      const idx = session.pendingCredits.findIndex((c) => c.visitId === upToVisitId);
      if (idx >= 0) {
        claimed = session.pendingCredits.splice(0, idx + 1);
      }
    } else {
      claimed = session.pendingCredits.splice(0, session.pendingCredits.length);
    }

    res.status(200).json({
      ok: true,
      claimed,
      session: serializeSession(session),
    });
  });

  app.post('/api/surf-session/skip', (req, res) => {
    const userId =
      typeof req.body?.userId === 'string' && req.body.userId.trim()
        ? req.body.userId.trim().slice(0, 64)
        : 'default_user';

    const session = surfSessions.get(userId);
    if (!session || session.sites.length === 0) {
      res.status(404).json({ ok: false, message: 'Sesi latar belakang tidak ditemukan.' });
      return;
    }

    const now = Date.now();
    session.currentIdx = (session.currentIdx + 1) % session.sites.length;
    const nextSite = session.sites[session.currentIdx];
    session.siteStartedAt = now;
    session.siteEndsAt = now + Math.max(5, nextSite.durationSec) * 1000;
    session.lastUpdatedAt = now;

    res.status(200).json({ ok: true, session: serializeSession(session) });
  });

  app.post('/api/surf-session/stop', (req, res) => {
    const userId =
      typeof req.body?.userId === 'string' && req.body.userId.trim()
        ? req.body.userId.trim().slice(0, 64)
        : 'default_user';

    const session = surfSessions.get(userId);
    if (!session) {
      res.status(200).json({ ok: true, stopped: true });
      return;
    }

    session.isRunning = false;
    session.lastUpdatedAt = Date.now();
    res.status(200).json({ ok: true, stopped: true, session: serializeSession(session) });
  });

  // Extension queue fetch endpoint (returns user's active approved queue)
  app.get('/api/surf-session/queue', (req, res) => {
    const userId =
      typeof req.query.userId === 'string' && req.query.userId.trim()
        ? req.query.userId.trim().slice(0, 64)
        : 'default_user';

    const session = surfSessions.get(userId);
    res.status(200).json({
      ok: true,
      userId,
      surfRatio: session?.surfRatio ?? 0.7,
      sites: session?.sites ?? [],
      serverTime: Date.now(),
    });
  });

  // Extension real-browser visit completion credit endpoint
  app.post('/api/surf-session/extension-complete', (req, res) => {
    const userId =
      typeof req.body?.userId === 'string' && req.body.userId.trim()
        ? req.body.userId.trim().slice(0, 64)
        : 'default_user';
    const siteId = typeof req.body?.siteId === 'string' ? req.body.siteId.slice(0, 64) : '';
    const siteTitle =
      typeof req.body?.siteTitle === 'string' ? req.body.siteTitle.slice(0, 140) : 'Website';
    const siteUrl = typeof req.body?.siteUrl === 'string' ? req.body.siteUrl.slice(0, 500) : '';
    const durationSec = Math.max(5, Math.min(180, Number(req.body?.durationSec) || 30));
    const pointsCost = Math.max(0.1, Math.min(50, Number(req.body?.pointsCostPerVisit) || 1));
    const rawRatio = Number(req.body?.surfRatio);
    const surfRatio = Number.isFinite(rawRatio) && rawRatio > 0 && rawRatio <= 2 ? rawRatio : 0.7;

    if (!siteId || !/^https?:\/\//i.test(siteUrl)) {
      res.status(400).json({ ok: false, message: 'Data kunjungan ekstensi tidak valid.' });
      return;
    }

    const now = Date.now();
    let session = surfSessions.get(userId);
    if (!session) {
      session = {
        sessionId: `ext_${Math.random().toString(36).slice(2, 10)}`,
        userId,
        mode: 'background',
        agentLabel: 'Browser Extension',
        surfRatio,
        isRunning: false,
        sites: [],
        currentIdx: 0,
        siteStartedAt: now,
        siteEndsAt: now,
        createdAt: now,
        lastUpdatedAt: now,
        totalHitsCompleted: 0,
        totalPointsEarned: 0,
        pendingCredits: [],
        recentVisits: [],
      };
      surfSessions.set(userId, session);
    }

    const earned = Number((pointsCost * surfRatio).toFixed(2));
    visitCounter += 1;
    const credit: ServerSurfCredit = {
      visitId: `extv_${now}_${visitCounter}`,
      siteId,
      siteTitle,
      siteUrl,
      earnedPoints: earned,
      pointsCost,
      durationSec,
      httpStatus: 200,
      latencyMs: 1,
      completedAt: now,
      mode: 'background',
    };

    session.totalHitsCompleted += 1;
    session.totalPointsEarned = Number((session.totalPointsEarned + earned).toFixed(2));
    session.pendingCredits.push(credit);
    if (session.pendingCredits.length > 200) session.pendingCredits.shift();
    session.recentVisits.unshift(credit);
    if (session.recentVisits.length > 30) session.recentVisits.pop();
    session.lastUpdatedAt = now;

    res.status(200).json({
      ok: true,
      credited: credit,
      totalHitsCompleted: session.totalHitsCompleted,
      totalPointsEarned: session.totalPointsEarned,
    });
  });

  // Dynamic ZIP download for Chrome/Edge/Brave (MV3) and Firefox (MV3) Companion Extension
  app.get('/api/extension/download', (req, res) => {
    const browserTarget = req.query.browser === 'firefox' ? 'firefox' : 'chrome';
    const extDir = path.resolve(__dirname, 'extension');

    const manifestSource =
      browserTarget === 'firefox' ? 'manifest.firefox.json' : 'manifest.json';

    const fileMap: Array<{ src: string; dest: string }> = [
      { src: manifestSource, dest: 'manifest.json' },
      { src: 'background.js', dest: 'background.js' },
      { src: 'content-bridge.js', dest: 'content-bridge.js' },
      { src: 'popup.html', dest: 'popup.html' },
      { src: 'popup.css', dest: 'popup.css' },
      { src: 'popup.js', dest: 'popup.js' },
      { src: 'README.txt', dest: 'README.txt' },
      { src: 'icons/icon-16.png', dest: 'icons/icon-16.png' },
      { src: 'icons/icon-48.png', dest: 'icons/icon-48.png' },
      { src: 'icons/icon-128.png', dest: 'icons/icon-128.png' },
    ];

    try {
      const entries = fileMap.map((item) => ({
        name: `trafik-companion-${browserTarget}/${item.dest}`,
        data: fs.readFileSync(path.join(extDir, item.src)),
      }));
      const zipBuffer = buildZipBuffer(entries);
      res.setHeader('Content-Type', 'application/zip');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="trafik-companion-${browserTarget}.zip"`
      );
      res.setHeader('Content-Length', String(zipBuffer.length));
      res.status(200).send(zipBuffer);
    } catch {
      res.status(500).json({ ok: false, message: 'Gagal mengemas file ekstensi.' });
    }
  });

  // Machine-readable companion manifest for external AI agents (e.g., AntiGravity)
  app.get('/api/agent/manifest', (_req, res) => {
    res.status(200).json({
      app: 'Trafik Indonesia',
      agentCompanionReady: true,
      supportedAgents: ['AntiGravity', 'Browser Automation Agents', 'HTTP Tool Agents'],
      endpoints: {
        startSession: { method: 'POST', path: '/api/surf-session/start' },
        sessionStatus: { method: 'GET', path: '/api/surf-session/status?userId=<id>' },
        queue: { method: 'GET', path: '/api/surf-session/queue?userId=<id>' },
        extensionComplete: { method: 'POST', path: '/api/surf-session/extension-complete' },
        claimCredits: { method: 'POST', path: '/api/surf-session/claim' },
        skipSite: { method: 'POST', path: '/api/surf-session/skip' },
        stopSession: { method: 'POST', path: '/api/surf-session/stop' },
        verifyUrlHead: { method: 'POST', path: '/api/websites/head-check' },
        extensionDownloadChrome: { method: 'GET', path: '/api/extension/download?browser=chrome' },
        extensionDownloadFirefox: { method: 'GET', path: '/api/extension/download?browser=firefox' },
      },
      browserBridge: 'window.__TRAFIK_AGENT__',
      activeBackgroundSessions: Array.from(surfSessions.values()).filter((s) => s.isRunning).length,
      serverTime: Date.now(),
    });
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Trafik dev/API server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();

