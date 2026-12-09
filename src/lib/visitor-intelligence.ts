import { supabase } from './supabase';

const VISITOR_KEY = 'tesla-markets-visitor-id';
const FIRST_TOUCH_KEY = 'tesla-markets-first-touch';

type FirstTouch = {
  referrer_host: string | null;
  source: string | null;
  medium: string | null;
  campaign: string | null;
};

function getVisitorId() {
  try {
    const saved = localStorage.getItem(VISITOR_KEY);
    if (saved && /^visitor_[a-f0-9-]{20,80}$/i.test(saved)) return saved;
    const id = 'visitor_' + crypto.randomUUID();
    localStorage.setItem(VISITOR_KEY, id);
    return id;
  } catch {
    return 'visitor_' + crypto.randomUUID();
  }
}

function classifyDevice(ua: string) {
  if (/ipad|tablet/i.test(ua)) return 'tablet';
  if (/mobile|android|iphone|ipod/i.test(ua)) return 'mobile';
  if (/windows|macintosh|linux|cros/i.test(ua)) return 'desktop';
  return 'unknown';
}

function classifyBrowser(ua: string) {
  if (/edg\//i.test(ua)) return 'Edge';
  if (/opr\//i.test(ua)) return 'Opera';
  if (/chrome\//i.test(ua) && !/chromium/i.test(ua)) return 'Chrome';
  if (/firefox\//i.test(ua)) return 'Firefox';
  if (/safari\//i.test(ua) && !/chrome\//i.test(ua)) return 'Safari';
  return 'Other';
}

function getFirstTouch(): FirstTouch {
  try {
    const stored = localStorage.getItem(FIRST_TOUCH_KEY);
    if (stored) return JSON.parse(stored) as FirstTouch;
    const url = new URL(window.location.href);
    const referrer = document.referrer ? new URL(document.referrer) : null;
    const touch: FirstTouch = {
      referrer_host: referrer?.hostname || null,
      source: url.searchParams.get('utm_source') || (referrer?.hostname ?? (url.searchParams.has('gclid') ? 'google' : 'direct')),
      medium: url.searchParams.get('utm_medium'),
      campaign: url.searchParams.get('utm_campaign'),
    };
    localStorage.setItem(FIRST_TOUCH_KEY, JSON.stringify(touch));
    return touch;
  } catch {
    return { referrer_host: null, source: 'unknown', medium: null, campaign: null };
  }
}

export async function trackVisitorPage(page: string) {
  const visitorId = getVisitorId();
  const touch = getFirstTouch();
  const ua = navigator.userAgent || '';
  const timestamp = new Date().toISOString();

  // First-touch attribution is intentionally append-once. Live last-seen is
  // already maintained by record_site_presence; do not write raw IP addresses.
  const { error } = await supabase.from('visitor_intelligence').insert({
    visitor_id: visitorId,
    first_seen_at: timestamp,
    last_seen_at: timestamp,
    first_page: page.slice(0, 300),
    last_page: page.slice(0, 300),
    ...touch,
    device_type: classifyDevice(ua),
    browser: classifyBrowser(ua),
  });
  // A duplicate visitor id is expected on later page views.
  if (error && !/duplicate key|unique constraint/i.test(error.message)) {
    console.warn('Visitor attribution could not be recorded:', error.message);
  }
  return visitorId;
}
