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
  const { data, error } = await db.from('site_visits').insert({
    page: 'seo-endpoint-selftest',
    visitor_id: null,
    source: 'self-test',
    country_code: 'ZZ',
    country_name: 'Self-test',
    device_type: 'test',
    landing_path: '/self-test',
    location_source: 'self-test',
    is_visible: false
  }).select('id').single();
  if (error) { res.statusCode = 500; res.setHeader('Content-Type','application/json'); res.end(JSON.stringify({ ok: false, error: error.message })); return; }
  res.statusCode = 200; res.setHeader('Content-Type','application/json'); res.end(JSON.stringify({ ok: true, inserted: Boolean(data?.id), id: data?.id }));
}