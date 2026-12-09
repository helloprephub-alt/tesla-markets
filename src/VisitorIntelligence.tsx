import { useCallback, useEffect, useMemo, useState } from 'react';
import { supabase } from './lib/supabase';
import { Activity, Globe2, Monitor, Smartphone, Tablet, RefreshCw, Download, Users, Eye, MapPin, Megaphone } from 'lucide-react';

type Visitor = {
  visitor_id: string; first_seen_at: string; last_seen_at: string; first_page: string | null; last_page: string | null;
  referrer_host: string | null; source: string | null; medium: string | null; campaign: string | null;
  device_type: string | null; browser: string | null; country_code: string | null; country_name: string | null;
  region: string | null; city: string | null; linked_customer_id: string | null;
};

const dateLabel = (value: string) => new Date(value).toLocaleString();
const presenceLabel = (value: string) => {
  const age = Date.now() - new Date(value).getTime();
  if (age <= 120000) return 'Online';
  if (age <= 600000) return 'Recently active';
  if (age <= 1800000) return 'Away';
  return 'Offline';
};

export function VisitorIntelligence() {
  const [rows, setRows] = useState<Visitor[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('all');

  const load = useCallback(async () => {
    setLoading(true);
    const [visitorResult, presenceResult] = await Promise.all([
      supabase.from('visitor_intelligence')
        .select('visitor_id,first_seen_at,last_seen_at,first_page,last_page,referrer_host,source,medium,campaign,device_type,browser,country_code,country_name,region,city,linked_customer_id')
        .order('last_seen_at', { ascending: false }).limit(500),
      supabase.from('site_presence').select('visitor_id,last_seen_at').order('last_seen_at',{ascending:false}).limit(500)
    ]);
    const queryError = visitorResult.error || presenceResult.error;
    if (queryError) setError(queryError.message);
    else {
      const presence = new Map((presenceResult.data || []).map(item => [item.visitor_id, item.last_seen_at]));
      const merged = (visitorResult.data || []).map(item => ({
        ...item,
        last_seen_at: presence.get(item.visitor_id) || item.last_seen_at
      }));
      setRows(merged as Visitor[]);
      setError('');
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
    const channel = supabase.channel('owner-visitor-intelligence')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'visitor_intelligence' }, () => void load())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'site_presence' }, () => void load())
      .subscribe();
    const timer = window.setInterval(() => void load(), 30000);
    return () => { window.clearInterval(timer); void supabase.removeChannel(channel); };
  }, [load]);

  const filtered = useMemo(() => rows.filter(row => {
    const location = [row.city, row.region, row.country_name, row.country_code].filter(Boolean).join(' ').toLowerCase();
    const text = [row.visitor_id, row.source, row.referrer_host, row.last_page, row.campaign, location].join(' ').toLowerCase();
    const matchesText = text.includes(search.toLowerCase());
    const state = presenceLabel(row.last_seen_at);
    return matchesText && (filter === 'all' || (filter === 'online' ? state === 'Online' : state !== 'Online'));
  }), [rows, search, filter]);

  const counts = useMemo(() => ({
    visitors: rows.length,
    online: rows.filter(row => presenceLabel(row.last_seen_at) === 'Online').length,
    countries: new Set(rows.map(row => row.country_code).filter(Boolean)).size,
    sources: new Set(rows.map(row => row.source).filter(Boolean)).size,
  }), [rows]);

  const exportCsv = () => {
    const columns = ['visitor_id','first_seen_at','last_seen_at','country_name','region','city','source','medium','campaign','referrer_host','device_type','browser','first_page','last_page'];
    const escape = (value: unknown) => '"' + String(value ?? '').replace(/"/g, '""') + '"';
    const csv = [columns.join(','), ...filtered.map(row => columns.map(key => escape((row as any)[key])).join(','))].join('\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const anchor = document.createElement('a'); anchor.href = url; anchor.download = 'tesla-markets-visitor-intelligence.csv'; anchor.click(); URL.revokeObjectURL(url);
  };

  return <section className="admin-console-panel">
    <div className="admin-console-panel-head"><div><div className="eyebrow dark">VISITOR INTELLIGENCE</div><h2>Visitor activity and traffic attribution</h2><p>Anonymous browser-level activity. Location is shown only when a trusted location source supplies it; no exact GPS or raw IP address is collected here.</p></div><button className="btn btn-outline" onClick={() => void load()} disabled={loading}><RefreshCw size={14}/> Refresh</button></div>
    {error && <div className="admin-console-error">{error}</div>}
    <div className="tm-kpi-grid">
      <article className="tm-kpi-card"><span className="tm-kpi-icon"><Users size={20}/></span><div><small>Tracked browsers</small><strong>{counts.visitors}</strong></div></article>
      <article className="tm-kpi-card"><span className="tm-kpi-icon"><Activity size={20}/></span><div><small>Online now</small><strong>{counts.online}</strong></div></article>
      <article className="tm-kpi-card"><span className="tm-kpi-icon"><Globe2 size={20}/></span><div><small>Countries identified</small><strong>{counts.countries}</strong></div></article>
      <article className="tm-kpi-card"><span className="tm-kpi-icon"><Megaphone size={20}/></span><div><small>Traffic sources</small><strong>{counts.sources}</strong></div></article>
    </div>
    <div className="admin-toolbar"><input aria-label="Search visitors" placeholder="Search visitor, city, source or campaign" value={search} onChange={event => setSearch(event.target.value)}/><select aria-label="Presence filter" value={filter} onChange={event => setFilter(event.target.value)}><option value="all">All visitors</option><option value="online">Online now</option><option value="recent">Not currently online</option></select><button className="btn btn-outline" onClick={exportCsv}><Download size={14}/> Export CSV</button></div>
    {loading && !rows.length ? <p className="admin-empty-note">Loading visitor activity…</p> : filtered.length ? <div className="admin-table-wrap"><table className="admin-record-table"><thead><tr><th>Visitor</th><th>Location</th><th>Status / last seen</th><th>Traffic source</th><th>Device</th><th>Last page</th></tr></thead><tbody>{filtered.map(row => <tr key={row.visitor_id}><td><b>{row.visitor_id.slice(0, 22)}</b><small>First seen {dateLabel(row.first_seen_at)}</small></td><td>{[row.city,row.region,row.country_name || row.country_code].filter(Boolean).join(', ') || 'Not available'}</td><td><b>{presenceLabel(row.last_seen_at)}</b><small>{dateLabel(row.last_seen_at)}</small></td><td>{row.source || 'Direct / unknown'}<small>{[row.medium,row.campaign].filter(Boolean).join(' · ')}</small><small>{row.referrer_host || 'No referrer'}</small></td><td>{row.device_type || 'Unknown'} · {row.browser || 'Unknown'}</td><td>{row.last_page || '—'}</td></tr>)}</tbody></table></div> : <p className="admin-empty-note">{loading ? 'Refreshing…' : 'No visitor intelligence records yet. New sessions will appear after the database migration and site update are released.'}</p>}
    <p className="admin-empty-note"><MapPin size={14}/> City and country fields remain blank until a trusted server-side geo provider is configured. Traffic source and device data are first-party browser metadata.</p>
  </section>;
}
