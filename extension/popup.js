/* global chrome, browser */
const ext = typeof browser !== 'undefined' ? browser : chrome;

const elStatusDot = document.getElementById('statusDot');
const elStatusSub = document.getElementById('statusSub');
const elBrowserTag = document.getElementById('browserTag');
const elTimerReadout = document.getElementById('timerReadout');
const elSiteTitle = document.getElementById('siteTitle');
const elSiteUrl = document.getElementById('siteUrl');
const elProgressFill = document.getElementById('progressFill');
const elHitsVal = document.getElementById('hitsVal');
const elPointsVal = document.getElementById('pointsVal');
const elQueueVal = document.getElementById('queueVal');
const elErrorBox = document.getElementById('errorBox');
const elToggleBtn = document.getElementById('toggleBtn');
const elSkipBtn = document.getElementById('skipBtn');
const elFocusTabBtn = document.getElementById('focusTabBtn');
const elAdShieldToggle = document.getElementById('adShieldToggle');
const elRandomizeToggle = document.getElementById('randomizeToggle');
const elMuteToggle = document.getElementById('muteToggle');
const elServerUrlInput = document.getElementById('serverUrlInput');
const elUserIdInput = document.getElementById('userIdInput');
const elSaveSettingsBtn = document.getElementById('saveSettingsBtn');
const elSyncQueueBtn = document.getElementById('syncQueueBtn');

let latestState = null;
let inputsInitialized = false;

function sendCmd(payload) {
  return new Promise((resolve) => {
    ext.runtime.sendMessage(payload, (res) => {
      if (ext.runtime.lastError) {
        resolve({ ok: false });
      } else {
        resolve(res || { ok: false });
      }
    });
  });
}

function render(state, browserName) {
  if (!state) return;
  latestState = state;

  if (browserName) {
    elBrowserTag.textContent = `${browserName} MV3`;
  }

  const running = Boolean(state.isRunning);
  elStatusDot.classList.toggle('running', running);
  elStatusSub.textContent = running
    ? 'Berjalan di Tab Latar Belakang'
    : 'Dijeda · Siap Dijalankan';

  elToggleBtn.textContent = running ? 'Jeda Selancar' : 'Mulai Selancar';
  elToggleBtn.classList.toggle('paused-stop', running);

  const queue = Array.isArray(state.queue) ? state.queue : [];
  elQueueVal.textContent = String(queue.length);
  elHitsVal.textContent = String(state.sessionHits || 0);
  elPointsVal.textContent = `+${Number(state.sessionPoints || 0).toFixed(2)}`;

  const activeSite = queue.length > 0 ? queue[state.currentIdx % queue.length] : null;
  if (activeSite) {
    elSiteTitle.textContent = activeSite.title || 'Situs Aktif';
    elSiteUrl.textContent = (activeSite.url || '').replace(/^https?:\/\//, '');
  } else {
    elSiteTitle.textContent = 'Belum ada antrean tersinkron';
    elSiteUrl.textContent = 'Buka Trafik Web App untuk auto-pair atau klik Sinkron Antrean';
  }

  if (running && state.siteEndsAt > 0) {
    const remaining = Math.max(0, Math.ceil((state.siteEndsAt - Date.now()) / 1000));
    const total = Math.max(1, Number(state.targetDurationSec) || 30);
    const pct = Math.max(0, Math.min(100, Math.round(((total - remaining) / total) * 100)));
    elTimerReadout.textContent = `${remaining}s`;
    elProgressFill.style.width = `${pct}%`;
  } else {
    elTimerReadout.textContent = activeSite ? `${activeSite.durationSec || 30}s` : '--s';
    elProgressFill.style.width = '0%';
  }

  if (state.lastError) {
    elErrorBox.textContent = state.lastError;
    elErrorBox.classList.remove('hidden');
  } else {
    elErrorBox.classList.add('hidden');
  }

  elAdShieldToggle.checked = Boolean(state.adShieldEnabled);
  elRandomizeToggle.checked = Boolean(state.randomizeTimer);
  elMuteToggle.checked = Boolean(state.muteSurfTab);

  if (!inputsInitialized) {
    elServerUrlInput.value = state.serverUrl || '';
    elUserIdInput.value = state.userId || '';
    inputsInitialized = true;
  }
}

async function refresh() {
  const res = await sendCmd({ type: 'GET_STATE' });
  if (res && res.ok) {
    render(res.state, res.browser);
  }
}

elToggleBtn.addEventListener('click', async () => {
  const cmd = latestState && latestState.isRunning ? 'STOP_SURF' : 'START_SURF';
  const res = await sendCmd({ type: cmd });
  if (res && res.ok) render(res.state);
});

elSkipBtn.addEventListener('click', async () => {
  const res = await sendCmd({ type: 'SKIP_SITE' });
  if (res && res.ok) render(res.state);
});

elFocusTabBtn.addEventListener('click', async () => {
  await sendCmd({ type: 'FOCUS_SURF_TAB' });
});

elAdShieldToggle.addEventListener('change', async () => {
  const res = await sendCmd({
    type: 'UPDATE_SETTINGS',
    adShieldEnabled: elAdShieldToggle.checked,
  });
  if (res && res.ok) render(res.state);
});

elRandomizeToggle.addEventListener('change', async () => {
  const res = await sendCmd({
    type: 'UPDATE_SETTINGS',
    randomizeTimer: elRandomizeToggle.checked,
  });
  if (res && res.ok) render(res.state);
});

elMuteToggle.addEventListener('change', async () => {
  const res = await sendCmd({
    type: 'UPDATE_SETTINGS',
    muteSurfTab: elMuteToggle.checked,
  });
  if (res && res.ok) render(res.state);
});

elSaveSettingsBtn.addEventListener('click', async () => {
  const res = await sendCmd({
    type: 'UPDATE_SETTINGS',
    serverUrl: elServerUrlInput.value,
    userId: elUserIdInput.value,
  });
  if (res && res.ok) {
    render(res.state);
    elSaveSettingsBtn.textContent = 'Tersimpan ✓';
    setTimeout(() => {
      elSaveSettingsBtn.textContent = 'Simpan';
    }, 1400);
  }
});

elSyncQueueBtn.addEventListener('click', async () => {
  elSyncQueueBtn.textContent = 'Menyinkronkan...';
  const res = await sendCmd({ type: 'SYNC_QUEUE' });
  if (res && res.ok) render(res.state);
  elSyncQueueBtn.textContent = 'Sinkron Antrean';
});

refresh();
setInterval(refresh, 1000);
