import { createClient } from '@supabase/supabase-js';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export const supabaseConfigured = Boolean(supabaseUrl && supabaseAnonKey);
export const supabase = createClient(
  supabaseUrl || 'https://placeholder.supabase.co',
  supabaseAnonKey || 'placeholder-anon-key',
  { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, experimental: { passkey: true } } },
);

export async function isCurrentUserAdmin() {
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return { user: null, isAdmin: false };

  // This SECURITY DEFINER RPC checks the authenticated UID against the admin
  // profile without being hidden by the dashboard's AAL2 table policies.
  // The caller still must complete the TOTP challenge before dashboard access.
  const { data, error } = await supabase.rpc('is_tesla_admin');
  if (error) throw error;
  return { user, isAdmin: data === true };
}
