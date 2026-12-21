/* global chrome, browser */
/**
 * Trafik Companion — Content Bridge
 * Auto-pairs the Chrome/Firefox extension with the open Trafik web app tab
 * and announces live extension status back to AutosurfViewer.
 */

const extApi = typeof browser !== 'undefined' ? browser : chrome;

function readPairingDataFromPage() {
  let userId = 'default_user';
  let surfRatio = 0.7;
  let queue = [];

  try {
    const rawUser = localStorage.getItem('tn_user_profile');
    if (rawUser) {
      const parsed = JSON.parse(rawUser);
      if (parsed && typeof parsed.id === 'string' && parsed.id) {
        userId = parsed.id;
      }
      if (parsed && typeof parsed.surfRatio === 'number') {
        surfRatio = parsed.surfRatio;
      }
    }
  } catch {
    // ignore storage parse error
  }

  try {
    const rawCommunity = localStorage.getItem('tn_community_websites');
    if (rawCommunity) {
      const sites = JSON.parse(rawCommunity);
      if (Array.isArray(sites)) {
        queue = sites
          .filter(
            (w) =>
              w &&
              w.auditStatus === 'approved' &&
              w.status === 'active' &&
              w.allocatedPoints >= w.pointsCostPerVisit
          )
          .map((w) => ({
            id: w.id,
            title: w.title,
            url: w.url,
            durationSec: w.durationSec,
            pointsCostPerVisit: w.pointsCostPerVisit,
            utmEnabled: w.utmEnabled,
          }));
      }
    }
  } catch {
    // ignore
  }

  return {
    serverUrl: window.location.origin,
    userId,
    surfRatio,
    queue,
  };
}

function broadcastExtensionStatus(response) {
  if (!response || !response.ok) return;
  window.postMessage(
    {
      source: 'trafik-companion-extension',
      type: 'EXTENSION_STATUS',
      connected: true,
      version: '1.0.0',
      browser: response.browser || 'Browser',
      isRunning: Boolean(response.state && response.state.isRunning),
      adShieldEnabled: Boolean(response.state && response.state.adShieldEnabled),
      sessionHits: (response.state && response.state.sessionHits) || 0,
      sessionPoints: (response.state && response.state.sessionPoints) || 0,
    },
    window.location.origin
  );
}

function syncWithExtension() {
  const pairing = readPairingDataFromPage();
  try {
    extApi.runtime.sendMessage(
      {
        type: 'PAIR_FROM_WEBAPP',
        serverUrl: pairing.serverUrl,
        userId: pairing.userId,
        surfRatio: pairing.surfRatio,
        queue: pairing.queue,
      },
      (res) => {
        if (extApi.runtime.lastError) return;
        broadcastExtensionStatus(res);
      }
    );
  } catch {
    // Extension context invalidated during reload
  }
}

// Listen for requests from the Trafik web app UI
window.addEventListener('message', (event) => {
  if (event.origin !== window.location.origin) return;
  const data = event.data;
  if (!data || data.source !== 'trafik-webapp') return;

  if (data.type === 'PING_EXTENSION' || data.type === 'SYNC_PAIRING') {
    syncWithExtension();
  } else if (data.type === 'START_EXTENSION_SURF') {
    extApi.runtime.sendMessage({ type: 'START_SURF' }, (res) => {
      if (!extApi.runtime.lastError) broadcastExtensionStatus(res);
    });
  } else if (data.type === 'STOP_EXTENSION_SURF') {
    extApi.runtime.sendMessage({ type: 'STOP_SURF' }, (res) => {
      if (!extApi.runtime.lastError) broadcastExtensionStatus(res);
    });
  }
});

// Initial auto-pair + lightweight periodic refresh while web app is open
syncWithExtension();
window.setInterval(syncWithExtension, 12000);
