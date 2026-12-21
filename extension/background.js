/* global chrome, browser */
/**
 * Trafik Companion — Cross-Browser MV3 Background Worker (Chrome, Edge, Brave, Firefox)
 *
 * Key architecture:
 * - Uses chrome.alarms + wall-clock timestamps so rotation survives MV3 Service Worker sleep.
 * - Opens ONE dedicated muted background tab (never steals focus) for true JS/GA4 execution.
 * - Applies declarativeNetRequest session rules scoped STRICTLY to the surf tab ID to block
 *   Google AdSense & ad-network domains while keeping Google Analytics (GA4) allowed.
 * - Reports completed visits directly back to the Trafik backend API so points credit automatically.
 */

const api = typeof browser !== 'undefined' ? browser : chrome;

const ALARM_ROTATE = 'trafik_rotate_site';
const ALARM_KEEPALIVE = 'trafik_keepalive_tick';
const STORAGE_KEY = 'trafik_companion_state_v1';

// Ad-network domains blocked ONLY inside the dedicated Trafik surf tab (GA4 stays allowed)
const ADSENSE_SHIELD_DOMAINS = [
  'googlesyndication.com',
  'pagead2.googlesyndication.com',
  'googleadservices.com',
  'doubleclick.net',
  'adservice.google.com',
  'adservice.google.co.id',
  'tpc.googlesyndication.com',
  'adnxs.com',
  'taboola.com',
  'outbrain.com',
  'mgid.com',
  'popads.net',
];

const DEFAULT_STATE = {
  serverUrl: '',
  userId: 'default_user',
  surfRatio: 0.7,
  isRunning: false,
  surfTabId: null,
  currentIdx: 0,
  siteStartedAt: 0,
  siteEndsAt: 0,
  targetDurationSec: 30,
  queue: [],
  adShieldEnabled: true,
  randomizeTimer: true,
  muteSurfTab: true,
  sessionHits: 0,
  sessionPoints: 0,
  lastCompletedTitle: '',
  lastSyncAt: 0,
  lastError: '',
};

function storageGet(key) {
  return new Promise((resolve) => {
    api.storage.local.get([key], (res) => {
      resolve(res && res[key] ? res[key] : null);
    });
  });
}

function storageSet(obj) {
  return new Promise((resolve) => {
    api.storage.local.set(obj, () => resolve());
  });
}

async function loadState() {
  const saved = await storageGet(STORAGE_KEY);
  return { ...DEFAULT_STATE, ...(saved || {}) };
}

async function saveState(patch) {
  const current = await loadState();
  const next = { ...current, ...patch };
  await storageSet({ [STORAGE_KEY]: next });
  updateActionBadge(next);
  return next;
}

function updateActionBadge(state) {
  try {
    if (!api.action) return;
    if (state.isRunning) {
      api.action.setBadgeText({ text: 'ON' });
      api.action.setBadgeBackgroundColor({ color: '#10b981' });
    } else {
      api.action.setBadgeText({ text: '' });
    }
  } catch {
    // ignore badge API differences
  }
}

