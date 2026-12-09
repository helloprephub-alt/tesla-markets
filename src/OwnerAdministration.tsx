import { useCallback, useEffect, useState } from 'react';
import { supabase } from './lib/supabase';
import { RefreshCw, ShieldCheck, UserPlus, LockKeyhole, History } from 'lucide-react';

type Membership = { user_id: string; role: string; permissions: string[]; created_at: string; updated_at: string };
type Profile = { id: string; display_name: string | null; email: string | null; is_admin: boolean };
type LoginEvent = { id: number; email: string | null; event_type: string; ip_country: string | null; user_agent_family: string | null; created_at: string; details: Record<string, unknown> };

const rolePermissions: Record<string, string[]> = {
  admin: ['visitors.read','customers.read','enquiries.read','orders.read','orders.manage','notifications.read','analytics.read'],
  analyst: ['visitors.read','analytics.read','reports.export'],
  support: ['customers.read','enquiries.read','messages.read','messages.reply','notifications.read'],
  commerce: ['orders.read','orders.manage','catalogue.read','catalogue.manage','notifications.read'],
};

export function OwnerAdministration() {
  const [members,setMembers] = useState<Membership[]>([]);
  const [profiles,setProfiles] = useState<Profile[]>([]);
  const [events,setEvents] = useState<LoginEvent[]>([]);
  const [selected,setSelected] = useState('');
  const [role,setRole] = useState('analyst');
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const [message,setMessage] = useState('');

  const load = useCallback(async () => {
    setBusy(true);
    const [membershipResult,profileResult,eventResult] = await Promise.all([
      supabase.from('admin_memberships').select('user_id,role,permissions,created_at,updated_at').order('created_at'),
      supabase.from('customer_profiles').select('id,display_name,email,is_admin').order('created_at',{ascending:false}).limit(500),
      supabase.from('admin_login_events').select('id,email,event_type,ip_country,user_agent_family,created_at,details').order('created_at',{ascending:false}).limit(100)
    ]);
    const failed = membershipResult.error || profileResult.error || eventResult.error;
    if (failed) setError(failed.message);
    else {
      setMembers((membershipResult.data || []) as Membership[]);
      setProfiles((profileResult.data || []) as Profile[]);
      setEvents((eventResult.data || []) as LoginEvent[]);
      setError('');
    }
    setBusy(false);
  },[]);

  useEffect(()=>{ void load(); },[load]);

  const addMember = async () => {
    const profile = profiles.find(item=>item.id===selected);
    if (!profile) return;
    if (profile.is_admin) { setError('This account is already marked as an administrator. Review it before assigning a staff role.'); return; }
    setBusy(true); setError(''); setMessage('');
    const {data:{user}} = await supabase.auth.getUser();
    const {error:saveError} = await supabase.from('admin_memberships').insert({
      user_id: profile.id, role, permissions: rolePermissions[role] || [], created_by: user?.id || null
    });
    if (saveError) setError(saveError.message);
    else { setMessage('Staff role record saved. This does not yet grant management-console sign-in; complete the staff authentication and resource-level RLS rollout before granting access.'); setSelected(''); await load(); }
    setBusy(false);
  };

  const revoke = async (id:string) => {
    if (!window.confirm('Revoke this staff membership? The exclusive owner account cannot be revoked here.')) return;
    setBusy(true); setError(''); setMessage('');
    const {error:deleteError} = await supabase.from('admin_memberships').delete().eq('user_id',id);
    if (deleteError) setError(deleteError.message);
    else { setMessage('Staff membership revoked.'); await load(); }
    setBusy(false);
  };

  return <section className="admin-console-panel">
    <div className="admin-console-panel-head"><div><div className="eyebrow dark">OWNER CONTROL</div><h2>Owner authority and team access</h2><p>The owner role is exclusive. Staff role records are staged here. Staff sign-in and resource-level permission enforcement must be completed before these accounts are granted console access.</p></div><button className="btn btn-outline" onClick={()=>void load()} disabled={busy}><RefreshCw size={14}/> Refresh</button></div>
    {error && <div className="admin-console-error">{error}</div>}
    {message && <p role="status" className="admin-empty-note">{message}</p>}
    <div className="admin-security-row"><div><b><ShieldCheck size={16}/> Exclusive owner account</b><small>Owner role has unrestricted access to the owner console and cannot be assigned to another account through this screen.</small></div><span className="admin-security-status">Owner protected</span></div>
    <h3>Staff memberships</h3>
    <div className="admin-toolbar"><select value={selected} onChange={event=>setSelected(event.target.value)}><option value="">Choose an existing customer account</option>{profiles.filter(profile=>!members.some(member=>member.user_id===profile.id)).map(profile=><option key={profile.id} value={profile.id}>{profile.display_name || profile.email || profile.id}</option>)}</select><select value={role} onChange={event=>setRole(event.target.value)}><option value="analyst">Analyst — read-only insights</option><option value="support">Support — customer communications</option><option value="commerce">Commerce — orders and catalogue</option><option value="admin">Administrator — limited operations</option></select><button className="btn btn-dark" onClick={()=>void addMember()} disabled={!selected||busy}><UserPlus size={14}/> Stage staff role</button></div>
    <div className="admin-table-wrap"><table className="admin-record-table"><thead><tr><th>Account ID</th><th>Role</th><th>Permissions</th><th>Added</th><th>Action</th></tr></thead><tbody>{members.map(member=><tr key={member.user_id}><td>{profiles.find(profile=>profile.id===member.user_id)?.email || member.user_id}</td><td>{member.role}</td><td>{member.role==='owner'?'All owner permissions':member.permissions.join(', ')}</td><td>{new Date(member.created_at).toLocaleString()}</td><td>{member.role==='owner'?<span className="admin-security-status"><LockKeyhole size={13}/> Protected</span>:<button className="btn btn-outline" disabled={busy} onClick={()=>void revoke(member.user_id)}>Revoke</button>}</td></tr>)}</tbody></table></div>
    <h3><History size={16}/> Administrator sign-in history</h3>
    {events.length ? <div className="admin-table-wrap"><table className="admin-record-table"><thead><tr><th>Time</th><th>Account</th><th>Event</th><th>Country</th><th>Client</th></tr></thead><tbody>{events.map(event=><tr key={event.id}><td>{new Date(event.created_at).toLocaleString()}</td><td>{event.email || event.id}</td><td>{event.event_type.replaceAll('_',' ')}</td><td>{event.ip_country || 'Not recorded'}</td><td>{event.user_agent_family || 'Not recorded'}</td></tr>)}</tbody></table></div> : <p className="admin-empty-note">No sign-in events have been written yet. The existing login Edge Function still needs a server-side audit-event hook before this log can populate.</p>}
    <p className="admin-empty-note">Staff access, MFA enforcement, and per-resource permission policies remain release gates. Do not treat a staged membership as an active staff account until server-side authentication and RLS tests pass.</p>
  </section>;
}
