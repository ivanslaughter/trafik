/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef, useCallback, Suspense } from 'react';
import { Navbar } from './components/Navbar';
import { HumanVerificationModal } from './components/HumanVerificationModal';
import {
  INITIAL_USER,
  INITIAL_ALL_USERS,
  INITIAL_USER_WEBSITES,
  INITIAL_COMMUNITY_WEBSITES,
} from './data/mockData';
import { UserProfile, WebsiteCampaign, AntiCheatLogEntry, GeoStatus } from './types';
import { antiCheatEngine } from './services/antiCheatEngine';
import { wpAuthService } from './services/wordpressAuthService';
import { HelpCircle, Ban, MapPin, ArrowLeft, LogIn } from 'lucide-react';
import { APP_NAME, APP_CONFIG, PAYMENTS_ENABLED, getPageTitle } from './config/appConfig';
import { AntiCheatToastContainer, AntiCheatToastItem } from './components/AntiCheatToast';
import { BrandMark } from './components/BrandMark';
import { VwsTopLine, VwsRowDivider } from './components/VwsSmartLine';
import {
  BrandLogoConfig,
  loadStoredBrandLogo,
  saveStoredBrandLogo,
  applyBrandFavicon,
} from './utils/logoBranding';
import { pushGtmPageView } from './utils/gtm';
import {
  ServerSurfSessionSnapshot,
  fetchServerSurfStatus,
  claimServerSurfCredits,
} from './utils/backgroundTimer';
import {
  captureReferralFromCurrentUrl,
  calculateReferralCommission,
  sanitizeReferralCode,
} from './utils/referral';

// Route & modal code-splitting for fast 4G mobile loading
const LandingPage = React.lazy(() =>
  import('./components/LandingPage').then((m) => ({ default: m.LandingPage }))
);
const DashboardView = React.lazy(() =>
  import('./components/DashboardView').then((m) => ({ default: m.DashboardView }))
);
const AutosurfViewer = React.lazy(() =>
  import('./components/AutosurfViewer').then((m) => ({ default: m.AutosurfViewer }))
);
const WebsitesManager = React.lazy(() =>
  import('./components/WebsitesManager').then((m) => ({ default: m.WebsitesManager }))
);
const AntiCheatConsole = React.lazy(() =>
  import('./components/AntiCheatConsole').then((m) => ({ default: m.AntiCheatConsole }))
);
const ReferralView = React.lazy(() =>
  import('./components/ReferralView').then((m) => ({ default: m.ReferralView }))
);
const UserManagementView = React.lazy(() =>
  import('./components/UserManagementView').then((m) => ({ default: m.UserManagementView }))
);
const WebsiteAuditConsole = React.lazy(() =>
  import('./components/WebsiteAuditConsole').then((m) => ({ default: m.WebsiteAuditConsole }))
);
const HelpGuideView = React.lazy(() =>
  import('./components/HelpGuideView').then((m) => ({ default: m.HelpGuideView }))
);
const UserProfileModal = React.lazy(() =>
  import('./components/UserProfileModal').then((m) => ({ default: m.UserProfileModal }))
);
const WordPressAuthModal = React.lazy(() =>
  import('./components/WordPressAuthModal').then((m) => ({ default: m.WordPressAuthModal }))
);
const PricingModal = React.lazy(() =>
  import('./components/PricingModal').then((m) => ({ default: m.PricingModal }))
);
const BrandLogoModal = React.lazy(() =>
  import('./components/BrandLogoModal').then((m) => ({ default: m.BrandLogoModal }))
);

function RouteLoadingSkeleton() {
  return (
    <div className="space-y-4 animate-pulse" aria-busy="true" aria-label="Memuat halaman">
      <div className="h-28 rounded-2xl border border-slate-800 bg-slate-900/70" />
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="h-24 rounded-xl border border-slate-800 bg-slate-900/60" />
        <div className="h-24 rounded-xl border border-slate-800 bg-slate-900/60" />
        <div className="h-24 rounded-xl border border-slate-800 bg-slate-900/60" />
        <div className="h-24 rounded-xl border border-slate-800 bg-slate-900/60" />
      </div>
    </div>
  );
}

