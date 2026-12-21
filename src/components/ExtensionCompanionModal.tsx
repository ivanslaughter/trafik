import React, { useState } from 'react';
import {
  X,
  Download,
  Puzzle,
  ShieldCheck,
  CheckCircle2,
  Copy,
  Check,
  Play,
  Square,
  Globe,
  Clock,
} from 'lucide-react';

export interface ExtensionLiveStatus {
  connected: boolean;
  version: string;
  browser: string;
  isRunning: boolean;
  adShieldEnabled: boolean;
  sessionHits: number;
  sessionPoints: number;
}

interface ExtensionCompanionModalProps {
  isOpen: boolean;
  onClose: () => void;
  userId: string;
  extensionStatus: ExtensionLiveStatus | null;
  onTriggerExtensionStart: () => void;
  onTriggerExtensionStop: () => void;
  onResyncExtension: () => void;
}

export const ExtensionCompanionModal: React.FC<ExtensionCompanionModalProps> = ({
  isOpen,
  onClose,
  userId,
  extensionStatus,
  onTriggerExtensionStart,
  onTriggerExtensionStop,
  onResyncExtension,
}) => {
  const [guideTab, setGuideTab] = useState<'chrome' | 'firefox'>('chrome');
  const [copiedField, setCopiedField] = useState<string | null>(null);

  if (!isOpen) return null;

  const serverOrigin =
    typeof window !== 'undefined' ? window.location.origin : 'https://trafik.velocity.web.id';

  const handleCopy = (label: string, value: string) => {
    if (typeof navigator === 'undefined' || !navigator.clipboard) return;
    navigator.clipboard.writeText(value).then(() => {
      setCopiedField(label);
      window.setTimeout(() => setCopiedField(null), 1600);
    }).catch(() => {});
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="ext-modal-title"
    >
      <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-xl border border-slate-800 bg-slate-900 shadow-2xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 px-6 py-4 border-b border-slate-800">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center text-emerald-400 shrink-0">
              <Puzzle className="w-5 h-5" />
            </div>
            <div>
              <h2 id="ext-modal-title" className="text-base font-bold text-slate-100">
                Ekstensi Trafik Companion (Chrome &amp; Firefox)
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Selancar otomatis di tab latar belakang asli (tercatat GA4) dengan AdSense Shield per-tab.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup modal ekstensi"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-200 hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-5">
          {/* Live Extension Connection Banner */}
          {extensionStatus?.connected ? (
            <div className="rounded-lg border border-emerald-500/40 bg-emerald-950/30 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                <div className="text-xs">
                  <div className="font-semibold text-emerald-200">
                    Ekstensi Terhubung ({extensionStatus.browser} v{extensionStatus.version})
                  </div>
                  <div className="text-emerald-300/80 mt-0.5">
                    {extensionStatus.isRunning
                      ? `Aktif di tab latar belakang · ${extensionStatus.sessionHits} kunjungan (+${extensionStatus.sessionPoints.toFixed(2)} poin)`
                      : 'Tersinkron otomatis dengan akun & antrean Anda.'}
                    {extensionStatus.adShieldEnabled ? ' · AdSense Shield ON' : ''}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {extensionStatus.isRunning ? (
                  <button
                    type="button"
                    onClick={onTriggerExtensionStop}
                    className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                  >
                    <Square className="w-3.5 h-3.5" />
                    <span>Hentikan Tab Surf</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={onTriggerExtensionStart}
                    className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                  >
                    <Play className="w-3.5 h-3.5 fill-current" />
                    <span>Mulai via Ekstensi</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={onResyncExtension}
                  className="px-2.5 py-1.5 rounded-lg border border-emerald-500/30 bg-slate-950/60 hover:bg-slate-800 text-emerald-200 text-xs font-medium cursor-pointer transition-colors"
                >
                  Sinkron
                </button>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <a
                href="/api/extension/download?browser=chrome"
                download="trafik-companion-chrome.zip"
                className="flex items-center justify-between gap-3 p-4 rounded-lg border border-emerald-500/40 bg-emerald-950/25 hover:bg-emerald-950/45 transition-colors group"
              >
                <div className="min-w-0">
                  <div className="text-xs font-bold text-slate-100 group-hover:text-emerald-300 transition-colors">
                    Chrome / Edge / Brave
                  </div>
                  <div className="text-[11px] text-slate-400 mt-0.5">
                    Manifest V3 · trafik-companion-chrome.zip
                  </div>
                </div>
                <div className="w-9 h-9 rounded-lg bg-emerald-600 group-hover:bg-emerald-500 text-white flex items-center justify-center shrink-0 transition-colors">
                  <Download className="w-4 h-4" />
                </div>
              </a>

              <a
                href="/api/extension/download?browser=firefox"
                download="trafik-companion-firefox.zip"
                className="flex items-center justify-between gap-3 p-4 rounded-lg border border-slate-700 bg-slate-950/70 hover:border-emerald-500/40 hover:bg-slate-800/70 transition-colors group"
              >
                <div className="min-w-0">
                  <div className="text-xs font-bold text-slate-100 group-hover:text-emerald-300 transition-colors">
                    Mozilla Firefox (v121+)
                  </div>
                  <div className="text-[11px] text-slate-400 mt-0.5">
                    Manifest V3 Gecko · trafik-companion-firefox.zip
                  </div>
                </div>
                <div className="w-9 h-9 rounded-lg bg-slate-800 group-hover:bg-emerald-600 text-slate-200 group-hover:text-white flex items-center justify-center shrink-0 transition-colors">
                  <Download className="w-4 h-4" />
                </div>
              </a>
            </div>
          )}

          {/* Core Capabilities */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-3">
              <Globe className="w-4 h-4 text-emerald-400 mb-1.5" />
              <div className="font-semibold text-slate-100">Tab Latar Belakang Asli</div>
              <p className="text-[11px] text-slate-400 mt-1 leading-relaxed">
                Memuat halaman &amp; JS asli di 1 tab senyap tanpa mencuri fokus sehingga GA4 tercatat akurat.
              </p>
            </div>
            <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-3">
              <ShieldCheck className="w-4 h-4 text-emerald-400 mb-1.5" />
              <div className="font-semibold text-slate-100">AdSense Shield Per-Tab</div>
              <p className="text-[11px] text-slate-400 mt-1 leading-relaxed">
                Memblokir AdSense &amp; DoubleClick khusus di tab selancar agar akun penerbit tetap aman.
              </p>
            </div>
            <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-3">
              <Clock className="w-4 h-4 text-emerald-400 mb-1.5" />
              <div className="font-semibold text-slate-100">Anti-Sleep &amp; Timer Acak</div>
              <p className="text-[11px] text-slate-400 mt-1 leading-relaxed">
                Menggunakan MV3 Alarms + variasi durasi ±3 detik agar rotasi tetap jalan saat tab diminimalkan.
              </p>
            </div>
          </div>

          {/* 30-Second Install Guide */}
          <div className="rounded-lg border border-slate-800 bg-slate-950/60 overflow-hidden">
            <div className="flex items-center justify-between border-b border-slate-800 px-4 py-2.5">
              <span className="text-xs font-semibold text-slate-200">Cara Pasang Cepat (30 Detik)</span>
              <div className="flex items-center gap-1 bg-slate-900 p-0.5 rounded-md border border-slate-800">
                <button
                  type="button"
                  onClick={() => setGuideTab('chrome')}
                  className={`px-2.5 py-1 rounded text-[11px] font-medium cursor-pointer transition-colors ${
                    guideTab === 'chrome'
                      ? 'bg-emerald-600 text-white'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  Chrome / Edge / Brave
                </button>
                <button
                  type="button"
                  onClick={() => setGuideTab('firefox')}
                  className={`px-2.5 py-1 rounded text-[11px] font-medium cursor-pointer transition-colors ${
                    guideTab === 'firefox'
                      ? 'bg-emerald-600 text-white'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  Firefox
                </button>
              </div>
            </div>

            <div className="p-4 text-xs text-slate-300 space-y-2 leading-relaxed">
              {guideTab === 'chrome' ? (
                <ol className="list-decimal list-inside space-y-1.5">
                  <li>
                    Unduh dan ekstrak <code className="font-mono text-emerald-300">trafik-companion-chrome.zip</code> ke sebuah folder.
                  </li>
                  <li>
                    Buka <code className="font-mono text-slate-200">chrome://extensions</code> (atau <code className="font-mono text-slate-200">edge://extensions</code>), lalu aktifkan <strong>Developer mode</strong> di pojok kanan atas.
                  </li>
                  <li>
                    Klik <strong>Load unpacked</strong> dan pilih folder hasil ekstrak.
                  </li>
                  <li>
                    Refresh halaman Trafik ini—ekstensi otomatis terhubung (auto-pair) dan siap klik <strong>Mulai Selancar</strong>.
                  </li>
                </ol>
              ) : (
                <ol className="list-decimal list-inside space-y-1.5">
                  <li>
                    Unduh dan ekstrak <code className="font-mono text-emerald-300">trafik-companion-firefox.zip</code> ke sebuah folder.
                  </li>
                  <li>
                    Buka <code className="font-mono text-slate-200">about:debugging#/runtime/this-firefox</code> di Firefox (v121+).
                  </li>
                  <li>
                    Klik <strong>Load Temporary Add-on…</strong> lalu pilih file <code className="font-mono text-slate-200">manifest.json</code> di folder tersebut.
                  </li>
                  <li>
                    Refresh halaman Trafik ini untuk auto-pair otomatis, lalu klik ikon <strong>Trafik Companion</strong> di toolbar.
                  </li>
                </ol>
              )}
            </div>
          </div>

          {/* Manual Pairing Info (fallback if opening extension before opening web app) */}
          <div className="rounded-lg border border-slate-800 bg-slate-950/50 p-3.5 space-y-2.5 text-xs">
            <div className="text-[11px] font-semibold text-slate-300">
              Data Pairing Manual (Otomatis Terisi Saat Auto-Pair)
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-md border border-slate-800 bg-slate-900/80">
                <div className="min-w-0">
                  <div className="text-[10px] text-slate-400">Server URL</div>
                  <div className="font-mono text-[11px] text-slate-200 truncate">{serverOrigin}</div>
                </div>
                <button
                  type="button"
                  onClick={() => handleCopy('server', serverOrigin)}
                  className="p-1.5 rounded text-slate-400 hover:text-emerald-300 hover:bg-slate-800 cursor-pointer shrink-0"
                  title="Salin Server URL"
                >
                  {copiedField === 'server' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                </button>
              </div>
              <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-md border border-slate-800 bg-slate-900/80">
                <div className="min-w-0">
                  <div className="text-[10px] text-slate-400">User ID</div>
                  <div className="font-mono text-[11px] text-slate-200 truncate">{userId}</div>
                </div>
                <button
                  type="button"
                  onClick={() => handleCopy('uid', userId)}
                  className="p-1.5 rounded text-slate-400 hover:text-emerald-300 hover:bg-slate-800 cursor-pointer shrink-0"
                  title="Salin User ID"
                >
                  {copiedField === 'uid' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                </button>
              </div>
            </div>
          </div>

          {/* Direct Download Links if already connected (for installing on another browser) */}
          {extensionStatus?.connected && (
            <div className="flex flex-wrap items-center justify-end gap-3 text-[11px] text-slate-400">
              <span>Pasang di browser lain:</span>
              <a
                href="/api/extension/download?browser=chrome"
                download="trafik-companion-chrome.zip"
                className="text-emerald-400 hover:text-emerald-300 underline underline-offset-2"
              >
                Chrome/Edge ZIP
              </a>
              <a
                href="/api/extension/download?browser=firefox"
                download="trafik-companion-firefox.zip"
                className="text-emerald-400 hover:text-emerald-300 underline underline-offset-2"
              >
                Firefox ZIP
              </a>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
