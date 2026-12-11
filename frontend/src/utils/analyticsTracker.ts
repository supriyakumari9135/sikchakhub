import { apiUrl } from '../config/api';

const VISITOR_STORAGE_KEY = 'sikchakhub_visitor_id';
const SESSION_STORAGE_KEY = 'sikchakhub_session_id';
const CONSENT_STORAGE_KEY = 'sikchakhub_analytics_consent';

function randomToken(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const arr = new Uint8Array(12);
    crypto.getRandomValues(arr);
    const hex = Array.from(arr, (b) => b.toString(16).padStart(2, '0')).join('');
    return `${prefix}_${hex}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 12)}`;
}

export function getAnalyticsConsent(): 'accepted' | 'declined' | null {
  try {
    const val = localStorage.getItem(CONSENT_STORAGE_KEY);
    if (val === 'accepted' || val === 'declined') return val;
    return null;
  } catch {
    return null;
  }
}

export function setAnalyticsConsent(status: 'accepted' | 'declined'): void {
  try {
    localStorage.setItem(CONSENT_STORAGE_KEY, status);
    const { visitorId } = getVisitorTrackingIds();
    fetch(apiUrl('/api/v1/analytics/consent'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ visitorId, consentGiven: status === 'accepted' }),
    }).catch(() => {});
  } catch {
    // Ignore storage restriction
  }
}

export function getVisitorTrackingIds(): { visitorId: string; sessionId: string } {
  let visitorId = '';
  let sessionId = '';
  try {
    visitorId = localStorage.getItem(VISITOR_STORAGE_KEY) || '';
    if (!visitorId) {
      visitorId = randomToken('vis');
      localStorage.setItem(VISITOR_STORAGE_KEY, visitorId);
    }
    sessionId = sessionStorage.getItem(SESSION_STORAGE_KEY) || '';
    if (!sessionId) {
      sessionId = randomToken('sess');
      sessionStorage.setItem(SESSION_STORAGE_KEY, sessionId);
    }
  } catch {
    visitorId = randomToken('vis');
    sessionId = randomToken('sess');
  }
  return { visitorId, sessionId };
}

function getAuthHeader(): Record<string, string> {
  try {
    const token =
      localStorage.getItem('sikchakhub_token') ||
      localStorage.getItem('sikcha_token') ||
      localStorage.getItem('siksha_token');
    return token ? { Authorization: `Bearer ${token}` } : {};
  } catch {
    return {};
  }
}

let lastPageTrackKey = '';
let lastPageTrackAt = 0;
let pageTrackInFlight: Promise<void> | null = null;

export async function trackPageView(url: string, title?: string): Promise<void> {
  if (getAnalyticsConsent() === 'declined') return;
  if (url.startsWith('/admin-dashboard')) return; // Admin console actions are logged via AuditLog

  const normalizedUrl = url.split('?')[0] || '/';
  const now = Date.now();
  if (normalizedUrl === lastPageTrackKey && now - lastPageTrackAt < 2000) {
    return;
  }
  lastPageTrackKey = normalizedUrl;
  lastPageTrackAt = now;

  if (pageTrackInFlight) {
    await pageTrackInFlight.catch(() => {});
  }

  const run = (async () => {
    const { visitorId, sessionId } = getVisitorTrackingIds();
    const params = new URLSearchParams(typeof window !== 'undefined' ? window.location.search : '');

    try {
      const res = await fetch(apiUrl('/api/v1/analytics/track/pageview'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...getAuthHeader(),
        },
        body: JSON.stringify({
          visitorId,
          sessionId,
          url: normalizedUrl,
          title: title || (typeof document !== 'undefined' ? document.title : normalizedUrl),
          referrer: typeof document !== 'undefined' ? document.referrer : '',
          utmSource: params.get('utm_source') || undefined,
          utmMedium: params.get('utm_medium') || undefined,
          utmCampaign: params.get('utm_campaign') || undefined,
          consentGiven: getAnalyticsConsent() !== 'declined',
        }),
      });
      const data = await res.json().catch(() => null);
      if (data?.success && data?.data?.sessionId) {
        sessionStorage.setItem(SESSION_STORAGE_KEY, data.data.sessionId);
      }
    } catch {
      // Non-blocking analytics failure
    }
  })();

  pageTrackInFlight = run;
  await run;
  if (pageTrackInFlight === run) pageTrackInFlight = null;
}

export async function trackAnalyticsEvent(
  eventType: string,
  options?: {
    eventCategory?: string;
    pageUrl?: string;
    targetId?: string;
    targetLabel?: string;
    userRole?: 'TEACHER' | 'EMPLOYER';
    metadata?: Record<string, any>;
    idempotencyKey?: string;
  }
): Promise<void> {
  if (getAnalyticsConsent() === 'declined') return;
  const { visitorId, sessionId } = getVisitorTrackingIds();
  try {
    await fetch(apiUrl('/api/v1/analytics/track/event'), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...getAuthHeader(),
      },
      body: JSON.stringify({
        visitorId,
        sessionId,
        eventType,
        ...options,
      }),
    });
  } catch {
    // Non-blocking
  }
}

export function sendSessionHeartbeat(pageUrl: string, durationDeltaSeconds: number, ended = false): void {
  if (getAnalyticsConsent() === 'declined') return;
  if (pageUrl.startsWith('/admin-dashboard')) return;
  const { visitorId, sessionId } = getVisitorTrackingIds();
  const payload = JSON.stringify({
    visitorId,
    sessionId,
    pageUrl,
    durationDeltaSeconds,
    ended,
  });

  try {
    if (ended && typeof navigator !== 'undefined' && navigator.sendBeacon) {
      const blob = new Blob([payload], { type: 'application/json' });
      navigator.sendBeacon(apiUrl('/api/v1/analytics/track/heartbeat'), blob);
      return;
    }
    fetch(apiUrl('/api/v1/analytics/track/heartbeat'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: payload,
      keepalive: ended,
    }).catch(() => {});
  } catch {
    // Ignore
  }
}