function isSafeHttpUrl(rawUrl) {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function buildExtensionVisitUrl(site) {
  if (!site || !isSafeHttpUrl(site.url)) return '';
  try {
    const parsed = new URL(site.url);
    if (site.utmEnabled !== false) {
      if (!parsed.searchParams.has('utm_source')) {
        parsed.searchParams.set('utm_source', 'trafik_id');
      }
      if (!parsed.searchParams.has('utm_medium')) {
        parsed.searchParams.set('utm_medium', 'extension');
      }
      if (!parsed.searchParams.has('utm_campaign')) {
        parsed.searchParams.set('utm_campaign', 'nusantara_exchange');
      }
    }
    return parsed.toString();
  } catch {
    return site.url;
  }
}

function detectBrowserName() {
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent || '' : '';
  if (/firefox/i.test(ua)) return 'Firefox';
  if (/edg/i.test(ua)) return 'Edge';
  if (/opr|opera/i.test(ua)) return 'Opera';
  return 'Chrome';
}

/**
 * Applies or clears declarativeNetRequest session rules scoped strictly to surfTabId.
 * Normal user tabs are NEVER affected.
 */
async function syncAdShieldRules(tabId, enabled) {
  if (!api.declarativeNetRequest || !api.declarativeNetRequest.updateSessionRules) {
    return;
  }

  const ruleIds = ADSENSE_SHIELD_DOMAINS.map((_, idx) => 9100 + idx);

  try {
    if (!enabled || typeof tabId !== 'number') {
      await api.declarativeNetRequest.updateSessionRules({
        removeRuleIds: ruleIds,
        addRules: [],
      });
      return;
    }

    const addRules = ADSENSE_SHIELD_DOMAINS.map((domain, idx) => ({
      id: 9100 + idx,
      priority: 1,
      action: { type: 'block' },
      condition: {
        urlFilter: `||${domain}^`,
        tabIds: [tabId],
        resourceTypes: [
          'script',
          'sub_frame',
          'xmlhttprequest',
          'image',
          'ping',
          'other',
        ],
      },
    }));

    await api.declarativeNetRequest.updateSessionRules({
      removeRuleIds: ruleIds,
      addRules,
    });
  } catch {
    // Graceful fallback if browser restricts session rules
  }
}

async function getTabIfAlive(tabId) {
  if (typeof tabId !== 'number') return null;
  return new Promise((resolve) => {
    api.tabs.get(tabId, (tab) => {
      if (api.runtime.lastError || !tab) {
        resolve(null);
      } else {
        resolve(tab);
      }
    });
  });
}

async function ensureSurfTab(url, state) {
  const existing = await getTabIfAlive(state.surfTabId);
  if (existing && typeof existing.id === 'number') {
    await syncAdShieldRules(existing.id, state.adShieldEnabled);
    return new Promise((resolve) => {
      api.tabs.update(
        existing.id,
        { url, muted: Boolean(state.muteSurfTab) },
        (updated) => {
          if (api.runtime.lastError || !updated) {
            resolve(null);
          } else {
            resolve(updated);
          }
        }
      );
    });
  }

  return new Promise((resolve) => {
    api.tabs.create({ url, active: false }, async (created) => {
      if (api.runtime.lastError || !created || typeof created.id !== 'number') {
        resolve(null);
        return;
      }
      await syncAdShieldRules(created.id, state.adShieldEnabled);
      if (state.muteSurfTab) {
        try {
          api.tabs.update(created.id, { muted: true });
        } catch {
          // ignore
        }
      }
      resolve(created);
    });
  });
}

async function fetchQueueFromServer(state) {
  if (!state.serverUrl || !isSafeHttpUrl(state.serverUrl)) return state.queue;
  const base = state.serverUrl.replace(/\/+$/, '');
  try {
    const resp = await fetch(
      `${base}/api/surf-session/queue?userId=${encodeURIComponent(state.userId)}`,
      { method: 'GET', cache: 'no-store' }
    );
    if (!resp.ok) return state.queue;
    const data = await resp.json();
    if (data && data.ok && Array.isArray(data.sites) && data.sites.length > 0) {
      await saveState({
        queue: data.sites,
        surfRatio: typeof data.surfRatio === 'number' ? data.surfRatio : state.surfRatio,
        lastSyncAt: Date.now(),
        lastError: '',
      });
      return data.sites;
    }
  } catch {
    // Keep cached queue when server is temporarily unreachable
  }
  return state.queue;
}

async function reportVisitComplete(state, completedSite, actualDurationSec) {
  if (!state.serverUrl || !isSafeHttpUrl(state.serverUrl) || !completedSite) return null;
  const base = state.serverUrl.replace(/\/+$/, '');
  try {
    const resp = await fetch(`${base}/api/surf-session/extension-complete`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        userId: state.userId,
        siteId: completedSite.id,
        siteTitle: completedSite.title,
        siteUrl: completedSite.url,
        durationSec: actualDurationSec,
        pointsCostPerVisit: completedSite.pointsCostPerVisit || 1,
        surfRatio: state.surfRatio || 0.7,
        adShieldActive: Boolean(state.adShieldEnabled),
        browser: detectBrowserName(),
      }),
    });
    if (!resp.ok) return null;
    return await resp.json();
  } catch {
    return null;
  }
}

async function scheduleRotation(durationSec) {
  const safeSec = Math.max(5, Math.min(180, Number(durationSec) || 30));
  const when = Date.now() + safeSec * 1000;
  await api.alarms.clear(ALARM_ROTATE);
  api.alarms.create(ALARM_ROTATE, { when });
  api.alarms.create(ALARM_KEEPALIVE, { periodInMinutes: 0.5 });
  return when;
}