export default function App() {
  // Capture ?ref=CODE or /ref/CODE on initial visit (persisted in localStorage for 30 days)
  const initialReferralCapture = useRef(captureReferralFromCurrentUrl());
  const [capturedReferralCode] = useState<string>(() => initialReferralCapture.current.code);

  // Public Landing Page vs Workspace State
  const [showLanding, setShowLanding] = useState<boolean>(() => {
    if (wpAuthService.isLiveBridgeActive()) return false;
    if (initialReferralCapture.current.capturedNow) return true;
    return sessionStorage.getItem('tn_entered_workspace') !== 'true';
  });

  // Navigation State
  const [currentTab, setCurrentTab] = useState<string>('dashboard');

  // Track initial render so GTM's built-in page load trigger isn't double-counted
  const hasTrackedInitialViewRef = useRef<boolean>(false);

  // Dynamic Document Title + GTM SPA virtual page view tracking
  useEffect(() => {
    const tabLabels: Record<string, string> = {
      dashboard: 'Dashboard',
      autosurf: 'Selancar Otomatis',
      websites: 'Kelola Website',
      anticheat: 'Konsol Anti-Cheat',
      referral: 'Afiliasi & Referral',
      users: 'Manajemen Pengguna',
      audit: 'Audit Kepatuhan',
      help: 'Panduan & Bantuan',
    };

    const nextTitle = showLanding ? getPageTitle() : getPageTitle(tabLabels[currentTab]);
    const nextPath = showLanding ? '/' : `/${currentTab}`;
    document.title = nextTitle;

    if (hasTrackedInitialViewRef.current) {
      pushGtmPageView(nextPath, nextTitle);
    } else {
      hasTrackedInitialViewRef.current = true;
    }
  }, [currentTab, showLanding]);

  // All Users Database
  const [allUsers, setAllUsers] = useState<UserProfile[]>(() => {
    const saved = localStorage.getItem('tn_all_users');
    if (saved) {
      try {
        return JSON.parse(saved);
      } catch {
        // fallback
      }
    }
    return INITIAL_ALL_USERS;
  });

  // Current Logged-in User Profile State
  const [user, setUser] = useState<UserProfile>(() => {
    const saved = localStorage.getItem('tn_user_profile');
    if (saved) {
      try {
        return JSON.parse(saved);
      } catch {
        // fallback
      }
    }
    return INITIAL_USER;
  });

  // Modals & Geo Status
  const [pricingModalOpen, setPricingModalOpen] = useState<boolean>(false);
  const [profileModalOpen, setProfileModalOpen] = useState<boolean>(false);
  const [brandLogoModalOpen, setBrandLogoModalOpen] = useState<boolean>(false);
  const [manualChallengeOpen, setManualChallengeOpen] = useState<boolean>(false);
  const [wpAuthModalOpen, setWpAuthModalOpen] = useState<boolean>(false);
  const [landingScrollToAuth, setLandingScrollToAuth] = useState<boolean>(
    () => !wpAuthService.isLiveBridgeActive() && initialReferralCapture.current.capturedNow
  );
  const [geoStatus, setGeoStatus] = useState<GeoStatus | null>(wpAuthService.getCachedGeoStatus());
  const [surfNotice, setSurfNotice] = useState<string>('');
  const [brandLogo, setBrandLogo] = useState<BrandLogoConfig>(() => loadStoredBrandLogo());
  const [serverSurfSession, setServerSurfSession] = useState<ServerSurfSessionSnapshot | null>(null);
  const claimedBgVisitIdsRef = useRef<Set<string>>(new Set());
  const isClaimingBgRef = useRef<boolean>(false);

  // Apply dedicated browser favicon (defaults to official ./favicon.svg, independent of header logo)
  useEffect(() => {
    applyBrandFavicon(brandLogo.faviconDataUrl || null);
  }, [brandLogo.faviconDataUrl]);

  // Pull global branding logo from public WordPress Bridge endpoint (works in Preview & Production)
  useEffect(() => {
    wpAuthService.fetchBranding().then((remote) => {
      if (!remote) return;
      setBrandLogo((current) => {
        const localTs = current.updatedAt ? Date.parse(current.updatedAt) : 0;
        const remoteTs = remote.updatedAt ? Date.parse(remote.updatedAt) : 0;
        // Prefer remote when local has no logo yet, live bridge is active, or remote is newer/equal
        if (!current.logoDataUrl || wpAuthService.isLiveBridgeActive() || remoteTs >= localTs) {
          saveStoredBrandLogo(remote);
          return remote;
        }
        return current;
      });
    });
  }, []);

  const handleSaveBrandLogo = async (
    nextConfig: BrandLogoConfig
  ): Promise<{ ok: boolean; message?: string }> => {
    setBrandLogo(nextConfig);
    saveStoredBrandLogo(nextConfig);

    if (wpAuthService.isLiveBridgeActive()) {
      const res = await wpAuthService.saveBranding(nextConfig);
      if (res.ok && res.branding) {
        setBrandLogo(res.branding);
        saveStoredBrandLogo(res.branding);
        return { ok: true, message: res.message };
      }
      return {
        ok: false,
        message:
          res.message ||
          'Logo tersimpan di browser ini, tetapi gagal menyinkronkan ke WordPress Bridge (pastikan plugin v1.4.0 aktif).',
      };
    }

    return { ok: true, message: 'Logo berhasil diterapkan!' };
  };

  // Sync users to localStorage
  useEffect(() => {
    localStorage.setItem('tn_all_users', JSON.stringify(allUsers));
  }, [allUsers]);

  useEffect(() => {
    localStorage.setItem('tn_user_profile', JSON.stringify(user));
  }, [user]);

  const lastEarnedPointsRef = useRef<number>(0);

  // Sync all data from WordPress MySQL via Plugin Bridge
  const syncFromWordPressBridge = useCallback(async () => {
    if (!wpAuthService.isLiveBridgeActive()) return;

    const me = await wpAuthService.fetchMe();
    if (!me) {
      wpAuthService.logout();
      return;
    }

    setUser(me);
    const cachedGeo = wpAuthService.getCachedGeoStatus();
    if (cachedGeo) {
      setGeoStatus(cachedGeo);
    }
    const [websitesData, logsData] = await Promise.all([
      wpAuthService.fetchWebsites(),
      wpAuthService.fetchLogs(),
    ]);

    if (websitesData) {
      setUserWebsites(websitesData.myWebsites);
      if (websitesData.communityWebsites.length > 0) {
        setCommunityWebsites(websitesData.communityWebsites);
      }
    }
    if (logsData && logsData.length > 0) {
      setAuditLogs(logsData);
    }
    if (me.role === 'admin') {
      const adminUsers = await wpAuthService.fetchAdminUsers();
      if (adminUsers) {
        setAllUsers(adminUsers);
      }
    } else {
      setAllUsers([me]);
    }
  }, []);

  useEffect(() => {
    syncFromWordPressBridge();
  }, [syncFromWordPressBridge]);

  // Keep current user updated in allUsers array + sync to WP MySQL if active
  const handleUpdateCurrentUserData = (updated: Partial<UserProfile>) => {
    const newUserData = { ...user, ...updated };
    setUser(newUserData);
    setAllUsers((prev) =>
      prev.map((u) => (u.id === newUserData.id ? newUserData : u))
    );

    if (wpAuthService.isLiveBridgeActive()) {
      wpAuthService.updateMe({ name: updated.name, city: updated.city }).then((fresh) => {
        if (fresh) setUser(fresh);
      });
    }
  };

  const handleEnterWorkspace = (targetTab = 'dashboard') => {
    sessionStorage.setItem('tn_entered_workspace', 'true');
    setLandingScrollToAuth(false);
    setCurrentTab(targetTab);
    setShowLanding(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleReturnToLanding = (focusAuth = false) => {
    sessionStorage.removeItem('tn_entered_workspace');
    setLandingScrollToAuth(focusAuth);
    setShowLanding(true);
    if (!focusAuth) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const handleWordPressLoginSuccess = (wpUserData: UserProfile) => {
    if (wpAuthService.isLiveBridgeActive()) {
      setUser(wpUserData);
      setAllUsers([wpUserData]);
      syncFromWordPressBridge();
      handleEnterWorkspace('dashboard');
      return;
    }

    const existing = allUsers.find((u) => u.email === wpUserData.email);
    if (existing) {
      const merged = { ...existing, ...wpUserData };
      setUser(merged);
      handleUpdateUserInList(merged);
    } else {
      const newWpUser: UserProfile = {
        ...wpUserData,
        id: wpUserData.id || 'usr_wp_' + Math.random().toString(36).substring(2, 7),
        lastActive: 'Mode Simulasi',
      };
      setUser(newWpUser);
      setAllUsers((prev) => [newWpUser, ...prev]);
    }
    handleEnterWorkspace('dashboard');
  };

  const handleWordPressLogout = () => {
    wpAuthService.logout();
    setUser(INITIAL_USER);
    setAllUsers(INITIAL_ALL_USERS);
    setUserWebsites(INITIAL_USER_WEBSITES);
    setCommunityWebsites(INITIAL_COMMUNITY_WEBSITES);
    handleReturnToLanding();
  };

  const handleUpdateUserInList = (updatedUser: UserProfile) => {
    setAllUsers((prev) =>
      prev.map((u) => (u.id === updatedUser.id ? updatedUser : u))
    );
    if (updatedUser.id === user.id) {
      setUser(updatedUser);
    }
    if (wpAuthService.isLiveBridgeActive()) {
      wpAuthService.updateAdminUser(updatedUser.id, updatedUser).then((fresh) => {
        if (fresh) {
          setAllUsers((prev) => prev.map((u) => (u.id === fresh.id ? fresh : u)));
          if (fresh.id === user.id) setUser(fresh);
        }
      });
    }
  };

  const handleAddUser = (newUser: UserProfile) => {
    setAllUsers((prev) => [newUser, ...prev]);
    if (wpAuthService.isLiveBridgeActive()) {
      wpAuthService.createAdminUser(newUser).then((created) => {
        if (created) {
          setAllUsers((prev) => [created, ...prev.filter((u) => u.id !== newUser.id)]);
        }
      });
    }
  };

  const handleSwitchUser = async (userId: string) => {
    if (user.role !== 'admin' && !wpAuthService.hasAdminReturnToken()) {
      return;
    }

    if (wpAuthService.isLiveBridgeActive()) {
      const res = await wpAuthService.impersonateUser(userId);
      if (res.success && res.user) {
        setUser(res.user);
        setCurrentTab('dashboard');
        await syncFromWordPressBridge();
      }
      return;
    }

    const targetUser = allUsers.find((u) => u.id === userId);
    if (targetUser) {
      setUser(targetUser);
    }
  };

  const handleReturnToAdmin = async () => {
    const adminUser = await wpAuthService.returnToAdminSession();
    if (adminUser) {
      setUser(adminUser);
      setCurrentTab('users');
      await syncFromWordPressBridge();
    }
  };

  // User's Submitted Websites
  const [userWebsites, setUserWebsites] = useState<WebsiteCampaign[]>(() => {
    const saved = localStorage.getItem('tn_user_websites');
    if (saved) {
      try {
        return JSON.parse(saved);
      } catch {
        // fallback
      }
    }
    return INITIAL_USER_WEBSITES;
  });

  // Pool of Community Websites for Surfing
  const [communityWebsites, setCommunityWebsites] = useState<WebsiteCampaign[]>(
    INITIAL_COMMUNITY_WEBSITES
  );

  // Anti-Cheat Audit Logs
  const [auditLogs, setAuditLogs] = useState<AntiCheatLogEntry[]>(() => [
    {
      id: 'log_seed_1',
      timestamp: Date.now() - 1000 * 60 * 3,
      type: 'HEARTBEAT_VERIFIED',
      title: 'Heartbeat Integritas Valid',
      details:
        'Token detak selancar ke-#18 terverifikasi. Tab fokus aktif di layar pengguna, entropi gerakan 82%, tidak ada manipulasi waktu.',
      severity: 'info',
      metricValue: 'Seq #18 · Entropi 82%',
    },
    {
      id: 'log_seed_2',
      timestamp: Date.now() - 1000 * 60 * 7,
      type: 'POINT_CREDITED',
      title: `+1.00 Poin ${APP_NAME} Dikreditkan`,
      details:
        'Kunjungan 30 detik selesai dengan seluruh cek integritas lolos untuk situs: "Portal Edukasi Digital Nusantara".',
      severity: 'info',
      metricValue: '+1.00 Poin',
    },
    {
      id: 'log_seed_3',
      timestamp: Date.now() - 1000 * 60 * 14,
      type: 'HUMAN_POP_PASSED',
      title: 'Verifikasi Keberadaan Manusia Berhasil',
      details:
        'Tantangan Proof-of-Presence dijawab dengan benar. Sesi selancar diverifikasi asli (bukan bot otomatis).',
      severity: 'info',
      metricValue: 'Verifikasi Lolos',
    },
    {
      id: 'log_seed_4',
      timestamp: Date.now() - 1000 * 60 * 25,
      type: 'FRAME_BUST_INTERCEPTED',
      title: 'Percobaan Frame-Busting Dicegah',
      details:
        'Sandbox HTML5 berhasil menahan skrip pembajak jendela induk yang mencoba memotong antrean selancar.',
      severity: 'warning',
      metricValue: 'Sandbox HTML5',
    },
  ]);

  // Real-Time Anti-Cheat Toast Notifications
  const [antiCheatToasts, setAntiCheatToasts] = useState<AntiCheatToastItem[]>([]);
  const currentTabRef = useRef<string>(currentTab);
  currentTabRef.current = currentTab;

  useEffect(() => {
    if (currentTab !== 'autosurf' && currentTab !== 'anticheat') {
      setAntiCheatToasts([]);
    }
  }, [currentTab]);

  // Subscribe to real-time Anti-Cheat Engine events
  useEffect(() => {
    const unsubscribe = antiCheatEngine.subscribe((entry: AntiCheatLogEntry) => {
      setAuditLogs((prev) => [entry, ...prev.slice(0, 49)]); // Keep last 50 logs

      if (wpAuthService.isLiveBridgeActive() && entry.type !== 'HEARTBEAT_VERIFIED') {
        wpAuthService.pushLog(entry);
      }

      // Only show real-time anti-cheat toast notifications during Surf Mode or manual Anti-Cheat Console tests
      const activeView = currentTabRef.current;
      if (activeView !== 'autosurf' && activeView !== 'anticheat') {
        return;
      }

      // Real-time Anti-Cheat Toast Notification:
      // Trigger toast whenever suspicious activity (warning or critical severity) is detected
      if (entry.severity === 'warning' || entry.severity === 'critical') {
        const newToast: AntiCheatToastItem = {
          id: entry.id || `toast_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
          log: entry,
          createdAt: Date.now(),
          durationMs: entry.severity === 'critical' ? 8500 : 6500,
        };

        setAntiCheatToasts((prev) => {
          // Avoid duplicate identical toasts within 2 seconds
          const isDuplicate = prev.some(
            (t) => t.log.title === entry.title && Date.now() - t.createdAt < 2000
          );
          if (isDuplicate) return prev;
          // Keep maximum 3 stacked toasts to maintain clean visual aesthetic
          return [newToast, ...prev.slice(0, 2)];
        });
      }
    });

    return () => {
      unsubscribe();
    };
  }, []);

  // Handlers for Anti-Cheat Toast Notifications
  const handleDismissAntiCheatToast = (id: string) => {
    setAntiCheatToasts((prev) => prev.filter((t) => t.id !== id));
  };

  const handleDismissAllAntiCheatToasts = () => {
    setAntiCheatToasts([]);
  };

  const handleInspectAntiCheatToast = (log: AntiCheatLogEntry) => {
    setCurrentTab('anticheat');
    setAntiCheatToasts((prev) => prev.filter((t) => t.log.id !== log.id));
  };

  const currentUserRef = useRef<UserProfile>(user);
  currentUserRef.current = user;

  // Local-mode 15% lifetime affiliate commission credit (Live WP Bridge handles this atomically in MySQL /surf/complete)
  const applyLocalSurfAndReferralCredit = useCallback(
    (earnedPoints: number, hitsIncrement: number, durationIncrement: number) => {
      const snapshot = currentUserRef.current;
      const commission = calculateReferralCommission(earnedPoints);
      const isLocalMode = !wpAuthService.isLiveBridgeActive();
      const hasReferrer = Boolean(snapshot.referredByUserId || snapshot.referredByCode);

      setUser((prev) => ({
        ...prev,
        points: Number((prev.points + earnedPoints).toFixed(2)),
        totalHitsGiven: prev.totalHitsGiven + hitsIncrement,
        dailySurfedSeconds: prev.dailySurfedSeconds + durationIncrement,
        referralCommissionGenerated:
          isLocalMode && hasReferrer && commission > 0
            ? Number(((prev.referralCommissionGenerated ?? 0) + commission).toFixed(2))
            : prev.referralCommissionGenerated,
      }));

      if (isLocalMode) {
        const refCodeUpper = (snapshot.referredByCode || '').trim().toUpperCase();
        setAllUsers((users) =>
          users.map((u) => {
            if (u.id === snapshot.id) {
              return {
                ...u,
                points: Number((u.points + earnedPoints).toFixed(2)),
                totalHitsGiven: u.totalHitsGiven + hitsIncrement,
                dailySurfedSeconds: u.dailySurfedSeconds + durationIncrement,
                referralCommissionGenerated:
                  hasReferrer && commission > 0
                    ? Number(((u.referralCommissionGenerated ?? 0) + commission).toFixed(2))
                    : u.referralCommissionGenerated,
              };
            }
            if (
              hasReferrer &&
              commission > 0 &&
              u.status !== 'suspended' &&
              ((snapshot.referredByUserId && u.id === snapshot.referredByUserId) ||
                (refCodeUpper && u.referralCode.trim().toUpperCase() === refCodeUpper))
            ) {
              return {
                ...u,
                points: Number((u.points + commission).toFixed(2)),
                referralPointsEarned: Number((u.referralPointsEarned + commission).toFixed(2)),
              };
            }
            return u;
          })
        );
      }
    },
    []
  );

  // Handlers for Surfing & Points
  const handleAwardPoints = (earnedPoints: number, _siteTitle: string) => {
    lastEarnedPointsRef.current = earnedPoints;
    applyLocalSurfAndReferralCredit(earnedPoints, 1, 30);
  };

  const handleDeductSitePoints = (siteId: string, cost: number) => {
    const targetSite = communityWebsites.find((s) => s.id === siteId);
    const actualDuration = targetSite?.durationSec || 30;

    setCommunityWebsites((prev) =>
      prev.map((site) => {
        if (site.id === siteId) {
          const newAllocated = Math.max(0, site.allocatedPoints - cost);
          return {
            ...site,
            allocatedPoints: newAllocated,
            hitsDeliveredToday: site.hitsDeliveredToday + 1,
            totalHitsDelivered: site.totalHitsDelivered + 1,
            status: newAllocated < cost ? 'depleted' : site.status,
          };
        }
        return site;
      })
    );

    if (wpAuthService.isLiveBridgeActive()) {
      wpAuthService
        .completeSurf({
          siteId,
          earnedPoints: lastEarnedPointsRef.current,
          cost,
          durationSec: actualDuration,
        })
        .then((res) => {
          if (res?.geoBlocked) {
            setSurfNotice(res.error || 'Sesi selancar dibatasi khusus IP Indonesia tanpa VPN.');
            wpAuthService.checkGeoAccess(true).then((g) => setGeoStatus(g));
            return;
          }
          if (res?.user) setUser(res.user);
          if (res?.campaign) {
            const updated = res.campaign;
            setCommunityWebsites((prev) =>
              prev.map((s) => (s.id === updated.id ? updated : s))
            );
            setUserWebsites((prev) =>
              prev.map((s) => (s.id === updated.id ? updated : s))
            );
          }
        });
    }
  };

  // Global background surf session synchronizer:
  // Claims any visits completed by the server runner while the user switched tabs,
  // navigated to another view, closed the browser, or ran an AI Agent (e.g. AntiGravity).
  const userIdRef = useRef<string>(user.id);
  userIdRef.current = user.id;

  const syncBackgroundSurfSession = useCallback(async (): Promise<ServerSurfSessionSnapshot | null> => {
    const activeUserId = userIdRef.current;
    if (!activeUserId) return null;

    const status = await fetchServerSurfStatus(activeUserId);
    if (!status) {
      setServerSurfSession(null);
      return null;
    }

    setServerSurfSession(status);

    if (status.pendingCredits.length > 0 && !isClaimingBgRef.current) {
      isClaimingBgRef.current = true;
      try {
        const lastVisitId = status.pendingCredits[status.pendingCredits.length - 1]?.visitId;
        const { claimed, session: updatedSession } = await claimServerSurfCredits(
          activeUserId,
          lastVisitId
        );
        if (updatedSession) {
          setServerSurfSession(updatedSession);
        }

        const freshCredits = claimed.filter((c) => !claimedBgVisitIdsRef.current.has(c.visitId));
        if (freshCredits.length > 0) {
          freshCredits.forEach((c) => claimedBgVisitIdsRef.current.add(c.visitId));
          const totalEarned = freshCredits.reduce((sum, c) => sum + c.earnedPoints, 0);
          const totalDuration = freshCredits.reduce((sum, c) => sum + c.durationSec, 0);

          lastEarnedPointsRef.current = freshCredits[freshCredits.length - 1].earnedPoints;
          applyLocalSurfAndReferralCredit(totalEarned, freshCredits.length, totalDuration);

          setCommunityWebsites((prev) =>
            prev.map((site) => {
              const matching = freshCredits.filter((c) => c.siteId === site.id);
              if (matching.length === 0) return site;
              const costSum = matching.reduce((sum, c) => sum + c.pointsCost, 0);
              const newAllocated = Math.max(0, site.allocatedPoints - costSum);
              return {
                ...site,
                allocatedPoints: newAllocated,
                hitsDeliveredToday: site.hitsDeliveredToday + matching.length,
                totalHitsDelivered: site.totalHitsDelivered + matching.length,
                status: newAllocated < site.pointsCostPerVisit ? 'depleted' : site.status,
              };
            })
          );

          freshCredits.forEach((credit) => {
            antiCheatEngine.recordPointCredit(credit.earnedPoints, credit.siteTitle);
          });
        }
        return updatedSession ?? status;
      } finally {
        isClaimingBgRef.current = false;
      }
    }

    return status;
  }, []);

  useEffect(() => {
    if (showLanding) return;

    void syncBackgroundSurfSession();
    const intervalMs = currentTab === 'autosurf' ? 4000 : 10000;
    const poller = window.setInterval(() => {
      void syncBackgroundSurfSession();
    }, intervalMs);

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        void syncBackgroundSurfSession();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      window.clearInterval(poller);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [showLanding, currentTab, syncBackgroundSurfSession]);

  const handleAddWebsite = (
    newSiteData: Omit<
      WebsiteCampaign,
      'id' | 'createdAt' | 'hitsDeliveredToday' | 'totalHitsDelivered'
    >
  ) => {
    const tempId = 'site_' + Math.random().toString(36).substring(2, 9);
    const newSite: WebsiteCampaign = {
      ...newSiteData,
      id: tempId,
      hitsDeliveredToday: 0,
      totalHitsDelivered: 0,
      createdAt: new Date().toISOString().split('T')[0],
    };

    // Deduct initial allocated points from balance
    setUser((prev) => ({
      ...prev,
      points: prev.points - newSiteData.allocatedPoints,
    }));

    setUserWebsites((prev) => [newSite, ...prev]);

    // Also add to community surf pool so it can be seen
    setCommunityWebsites((prev) => [newSite, ...prev]);

    if (wpAuthService.isLiveBridgeActive()) {
      wpAuthService.createWebsite(newSiteData).then((res) => {
        if (res?.website && res?.user) {
          const createdSite = res.website;
          setUser(res.user);
          setUserWebsites((prev) => prev.map((s) => (s.id === tempId ? createdSite : s)));
          setCommunityWebsites((prev) => prev.map((s) => (s.id === tempId ? createdSite : s)));
        } else if (res?.error) {
          setUser((prev) => ({
            ...prev,
            points: prev.points + newSiteData.allocatedPoints,
          }));
          setUserWebsites((prev) => prev.filter((s) => s.id !== tempId));
          setCommunityWebsites((prev) => prev.filter((s) => s.id !== tempId));
        }
      });
    }
  };

  const handleUpdateWebsite = async (
    siteId: string,
    updates: Partial<WebsiteCampaign>
  ): Promise<{ ok: boolean; error?: string }> => {
    const previousSite = userWebsites.find((s) => s.id === siteId);
    if (!previousSite) {
      return { ok: false, error: 'Website tidak ditemukan.' };
    }

    const updatedSite: WebsiteCampaign = {
      ...previousSite,
      ...updates,
      id: previousSite.id,
      createdAt: previousSite.createdAt,
      hitsDeliveredToday: previousSite.hitsDeliveredToday,
      totalHitsDelivered: previousSite.totalHitsDelivered,
      allocatedPoints: previousSite.allocatedPoints,
    };

    setUserWebsites((prev) => prev.map((s) => (s.id === siteId ? updatedSite : s)));
    setCommunityWebsites((prev) => prev.map((s) => (s.id === siteId ? updatedSite : s)));

    if (wpAuthService.isLiveBridgeActive()) {
      const res = await wpAuthService.updateWebsiteDetails(siteId, updates);
      if (res?.website) {
        const syncedSite = res.website;
        setUserWebsites((prev) => prev.map((s) => (s.id === siteId ? syncedSite : s)));
        setCommunityWebsites((prev) => prev.map((s) => (s.id === siteId ? syncedSite : s)));
        if (res.user) setUser(res.user);
        return { ok: true };
      }
      if (res?.error) {
        setUserWebsites((prev) => prev.map((s) => (s.id === siteId ? previousSite : s)));
        setCommunityWebsites((prev) => prev.map((s) => (s.id === siteId ? previousSite : s)));
        return { ok: false, error: res.error };
      }
    }

    return { ok: true };
  };

  const handleToggleWebsiteStatus = (siteId: string) => {
    setUserWebsites((prev) =>
      prev.map((s) => {
        if (s.id === siteId) {
          const newStatus = s.status === 'active' ? 'paused' : 'active';
          return { ...s, status: newStatus };
        }
        return s;
      })
    );

    if (wpAuthService.isLiveBridgeActive()) {
      wpAuthService.updateWebsiteAction(siteId, { action: 'toggle_status' }).then((res) => {
        if (res?.website) {
          setUserWebsites((prev) => prev.map((s) => (s.id === siteId ? res.website : s)));
          setCommunityWebsites((prev) => prev.map((s) => (s.id === siteId ? res.website : s)));
        }
      });
    }
  };

  const handleDeleteWebsite = (siteId: string) => {
    const site = userWebsites.find((s) => s.id === siteId);
    if (!site) return;

    // Refund remaining allocated points back to user
    if (site.allocatedPoints > 0) {
      setUser((prev) => ({
        ...prev,
        points: prev.points + site.allocatedPoints,
      }));
    }

    setUserWebsites((prev) => prev.filter((s) => s.id !== siteId));
    setCommunityWebsites((prev) => prev.filter((s) => s.id !== siteId));

    if (wpAuthService.isLiveBridgeActive()) {
      wpAuthService.deleteWebsite(siteId).then((res) => {
        if (res?.user) setUser(res.user);
      });
    }
  };

  const handleAddPointsToSite = (siteId: string, amount: number) => {
    if (user.points < amount) return;

    setUser((prev) => ({
      ...prev,
      points: prev.points - amount,
    }));

    setUserWebsites((prev) =>
      prev.map((s) => {
        if (s.id === siteId) {
          return {
            ...s,
            allocatedPoints: s.allocatedPoints + amount,
            status: s.status === 'depleted' ? 'active' : s.status,
          };
        }
        return s;
      })
    );

    if (wpAuthService.isLiveBridgeActive()) {
      wpAuthService.updateWebsiteAction(siteId, { action: 'add_points', amount }).then((res) => {
        if (res) {
          setUser(res.user);
          setUserWebsites((prev) => prev.map((s) => (s.id === siteId ? res.website : s)));
          setCommunityWebsites((prev) => prev.map((s) => (s.id === siteId ? res.website : s)));
        }
      });
    }
  };

  const handleAddUserPoints = (amount: number) => {
    setUser((prev) => ({
      ...prev,
      points: prev.points + amount,
    }));
    if (wpAuthService.isLiveBridgeActive()) {
      wpAuthService.updateMe({ addPoints: amount }).then((fresh) => {
        if (fresh) setUser(fresh);
      });
    }
  };

  const handleUpgradeToVip = () => {
    setUser((prev) => ({
      ...prev,
      membership: 'pro_nusantara',
      surfRatio: 1.0, // 100% full ratio
    }));
    if (wpAuthService.isLiveBridgeActive()) {
      wpAuthService.updateMe({ upgradeVip: true }).then((fresh) => {
        if (fresh) setUser(fresh);
      });
    }
  };

  const handleApproveWebsite = (siteId: string) => {
    setCommunityWebsites((prev) =>
      prev.map((s) =>
        s.id === siteId
          ? {
              ...s,
              auditStatus: 'approved',
              status: 'active',
              auditScore: 0,
              auditNotes: 'Disetujui oleh Administrator. Konten aman.',
            }
          : s
      )
    );
    setUserWebsites((prev) =>
      prev.map((s) =>
        s.id === siteId
          ? {
              ...s,
              auditStatus: 'approved',
              status: 'active',
              auditScore: 0,
              auditNotes: 'Disetujui oleh Administrator. Konten aman.',
            }
          : s
      )
    );

    if (wpAuthService.isLiveBridgeActive()) {
      wpAuthService.updateWebsiteAction(siteId, { action: 'approve' });
    }
  };

  const handleRejectWebsite = (siteId: string, reason: string) => {
    setCommunityWebsites((prev) =>
      prev.map((s) =>
        s.id === siteId
          ? {
              ...s,
              auditStatus: 'rejected',
              status: 'paused',
              auditScore: 100,
              auditNotes: reason,
            }
          : s
      )
    );
    setUserWebsites((prev) =>
      prev.map((s) =>
        s.id === siteId
          ? {
              ...s,
              auditStatus: 'rejected',
              status: 'paused',
              auditScore: 100,
              auditNotes: reason,
            }
          : s
      )
    );

    if (wpAuthService.isLiveBridgeActive()) {
      wpAuthService.updateWebsiteAction(siteId, { action: 'reject', reason });
    }
  };

  const handleQuarantineWebsite = (siteId: string, reason: string) => {
    setCommunityWebsites((prev) =>
      prev.map((s) =>
        s.id === siteId
          ? { ...s, auditStatus: 'flagged', auditNotes: reason }
          : s
      )
    );
    setUserWebsites((prev) =>
      prev.map((s) =>
        s.id === siteId
          ? { ...s, auditStatus: 'flagged', auditNotes: reason }
          : s
      )
    );

    if (wpAuthService.isLiveBridgeActive()) {
      wpAuthService.updateWebsiteAction(siteId, { action: 'quarantine', reason });
    }
  };

  const handleReportWebsite = (siteId: string, reason: string) => {
    setCommunityWebsites((prev) =>
      prev.map((s) => {
        if (s.id === siteId) {
          const newReportCount = (s.reportedCount || 0) + 1;
          return {
            ...s,
            reportedCount: newReportCount,
            auditStatus: 'flagged',
            auditNotes: `Dilaporkan peselancar (${newReportCount}x): ${reason}. Diisolasi untuk audit kepatuhan.`,
          };
        }
        return s;
      })
    );

    const logEntry: AntiCheatLogEntry = {
      id: 'log_' + Math.random().toString(36).substring(2, 9),
      timestamp: Date.now(),
      type: 'FRAME_BUST_INTERCEPTED',
      title: 'Laporan Pelanggaran Konten Diterima',
      details: `Website #${siteId} dilaporkan oleh peselancar dengan alasan: "${reason}". Situs otomatis dikarantina dari rotasi selancar demi pencegahan judi online / 18+.`,
      severity: 'warning',
      metricValue: 'Karantina Otomatis',
    };
    setAuditLogs((prev) => [logEntry, ...prev]);

    if (wpAuthService.isLiveBridgeActive()) {
      wpAuthService.updateWebsiteAction(siteId, { action: 'report', reason });
      wpAuthService.pushLog(logEntry);
    }
  };

  const handleOpenSurfing = async () => {
    setSurfNotice('');
    if (user.status === 'suspended') {
      setSurfNotice('Akun Anda ditangguhkan karena pelanggaran anti-cheat. Tidak dapat berselancar.');
      return;
    }

    if (wpAuthService.isLiveBridgeActive()) {
      const checkedGeo = await wpAuthService.checkGeoAccess();
      setGeoStatus(checkedGeo);
      if (!checkedGeo.allowed && !checkedGeo.adminBypass && user.role !== 'admin') {
        setSurfNotice(
          checkedGeo.message || 'Akses selancar hanya tersedia untuk koneksi IP Indonesia tanpa VPN.'
        );
        return;
      }
    }

    setCurrentTab('autosurf');
  };

  if (showLanding) {
    return (
      <Suspense fallback={<div className="min-h-screen bg-slate-950" />}>
        <LandingPage
          currentUser={user}
          brandLogo={brandLogo}
          isLiveConnected={wpAuthService.isLiveBridgeActive()}
          initialScrollToAuth={landingScrollToAuth}
          initialReferralCode={capturedReferralCode}
          onEnterWorkspace={handleEnterWorkspace}
          onAuthenticatedUser={(authedUser, meta) => {
            if (wpAuthService.isLiveBridgeActive()) {
              setUser(authedUser);
              setAllUsers((prev) => {
                const exists = prev.some((u) => u.email === authedUser.email);
                return exists
                  ? prev.map((u) => (u.email === authedUser.email ? authedUser : u))
                  : [authedUser, ...prev];
              });
              syncFromWordPressBridge();
              return;
            }

            const refCode = sanitizeReferralCode(meta?.referralCode || authedUser.referredByCode);
            const matchedReferrer =
              meta?.isNewRegistration && refCode
                ? allUsers.find(
                    (candidate) =>
                      candidate.id !== authedUser.id &&
                      candidate.email.toLowerCase() !== authedUser.email.toLowerCase() &&
                      candidate.referralCode.trim().toUpperCase() === refCode
                  )
                : undefined;

            const finalUser: UserProfile = matchedReferrer
              ? {
                  ...authedUser,
                  referredByCode: matchedReferrer.referralCode,
                  referredByUserId: matchedReferrer.id,
                  referralCommissionGenerated: authedUser.referralCommissionGenerated ?? 0,
                }
              : authedUser;

            setUser(finalUser);
            setAllUsers((prev) => {
              const updatedList = prev.map((u) => {
                if (u.email === finalUser.email) return finalUser;
                if (matchedReferrer && u.id === matchedReferrer.id) {
                  return {
                    ...u,
                    referredCount: (u.referredCount || 0) + 1,
                  };
                }
                return u;
              });
              const exists = prev.some((u) => u.email === finalUser.email);
              return exists ? updatedList : [finalUser, ...updatedList];
            });
          }}
        />
      </Suspense>
    );
  }

  const isGuestDemoMode = !wpAuthService.isLiveBridgeActive();

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col font-sans">
      {/* Strict 3-Zone Top Bar */}
      <Navbar
        currentTab={currentTab}
        onSelectTab={setCurrentTab}
        user={user}
        brandLogo={brandLogo}
        isSurfing={currentTab === 'autosurf'}
        onToggleSurfing={() => {
          if (currentTab === 'autosurf') {
            setCurrentTab('dashboard');
            return;
          }
          handleOpenSurfing();
        }}
        onOpenPricing={() => {
          if (PAYMENTS_ENABLED) {
            setPricingModalOpen(true);
          } else {
            handleOpenSurfing();
          }
        }}
        onOpenProfile={() => setProfileModalOpen(true)}
      />

      {/* Demo Preview Bar for Logged-Out / New Visitors with Quick Back to Landing & Signup */}
      {isGuestDemoMode && (
        <div className="bg-slate-900/95 border-b border-emerald-500/25 px-4 sm:px-6 lg:px-8 py-2 text-xs">
          <div className="mx-auto max-w-7xl flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => handleReturnToLanding(false)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-slate-700 bg-slate-800/80 hover:bg-slate-700 hover:border-slate-600 text-slate-100 font-medium transition-colors cursor-pointer shrink-0"
              >
                <ArrowLeft className="w-3.5 h-3.5 text-emerald-400" />
                <span>Kembali ke Beranda</span>
              </button>
              <span className="text-slate-400 hidden sm:inline truncate">
                Mode Pratinjau Demo — Jelajahi fitur dasbor sebelum mendaftar akun gratis.
              </span>
            </div>

            <button
              type="button"
              onClick={() => handleReturnToLanding(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-md bg-emerald-600 hover:bg-emerald-500 text-white font-semibold transition-colors cursor-pointer shrink-0"
            >
              <LogIn className="w-3.5 h-3.5" />
              <span>Login / Register Gratis</span>
            </button>
          </div>
        </div>
      )}

      {surfNotice && (
        <div className="bg-rose-950/90 border-b border-rose-800/80 px-4 py-2.5 text-xs text-rose-200">
          <div className="mx-auto max-w-7xl flex items-center justify-between gap-4">
            <div className="flex items-center gap-2">
              <MapPin className="w-4 h-4 text-rose-400 shrink-0" />
              <span>{surfNotice}</span>
            </div>
            <button
              type="button"
              onClick={() => setSurfNotice('')}
              className="text-rose-300 hover:text-white font-semibold cursor-pointer shrink-0"
            >
              Tutup
            </button>
          </div>
        </div>
      )}

      {/* Real-time Floating Anti-Cheat Toast Notifications */}
      <AntiCheatToastContainer
        toasts={antiCheatToasts}
        onDismiss={handleDismissAntiCheatToast}
        onDismissAll={handleDismissAllAntiCheatToasts}
        onInspect={handleInspectAntiCheatToast}
      />

      {/* Admin Impersonation Return Banner */}
      {wpAuthService.hasAdminReturnToken() && (
        <div className="bg-amber-950/80 border-b border-amber-700/60 px-4 py-2.5 text-xs text-amber-200">
          <div className="mx-auto max-w-7xl flex items-center justify-between gap-4">
            <span>
              Mode Peninjauan Admin: Anda sedang login sebagai <strong>{user.name}</strong> ({user.email}).
            </span>
            <button
              onClick={handleReturnToAdmin}
              className="px-3 py-1 rounded-md bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold cursor-pointer shrink-0 transition-colors"
            >
              Kembali ke Akun Admin
            </button>
          </div>
        </div>
      )}

      {/* Account Suspended Alert Banner (if user is banned) */}
      {user.status === 'suspended' && (
        <div className="bg-rose-950/90 border-b border-rose-800/80 px-4 py-3 text-xs text-rose-200">
          <div className="mx-auto max-w-7xl flex items-center justify-between gap-4">
            <div className="flex items-center gap-2">
              <Ban className="w-4 h-4 text-rose-400 shrink-0" />
              <span>
                <strong>Akun Ditangguhkan:</strong> {user.suspendReason || 'Terdeteksi aktivitas mencurigakan oleh sistem anti-cheat.'}
              </span>
            </div>
            {user.role === 'admin' && (
              <button
                onClick={() => setProfileModalOpen(true)}
                className="text-white underline underline-offset-2 hover:text-rose-300 font-semibold cursor-pointer shrink-0"
              >
                Kelola Akun
              </button>
            )}
          </div>
        </div>
      )}

      {/* Main Content Area (Route-Level Code Split for 4G Speed) */}
      <main className="flex-1 mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
        <Suspense fallback={<RouteLoadingSkeleton />}>
          {currentTab === 'dashboard' && (
            <DashboardView
              user={user}
              websites={userWebsites}
              logs={auditLogs}
              onStartSurfing={handleOpenSurfing}
              onOpenWebsites={() => setCurrentTab('websites')}
              onOpenAntiCheat={() => setCurrentTab('anticheat')}
              onOpenPricing={() => setPricingModalOpen(true)}
              onOpenHelp={() => setCurrentTab('help')}
              onRefreshDashboardData={syncFromWordPressBridge}
            />
          )}

          {currentTab === 'autosurf' && (
            <AutosurfViewer
              user={user}
              websites={communityWebsites}
              geoStatus={geoStatus}
              serverSession={serverSurfSession}
              onServerSessionUpdate={setServerSurfSession}
              onSyncServerSession={syncBackgroundSurfSession}
              onAwardPoints={handleAwardPoints}
              onDeductSitePoints={handleDeductSitePoints}
              onOpenPricing={() => setPricingModalOpen(true)}
              onReportWebsite={handleReportWebsite}
            />
          )}

          {currentTab === 'websites' && (
            <WebsitesManager
              user={user}
              websites={userWebsites}
              onAddWebsite={handleAddWebsite}
              onUpdateWebsite={handleUpdateWebsite}
              onToggleStatus={handleToggleWebsiteStatus}
              onDeleteWebsite={handleDeleteWebsite}
              onAddPointsToSite={handleAddPointsToSite}
              onOpenPricing={() => setPricingModalOpen(true)}
              onOpenAuditConsole={() => setCurrentTab('audit')}
            />
          )}

          {currentTab === 'audit' && (
            <WebsiteAuditConsole
              websites={communityWebsites}
              onApproveWebsite={handleApproveWebsite}
              onRejectWebsite={handleRejectWebsite}
              onQuarantineWebsite={handleQuarantineWebsite}
            />
          )}

          {currentTab === 'anticheat' && (
            <AntiCheatConsole
              logs={auditLogs}
              onTriggerChallenge={() => setManualChallengeOpen(true)}
            />
          )}

          {currentTab === 'referral' && (
            <ReferralView
              user={user}
              allUsers={allUsers}
              onRefreshUser={syncFromWordPressBridge}
            />
          )}

          {currentTab === 'users' && user.role === 'admin' && (
            <UserManagementView
              users={allUsers}
              currentUser={user}
              onUpdateUser={handleUpdateUserInList}
              onAddUser={handleAddUser}
              onSwitchUser={handleSwitchUser}
              onOpenWordPressAuth={() => setWpAuthModalOpen(true)}
            />
          )}

          {currentTab === 'users' && user.role !== 'admin' && (
            <DashboardView
              user={user}
              websites={userWebsites}
              logs={auditLogs}
              onStartSurfing={handleOpenSurfing}
              onOpenWebsites={() => setCurrentTab('websites')}
              onOpenAntiCheat={() => setCurrentTab('anticheat')}
              onOpenPricing={() => setPricingModalOpen(true)}
              onOpenHelp={() => setCurrentTab('help')}
              onRefreshDashboardData={syncFromWordPressBridge}
            />
          )}

          {currentTab === 'help' && (
            <HelpGuideView
              user={user}
              onStartSurfing={handleOpenSurfing}
              onOpenWebsites={() => setCurrentTab('websites')}
              onOpenAntiCheat={() => setCurrentTab('anticheat')}
              onOpenAudit={() => setCurrentTab('audit')}
              onOpenReferral={() => setCurrentTab('referral')}
              onOpenPricing={() => setPricingModalOpen(true)}
            />
          )}
        </Suspense>
      </main>

      {/* Lazy-Loaded Modals */}
      <Suspense fallback={null}>
        {profileModalOpen && (
          <UserProfileModal
            isOpen={profileModalOpen}
            onClose={() => setProfileModalOpen(false)}
            user={user}
            allUsers={allUsers}
            geoStatus={geoStatus}
            isLiveConnected={wpAuthService.isLiveBridgeActive()}
            canReturnToAdmin={wpAuthService.hasAdminReturnToken()}
            onUpdateProfile={handleUpdateCurrentUserData}
            onSwitchUser={handleSwitchUser}
            onReturnToAdmin={handleReturnToAdmin}
            onOpenWordPressAuth={() => setWpAuthModalOpen(true)}
            onOpenBrandLogo={() => setBrandLogoModalOpen(true)}
            onReturnToLanding={() => handleReturnToLanding(false)}
            onOpenHelp={() => setCurrentTab('help')}
            onLogout={handleWordPressLogout}
          />
        )}

        {brandLogoModalOpen && user.role === 'admin' && (
          <BrandLogoModal
            isOpen={brandLogoModalOpen}
            onClose={() => setBrandLogoModalOpen(false)}
            brandLogo={brandLogo}
            isLiveConnected={wpAuthService.isLiveBridgeActive()}
            onSaveBrandLogo={handleSaveBrandLogo}
          />
        )}

        {wpAuthModalOpen && (
          <WordPressAuthModal
            isOpen={wpAuthModalOpen}
            onClose={() => setWpAuthModalOpen(false)}
            currentUser={user}
            onWordPressLoginSuccess={handleWordPressLoginSuccess}
            onWordPressLogout={handleWordPressLogout}
          />
        )}

        {PAYMENTS_ENABLED && pricingModalOpen && (
          <PricingModal
            isOpen={pricingModalOpen}
            onClose={() => setPricingModalOpen(false)}
            user={user}
            onAddUserPoints={handleAddUserPoints}
            onUpgradeToVip={handleUpgradeToVip}
          />
        )}
      </Suspense>

      {/* Manual PoP Verification Modal */}
      <HumanVerificationModal
        isOpen={manualChallengeOpen}
        onVerify={(passed) => {
          setManualChallengeOpen(false);
          antiCheatEngine.recordHumanVerificationResult(passed);
        }}
        reason="Uji Coba Verifikasi Keberadaan Manusia (Manual)"
      />

      {/* Clean, Understated Footer conforming to Anti-Slop Guidelines */}
      <footer className="relative bg-slate-950 py-8 px-4 sm:px-6 lg:px-8 text-xs text-slate-500">
        <VwsTopLine bleed={false} />
        <div className="mx-auto max-w-7xl">
          <div className="flex flex-col sm:flex-row items-center justify-between gap-4">
            <div className="flex flex-col items-center sm:items-start gap-1.5">
              <BrandMark brandLogo={brandLogo} size="footer" />
              <span>{APP_CONFIG.tagline}</span>
            </div>

            <div className="flex flex-wrap items-center gap-4 text-slate-400">
              <button
                onClick={() => handleReturnToLanding(false)}
                className="hover:text-slate-200 transition-colors cursor-pointer"
              >
                Beranda
              </button>
              <button
                onClick={() => setCurrentTab('audit')}
                className="hover:text-slate-200 transition-colors cursor-pointer text-rose-400/90 font-medium"
              >
                Audit Kepatuhan (Anti-Judi/18+)
              </button>
              {user.role === 'admin' && (
                <button
                  onClick={() => setCurrentTab('users')}
                  className="hover:text-slate-200 transition-colors cursor-pointer"
                >
                  Manajemen Pengguna
                </button>
              )}
              <button
                onClick={() => setCurrentTab('anticheat')}
                className="hover:text-slate-200 transition-colors cursor-pointer"
              >
                Integritas Anti-Cheat
              </button>
              <button
                onClick={() => setCurrentTab('referral')}
                className="hover:text-slate-200 transition-colors cursor-pointer"
              >
                Program Afiliasi
              </button>
              {PAYMENTS_ENABLED && (
                <button
                  onClick={() => setPricingModalOpen(true)}
                  className="hover:text-slate-200 transition-colors cursor-pointer"
                >
                  Tarif & Beli Poin
                </button>
              )}
              <button
                onClick={() => setCurrentTab('help')}
                className="hover:text-slate-200 transition-colors cursor-pointer inline-flex items-center gap-1 text-emerald-400/90 font-medium"
              >
                <HelpCircle className="w-3.5 h-3.5" />
                <span>Panduan & Bantuan</span>
              </button>
            </div>
          </div>

          <VwsRowDivider className="my-5" />

          <div className="text-[11px] text-slate-500 text-center sm:text-left">
            © {APP_CONFIG.year} <strong className="font-bold text-slate-300">{APP_NAME}</strong>. Dilindungi undang-undang.
          </div>
        </div>
      </footer>
    </div>
  );
}
