import { createClient } from '@supabase/supabase-js';
import type { IncomingMessage, ServerResponse } from 'node:http';
type Request = IncomingMessage;
export default async function handler(req: Request, res: ServerResponse) {
  const host = (req.headers['x-forwarded-host'] || req.headers.host || '').toString().split(',')[0].trim().toLowerCase();
  if (host === 'teslamarketsofficial.com' || host === 'www.teslamarketsofficial.com') {
    res.statusCode = 404; res.end(); return;
  }
  if (req.method !== 'GET') { res.statusCode = 405; res.end(); return; }
  const url = process.env.VITE_SUPABASE_URL;
  const key = process.env.VITE_SUPABASE_ANON_KEY;
  if (!url || !key) { res.statusCode = 503; res.end('missing-config'); return; }
  const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await db.rpc('record_site_visit', {
    p_page: 'seo-endpoint-selftest',
    p_visitor_id: 'visitor_selftest_20261211',
    p_referrer_host: 'preview-self-test.invalid',
    p_landing_path: '/self-test',
    p_utm_source: 'self-test',
    p_utm_medium: null,
    p_utm_campaign: 'seo-endpoint-selftest',
    p_country_code: 'ZZ',
    p_country_name: 'Self-test',
    p_city: null,
    p_region: null,
    p_device_type: 'desktop',
    p_browser_name: 'Self-test',
    p_os_name: 'Self-test',
    p_location_source: 'self-test'
  });
  if (error) { res.statusCode = 500; res.setHeader('Content-Type','application/json'); res.end(JSON.stringify({ ok: false, error: error.message })); return; }
  res.statusCode = 200; res.setHeader('Content-Type','application/json'); res.end(JSON.stringify({ ok: true, inserted: Boolean(data) }));
}