async function loadCurrentSiteInSurfTab(forceIdx) {
  let state = await loadState();
  if (!state.isRunning) return state;

  let queue = state.queue;
  if (!Array.isArray(queue) || queue.length === 0) {
    queue = await fetchQueueFromServer(state);
    state = await loadState();
  }

  if (!Array.isArray(queue) || queue.length === 0) {
    return await saveState({
      isRunning: false,
      lastError: 'Antrean kosong. Buka halaman Selancar di Trafik Web App untuk menyinkronkan antrean.',
    });
  }

  const idx =
    typeof forceIdx === 'number'
      ? ((forceIdx % queue.length) + queue.length) % queue.length
      : state.currentIdx % queue.length;

  const site = queue[idx];
  const visitUrl = buildExtensionVisitUrl(site);
  if (!visitUrl) {
    return await saveState({
      currentIdx: (idx + 1) % queue.length,
      lastError: 'URL tidak valid, melewati situs.',
    });
  }

  const baseDuration = Math.max(8, Number(site.durationSec) || 30);
  const jitter = state.randomizeTimer ? Math.floor(Math.random() * 7) - 3 : 0; // -3s..+3s natural variance
  const effectiveDuration = Math.max(8, baseDuration + jitter);

  const tab = await ensureSurfTab(visitUrl, state);
  if (!tab || typeof tab.id !== 'number') {
    return await saveState({
      isRunning: false,
      lastError: 'Gagal membuka tab latar belakang browser.',
    });
  }

  const now = Date.now();
  const endsAt = await scheduleRotation(effectiveDuration);

  return await saveState({
    surfTabId: tab.id,
    currentIdx: idx,
    siteStartedAt: now,
    siteEndsAt: endsAt,
    targetDurationSec: effectiveDuration,
    lastError: '',
  });
}

async function completeCurrentAndAdvance() {
  const state = await loadState();
  if (!state.isRunning || !Array.isArray(state.queue) || state.queue.length === 0) {
    return;
  }

  // Verify the dedicated surf tab is still open before awarding credit
  const aliveTab = await getTabIfAlive(state.surfTabId);
  if (!aliveTab) {
    await stopSurfing('Tab selancar ditutup secara manual.');
    return;
  }

  const safeIdx = state.currentIdx % state.queue.length;
  const completedSite = state.queue[safeIdx];
  const actualDuration = state.targetDurationSec || completedSite.durationSec || 30;
  const earned = Number(((completedSite.pointsCostPerVisit || 1) * (state.surfRatio || 0.7)).toFixed(2));

  await reportVisitComplete(state, completedSite, actualDuration);

  const nextIdx = (safeIdx + 1) % state.queue.length;
  await saveState({
    sessionHits: (state.sessionHits || 0) + 1,
    sessionPoints: Number(((state.sessionPoints || 0) + earned).toFixed(2)),
    lastCompletedTitle: completedSite.title || completedSite.url,
    lastSyncAt: Date.now(),
  });

  await loadCurrentSiteInSurfTab(nextIdx);
}

async function startSurfing() {
  const state = await loadState();
  const next = await saveState({ isRunning: true, lastError: '' });
  await fetchQueueFromServer(next);
  return await loadCurrentSiteInSurfTab(next.currentIdx);
}

async function stopSurfing(reason = '') {
  const state = await loadState();
  await api.alarms.clear(ALARM_ROTATE);
  await api.alarms.clear(ALARM_KEEPALIVE);
  await syncAdShieldRules(state.surfTabId, false);
  return await saveState({
    isRunning: false,
    siteEndsAt: 0,
    lastError: reason,
  });
}

// MV3 Sleep-Proof Alarm Handler
api.alarms.onAlarm.addListener(async (alarm) => {
  if (alarm.name === ALARM_ROTATE) {
    await completeCurrentAndAdvance();
  } else if (alarm.name === ALARM_KEEPALIVE) {
    const state = await loadState();
    if (!state.isRunning) {
      await api.alarms.clear(ALARM_KEEPALIVE);
      return;
    }
    if (state.siteEndsAt > 0 && Date.now() >= state.siteEndsAt) {
      await completeCurrentAndAdvance();
    }
  }
});

