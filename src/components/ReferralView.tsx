import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Users,
  Copy,
  Check,
  Sparkles,
  TrendingUp,
  Gift,
  MessageCircle,
  RefreshCw,
  UserCheck,
} from 'lucide-react';
import { UserProfile, ReferralMemberRecord } from '../types';
import { APP_CONFIG } from '../config/appConfig';
import { wpAuthService } from '../services/wordpressAuthService';
import { buildReferralUrl } from '../utils/referral';
import { VwsTopLine, VwsColumnDivider, VwsGridFrame, VwsRowDivider, VwsTableRowDivider } from './VwsSmartLine';

interface ReferralViewProps {
  user: UserProfile;
  allUsers: UserProfile[];
  onRefreshUser?: () => Promise<void> | void;
}

export const ReferralView: React.FC<ReferralViewProps> = ({
  user,
  allUsers,
  onRefreshUser,
}) => {
  const [copied, setCopied] = useState<boolean>(false);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [remoteReferrals, setRemoteReferrals] = useState<ReferralMemberRecord[] | null>(null);
  const [remoteStats, setRemoteStats] = useState<{
    referredCount: number;
    activeTodayCount: number;
    referralPointsEarned: number;
    referredByCode?: string;
  } | null>(null);

  const isLiveBridge = wpAuthService.isLiveBridgeActive();
  const referralUrl = buildReferralUrl(user.referralCode);
  const whatsappShareUrl = `https://api.whatsapp.com/send?text=${encodeURIComponent(
    `Halo kawan webmaster! Dapatkan trafik pengunjung Indonesia asli untuk website/blog Anda gratis dengan sistem anti-bot adil di ${APP_CONFIG.fullName}: ${referralUrl}`
  )}`;

  const loadLiveReferrals = useCallback(async () => {
    if (!wpAuthService.isLiveBridgeActive()) {
      setRemoteReferrals(null);
      setRemoteStats(null);
      return;
    }
    setIsLoading(true);
    try {
      const summary = await wpAuthService.fetchReferrals();
      if (summary) {
        setRemoteReferrals(summary.referrals);
        setRemoteStats({
          referredCount: summary.referredCount,
          activeTodayCount: summary.activeTodayCount,
          referralPointsEarned: summary.referralPointsEarned,
          referredByCode: summary.referredByCode,
        });
      }
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadLiveReferrals();
  }, [loadLiveReferrals, user.id, user.referralCode]);

  const localReferrals = useMemo<ReferralMemberRecord[]>(() => {
    const myCode = (user.referralCode || '').trim().toUpperCase();
    if (!myCode) return [];

    return allUsers
      .filter(
        (candidate) =>
          candidate.id !== user.id &&
          ((candidate.referredByCode && candidate.referredByCode.trim().toUpperCase() === myCode) ||
            (candidate.referredByUserId && candidate.referredByUserId === user.id))
      )
      .map((candidate) => {
        const isActiveToday =
          candidate.status !== 'suspended' &&
          (candidate.dailySurfedSeconds > 0 ||
            candidate.lastActive.toLowerCase().includes('aktif') ||
            candidate.lastActive.toLowerCase().includes('sekarang'));

        const statusLabel =
          candidate.status === 'suspended'
            ? 'Ditangguhkan'
            : isActiveToday && candidate.totalHitsGiven > 0
            ? 'Aktif Berselancar'
            : isActiveToday
            ? 'Aktif Hari Ini'
            : 'Belum Aktif';

        return {
          id: candidate.id,
          name: candidate.name,
          city: candidate.city || 'Indonesia',
          joinedDate: candidate.joinedDate,
          commissionEarned: Number((candidate.referralCommissionGenerated ?? 0).toFixed(2)),
          totalHitsGiven: candidate.totalHitsGiven,
          isActiveToday,
          statusLabel,
          lastActive: candidate.lastActive,
        };
      });
  }, [allUsers, user.id, user.referralCode]);

  const referralList = isLiveBridge && remoteReferrals !== null ? remoteReferrals : localReferrals;
  const displayedReferredCount =
    isLiveBridge && remoteStats !== null
      ? remoteStats.referredCount
      : Math.max(user.referredCount || 0, localReferrals.length);
  const displayedActiveTodayCount =
    isLiveBridge && remoteStats !== null
      ? remoteStats.activeTodayCount
      : localReferrals.filter((r) => r.isActiveToday).length;
  const displayedCommissionEarned =
    isLiveBridge && remoteStats !== null
      ? remoteStats.referralPointsEarned
      : Number((user.referralPointsEarned || 0).toFixed(2));
  const displayedReferredBy = remoteStats?.referredByCode || user.referredByCode || '';

  const handleCopy = () => {
    navigator.clipboard.writeText(referralUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleManualRefresh = async () => {
    setIsLoading(true);
    try {
      await Promise.all([loadLiveReferrals(), onRefreshUser?.()]);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Title */}
      <div className="pb-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-slate-100">
              Program Afiliasi & Referral
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Ajak sesama blogger, webmaster, dan pebisnis online Indonesia untuk mendapatkan komisi poin pasif seumur hidup.
            </p>
          </div>
          {isLiveBridge && (
            <button
              type="button"
              onClick={handleManualRefresh}
              disabled={isLoading}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-800 bg-slate-900 hover:bg-slate-800 text-slate-300 text-xs font-medium transition-colors cursor-pointer disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
              <span>Segarkan Data</span>
            </button>
          )}
        </div>
        <VwsRowDivider className="mt-4" />
      </div>

      {/* Hero Referral Card */}
      <div className="relative bg-gradient-to-r from-emerald-950/40 via-slate-900 to-slate-950 p-6 sm:p-8">
        <VwsGridFrame hasBackground overhangPx={18} bleedPx={18} />
        <div className="max-w-2xl">
          <div className="flex flex-wrap items-center gap-2 mb-3">
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-none bg-emerald-500/10 border border-emerald-500/30 text-xs font-semibold text-emerald-300">
              <Gift className="w-3.5 h-3.5 text-emerald-400" />
              <span>Bonus Komisi 15% Seumur Hidup</span>
            </div>
            {displayedReferredBy && (
              <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-none bg-slate-900/90 border border-slate-700 text-[11px] text-slate-300">
                <UserCheck className="w-3.5 h-3.5 text-cyan-400" />
                <span>
                  Diundang oleh kode <strong className="font-mono text-cyan-300">{displayedReferredBy}</strong>
                </span>
              </div>
            )}
          </div>

          <h3 className="text-xl sm:text-2xl font-bold text-slate-100">
            Dapatkan 15% Poin dari Setiap Kunjungan Teman Anda
          </h3>
          <p className="text-xs sm:text-sm text-slate-300 mt-2 leading-relaxed">
            Setiap kali pengguna yang Anda daftarkan melalui tautan di bawah berselancar dan menghasilkan poin, Anda secara otomatis menerima bonus 15% langsung ke saldo poin Anda tanpa mengurangi poin teman Anda.
          </p>

          {/* Referral Link Copy Bar */}
          <div className="mt-6 flex flex-col sm:flex-row items-stretch gap-2.5 max-w-xl">
            <div className="flex-1 flex items-center px-4 py-2.5 rounded-lg border border-slate-800 bg-slate-950 text-xs text-slate-200 font-mono truncate select-all">
              {referralUrl}
            </div>

            <button
              type="button"
              onClick={handleCopy}
              className="px-5 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-xs transition-colors cursor-pointer flex items-center justify-center gap-2 shrink-0 shadow-md shadow-emerald-900/30"
            >
              {copied ? (
                <>
                  <Check className="w-4 h-4 text-white" />
                  <span>Tersalin!</span>
                </>
              ) : (
                <>
                  <Copy className="w-4 h-4" />
                  <span>Salin Link</span>
                </>
              )}
            </button>

            <a
              href={whatsappShareUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="px-4 py-2.5 rounded-lg bg-[#25D366] hover:bg-[#20ba59] text-white font-semibold text-xs transition-colors cursor-pointer flex items-center justify-center gap-2 shrink-0 shadow-md"
              title="Bagikan ke WhatsApp"
            >
              <MessageCircle className="w-4 h-4 fill-current" />
              <span className="hidden sm:inline">WhatsApp</span>
            </a>
          </div>
        </div>
      </div>

      {/* Stats Grid — Boxed with Background (Top, Bottom, First & Last + Inner Dividers) */}
      <div className="relative grid grid-cols-1 sm:grid-cols-3 bg-slate-900/50">
        <VwsGridFrame hasBackground overhangPx={18} bleedPx={18} />
        <div className="vws-grid-cell p-5 hover:bg-slate-900/80">
          <div className="flex items-center justify-between text-slate-400 text-xs">
            <span>Total Teman Diundang</span>
            <Users className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="text-2xl font-bold font-mono tabular-nums text-slate-100 mt-2">
            {displayedReferredCount}{' '}
            <span className="text-xs font-sans text-slate-400 font-normal">Orang</span>
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            {displayedActiveTodayCount} orang aktif berselancar hari ini
          </div>
        </div>

        <div className="vws-grid-cell p-5 hover:bg-slate-900/80">
          <VwsColumnDivider visibleFrom="sm" overhangPx={18} />
          <VwsTopLine bleed={false} className="sm:hidden" />
          <div className="flex items-center justify-between text-slate-400 text-xs">
            <span>Total Poin Komisi Didapat</span>
            <Sparkles className="w-4 h-4 text-amber-400" />
          </div>
          <div className="text-2xl font-bold font-mono tabular-nums text-emerald-400 mt-2">
            +{displayedCommissionEarned.toLocaleString('id-ID')}{' '}
            <span className="text-xs font-sans text-slate-400 font-normal">Poin</span>
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            Setara dengan ~{Math.floor(displayedCommissionEarned / 1.0)} kunjungan gratis
          </div>
        </div>

        <div className="vws-grid-cell p-5 hover:bg-slate-900/80">
          <VwsColumnDivider visibleFrom="sm" overhangPx={18} />
          <VwsTopLine bleed={false} className="sm:hidden" />
          <div className="flex items-center justify-between text-slate-400 text-xs">
            <span>Tingkat Komisi Aktif</span>
            <TrendingUp className="w-4 h-4 text-cyan-400" />
          </div>
          <div className="text-2xl font-bold font-mono tabular-nums text-cyan-400 mt-2">
            15%
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            Kode aktif Anda: <span className="font-mono text-slate-300">{user.referralCode}</span>
          </div>
        </div>
      </div>

      {/* Referred Users Table */}
      <div className="relative bg-slate-900/70 p-5">
        <VwsGridFrame hasBackground overhangPx={16} bleedPx={16} />
        <h3 className="text-sm font-bold text-slate-100 mb-1">
          Daftar Member yang Anda Undang
        </h3>
        <p className="text-xs text-slate-400 mb-3">
          Pemantauan real-time member yang mendaftar melalui link referral Anda beserta total komisi 15% yang dihasilkan.
        </p>
        <VwsRowDivider className="mb-4" />

        {referralList.length === 0 ? (
          <div className="py-10 px-4 text-center space-y-3">
            <div className="mx-auto w-11 h-11 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-center text-slate-500">
              <Users className="w-5 h-5" />
            </div>
            <div className="max-w-md mx-auto">
              <p className="text-sm font-semibold text-slate-200">
                Belum ada member yang mendaftar lewat link Anda
              </p>
              <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                Bagikan tautan <span className="font-mono text-emerald-300">{referralUrl}</span> ke grup blogger atau WhatsApp. Saat teman mendaftar, kode referral Anda tersimpan otomatis selama 30 hari dan setiap sesi selancar mereka langsung mengkreditkan komisi 15% ke saldo poin Anda.
              </p>
            </div>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="text-slate-400">
                  <th className="pb-3 font-semibold">Nama Pengguna</th>
                  <th className="pb-3 font-semibold">Wilayah Asal</th>
                  <th className="pb-3 font-semibold">Tanggal Register</th>
                  <th className="pb-3 font-semibold text-right">Kunjungan</th>
                  <th className="pb-3 font-semibold text-right">Poin Komisi</th>
                  <th className="pb-3 font-semibold text-right">Status Selancar</th>
                </tr>
                <VwsTableRowDivider colSpan={6} />
              </thead>
              <tbody>
                {referralList.map((ref, idx) => (
                  <React.Fragment key={ref.id}>
                    {idx > 0 && <VwsTableRowDivider colSpan={6} />}
                    <tr className="hover:bg-slate-800/30 transition-colors">
                      <td className="py-3 font-medium text-slate-200">{ref.name}</td>
                      <td className="py-3 text-slate-400">{ref.city}</td>
                      <td className="py-3 text-slate-500 font-mono">{ref.joinedDate}</td>
                      <td className="py-3 text-right font-mono tabular-nums text-slate-300">
                        {ref.totalHitsGiven.toLocaleString('id-ID')}
                      </td>
                      <td className="py-3 text-right font-mono tabular-nums text-emerald-400 font-semibold">
                        +{ref.commissionEarned.toLocaleString('id-ID')} Poin
                      </td>
                      <td className="py-3 text-right">
                        <span
                          className={`text-[11px] px-2 py-0.5 rounded ${
                            ref.isActiveToday
                              ? 'text-emerald-300 bg-emerald-950/40 border border-emerald-800/40'
                              : 'text-slate-500 bg-slate-950 border border-slate-800'
                          }`}
                        >
                          {ref.statusLabel}
                        </span>
                      </td>
                    </tr>
                  </React.Fragment>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
