import { APP_CONFIG } from '../config/appConfig';

export const REFERRAL_COMMISSION_RATE = 0.15;
const PENDING_REFERRAL_STORAGE_KEY = 'tn_pending_referral_code';
const REFERRAL_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days attribution window

interface StoredReferral {
  code: string;
  capturedAt: number;
}

/**
 * Normalizes a referral code to uppercase alphanumeric + dash/underscore (max 32 chars).
 */
export function sanitizeReferralCode(raw: string | null | undefined): string {
  if (!raw) return '';
  return raw
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '')
    .slice(0, 32);
}

/**
 * Generates the canonical referral URL: https://trafik.velocity.web.id/?ref=CODE
 */
export function buildReferralUrl(referralCode: string): string {
  const baseUrl = APP_CONFIG.url.replace(/\/$/, '');
  const cleanCode = sanitizeReferralCode(referralCode);
  return `${baseUrl}/?ref=${encodeURIComponent(cleanCode)}`;
}

/**
 * Calculates 15% lifetime affiliate commission without deducting from the referred user.
 */
export function calculateReferralCommission(earnedPoints: number): number {
  if (!Number.isFinite(earnedPoints) || earnedPoints <= 0) return 0;
  const raw = Math.round(earnedPoints * REFERRAL_COMMISSION_RATE * 100) / 100;
  return Math.max(0.01, raw);
}

/**
 * Reads referral code from either query string (`?ref=CODE` or `?referral=CODE`)
 * or legacy path (`/ref/CODE`).
 */
export function extractReferralCodeFromLocation(): string {
  if (typeof window === 'undefined') return '';

  try {
    const params = new URLSearchParams(window.location.search);
    const fromQuery = params.get('ref') || params.get('referral');
    if (fromQuery) {
      return sanitizeReferralCode(fromQuery);
    }

    const pathMatch = window.location.pathname.match(/^\/ref\/([A-Za-z0-9_-]+)/i);
    if (pathMatch && pathMatch[1]) {
      return sanitizeReferralCode(pathMatch[1]);
    }
  } catch {
    // ignore URL parsing errors
  }

  return '';
}

export function savePendingReferralCode(code: string): string {
  const clean = sanitizeReferralCode(code);
  if (!clean) return '';

  if (typeof localStorage !== 'undefined') {
    const payload: StoredReferral = {
      code: clean,
      capturedAt: Date.now(),
    };
    try {
      localStorage.setItem(PENDING_REFERRAL_STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // ignore storage quota errors
    }
  }
  return clean;
}

export function getPendingReferralCode(): string {
  if (typeof localStorage === 'undefined') return '';
  const raw = localStorage.getItem(PENDING_REFERRAL_STORAGE_KEY);
  if (!raw) return '';

  try {
    const parsed = JSON.parse(raw) as StoredReferral;
    if (!parsed?.code) return '';
    if (parsed.capturedAt && Date.now() - parsed.capturedAt > REFERRAL_TTL_MS) {
      localStorage.removeItem(PENDING_REFERRAL_STORAGE_KEY);
      return '';
    }
    return sanitizeReferralCode(parsed.code);
  } catch {
    return sanitizeReferralCode(raw);
  }
}

export function clearPendingReferralCode(): void {
  if (typeof localStorage !== 'undefined') {
    localStorage.removeItem(PENDING_REFERRAL_STORAGE_KEY);
  }
}

/**
 * Captures `?ref=CODE` or `/ref/CODE` on initial visit and persists it for registration.
 * Returns `{ capturedNow, code }` where `capturedNow` is true if a code came from the current URL.
 */
export function captureReferralFromCurrentUrl(): { capturedNow: boolean; code: string } {
  const fromUrl = extractReferralCodeFromLocation();
  if (fromUrl) {
    savePendingReferralCode(fromUrl);
    return { capturedNow: true, code: fromUrl };
  }
  return { capturedNow: false, code: getPendingReferralCode() };
}