// Detect if user manually closes the surf tab
api.tabs.onRemoved.addListener(async (closedTabId) => {
  const state = await loadState();
  if (state.surfTabId === closedTabId) {
    await syncAdShieldRules(closedTabId, false);
    if (state.isRunning) {
      await stopSurfing('Tab selancar ditutup. Klik Mulai untuk membuka tab baru.');
    } else {
      await saveState({ surfTabId: null });
    }
  }
});

// Message Router (Popup UI + Web App Content Bridge)
api.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  (async () => {
    if (!message || typeof message.type !== 'string') {
      sendResponse({ ok: false });
      return;
    }

    switch (message.type) {
      case 'GET_STATE': {
        const state = await loadState();
        const tabAlive = Boolean(await getTabIfAlive(state.surfTabId));
        sendResponse({ ok: true, state, tabAlive, browser: detectBrowserName() });
        break;
      }

      case 'PAIR_FROM_WEBAPP': {
        const patch = {};
        if (typeof message.serverUrl === 'string' && isSafeHttpUrl(message.serverUrl)) {
          patch.serverUrl = message.serverUrl.replace(/\/+$/, '');
        }
        if (typeof message.userId === 'string' && message.userId.trim()) {
          patch.userId = message.userId.trim();
        }
        if (typeof message.surfRatio === 'number' && message.surfRatio > 0) {
          patch.surfRatio = message.surfRatio;
        }
        if (Array.isArray(message.queue) && message.queue.length > 0) {
          patch.queue = message.queue.slice(0, 100);
        }
        patch.lastSyncAt = Date.now();
        const updated = await saveState(patch);
        sendResponse({ ok: true, state: updated, browser: detectBrowserName() });
        break;
      }

      case 'START_SURF': {
        const updated = await startSurfing();
        sendResponse({ ok: true, state: updated });
        break;
      }

      case 'STOP_SURF': {
        const updated = await stopSurfing('');
        sendResponse({ ok: true, state: updated });
        break;
      }

      case 'SKIP_SITE': {
        const state = await loadState();
        const nextIdx =
          state.queue.length > 0 ? (state.currentIdx + 1) % state.queue.length : 0;
        const updated = state.isRunning
          ? await loadCurrentSiteInSurfTab(nextIdx)
          : await saveState({ currentIdx: nextIdx });
        sendResponse({ ok: true, state: updated });
        break;
      }

      case 'FOCUS_SURF_TAB': {
        const state = await loadState();
        const alive = await getTabIfAlive(state.surfTabId);
        if (alive && typeof alive.id === 'number') {
          api.tabs.update(alive.id, { active: true });
          sendResponse({ ok: true });
        } else {
          sendResponse({ ok: false, message: 'Tab selancar belum terbuka.' });
        }
        break;
      }

      case 'UPDATE_SETTINGS': {
        const patch = {};
        if (typeof message.serverUrl === 'string') {
          patch.serverUrl = message.serverUrl.trim().replace(/\/+$/, '');
        }
        if (typeof message.userId === 'string' && message.userId.trim()) {
          patch.userId = message.userId.trim();
        }
        if (typeof message.adShieldEnabled === 'boolean') {
          patch.adShieldEnabled = message.adShieldEnabled;
        }
        if (typeof message.randomizeTimer === 'boolean') {
          patch.randomizeTimer = message.randomizeTimer;
        }
        if (typeof message.muteSurfTab === 'boolean') {
          patch.muteSurfTab = message.muteSurfTab;
        }
        const updated = await saveState(patch);
        if (typeof updated.surfTabId === 'number') {
          await syncAdShieldRules(updated.surfTabId, updated.adShieldEnabled);
          try {
            api.tabs.update(updated.surfTabId, { muted: Boolean(updated.muteSurfTab) });
          } catch {
            // ignore
          }
        }
        sendResponse({ ok: true, state: updated });
        break;
      }

      case 'SYNC_QUEUE': {
        const state = await loadState();
        await fetchQueueFromServer(state);
        const refreshed = await loadState();
        sendResponse({ ok: true, state: refreshed });
        break;
      }

      default:
        sendResponse({ ok: false, message: 'Unknown command' });
    }
  })();

  return true; // Keep message channel open for async response
});

// Restore badge & alarm state when browser starts up
api.runtime.onStartup?.addListener(async () => {
  const state = await loadState();
  updateActionBadge(state);
});

api.runtime.onInstalled?.addListener(async () => {
  const state = await loadState();
  updateActionBadge(state);
});
