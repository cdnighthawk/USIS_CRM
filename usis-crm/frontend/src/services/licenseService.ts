export type LicenseStatus = 'licensed' | 'trial' | 'expired';

export interface LicenseState {
  status: LicenseStatus;
  key: string | null;
  source: 'local' | 'server';
  expiresAt: string | null;
  trialEndsAt: string;
  trialDaysLeft: number;
  message: string;
  validatedAt: string | null;
}

const STORAGE_KEY = 'usispdf.license.key';
const STORAGE_VALIDATED_AT = 'usispdf.license.validatedAt';
const STORAGE_FIRST_RUN_AT = 'usispdf.license.firstRunAt';
const TRIAL_DAYS = 14;

function ensureFirstRunIso(): string {
  const existing = localStorage.getItem(STORAGE_FIRST_RUN_AT);
  if (existing) return existing;
  const nowIso = new Date().toISOString();
  localStorage.setItem(STORAGE_FIRST_RUN_AT, nowIso);
  return nowIso;
}

function getTrialMeta() {
  const firstRunIso = ensureFirstRunIso();
  const firstRun = new Date(firstRunIso);
  const trialEnds = new Date(firstRun.getTime() + TRIAL_DAYS * 24 * 60 * 60 * 1000);
  const now = new Date();
  const daysLeft = Math.max(0, Math.ceil((trialEnds.getTime() - now.getTime()) / (24 * 60 * 60 * 1000)));
  return {
    trialEndsAt: trialEnds.toISOString(),
    trialDaysLeft: daysLeft,
    isExpired: trialEnds.getTime() <= now.getTime(),
  };
}

function validateLocalKeyFormat(key: string): boolean {
  const normalized = key.trim().toUpperCase();
  const formatOk = /^USISPDF-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(normalized);
  if (!formatOk) return false;

  // Placeholder checksum: sum of char codes modulo 7 must be 0.
  const body = normalized.replace(/-/g, '');
  const sum = body.split('').reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
  return sum % 7 === 0;
}

export function getLicenseState(): LicenseState {
  const storedKey = (localStorage.getItem(STORAGE_KEY) || '').trim();
  const validatedAt = localStorage.getItem(STORAGE_VALIDATED_AT);
  const trial = getTrialMeta();

  if (storedKey && validateLocalKeyFormat(storedKey)) {
    return {
      status: 'licensed',
      key: storedKey,
      source: 'local',
      expiresAt: null,
      trialEndsAt: trial.trialEndsAt,
      trialDaysLeft: trial.trialDaysLeft,
      message: 'License active',
      validatedAt,
    };
  }

  if (trial.isExpired) {
    return {
      status: 'expired',
      key: storedKey || null,
      source: 'local',
      expiresAt: trial.trialEndsAt,
      trialEndsAt: trial.trialEndsAt,
      trialDaysLeft: trial.trialDaysLeft,
      message: 'Trial expired. Enter a valid license key.',
      validatedAt,
    };
  }

  return {
    status: 'trial',
    key: storedKey || null,
    source: 'local',
    expiresAt: trial.trialEndsAt,
    trialEndsAt: trial.trialEndsAt,
    trialDaysLeft: trial.trialDaysLeft,
    message: `Trial active (${trial.trialDaysLeft} day${trial.trialDaysLeft === 1 ? '' : 's'} left)`,
    validatedAt,
  };
}

export async function validateLicenseKey(key: string): Promise<{ valid: boolean; source: 'local' | 'server'; message: string }> {
  const normalized = key.trim().toUpperCase();
  if (!normalized) {
    return { valid: false, source: 'local', message: 'Please enter a license key.' };
  }

  const endpoint = (import.meta as any)?.env?.VITE_LICENSE_API_URL as string | undefined;
  if (endpoint) {
    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ key: normalized, app: 'usispdf-dpf-viewer' }),
      });
      if (res.ok) {
        const data = await res.json().catch(() => ({}));
        const ok = Boolean((data as any)?.valid);
        return {
          valid: ok,
          source: 'server',
          message: ok ? 'License validated by server.' : ((data as any)?.message || 'License key was rejected by server.'),
        };
      }
      return { valid: false, source: 'server', message: `License server error (${res.status}).` };
    } catch {
      // Fall back to local validation.
    }
  }

  const valid = validateLocalKeyFormat(normalized);
  return {
    valid,
    source: 'local',
    message: valid
      ? 'License key accepted (local placeholder validation).'
      : 'Invalid key format. Expected USISPDF-XXXX-XXXX-XXXX.',
  };
}

export async function activateLicenseKey(key: string): Promise<LicenseState> {
  const normalized = key.trim().toUpperCase();
  const result = await validateLicenseKey(normalized);

  if (!result.valid) {
    const current = getLicenseState();
    return {
      ...current,
      message: result.message,
      source: result.source,
    };
  }

  localStorage.setItem(STORAGE_KEY, normalized);
  localStorage.setItem(STORAGE_VALIDATED_AT, new Date().toISOString());
  return getLicenseState();
}

export function clearLicenseKey(): LicenseState {
  localStorage.removeItem(STORAGE_KEY);
  localStorage.removeItem(STORAGE_VALIDATED_AT);
  return getLicenseState();
}
