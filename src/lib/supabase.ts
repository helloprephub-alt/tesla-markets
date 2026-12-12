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
  // Verify management access server-side with the service role. The customer_profiles
  // table has a restrictive AAL2 read policy, while this product's established
  // administrator login is password-only and issues a verified magic-link session.
  // Never weaken RLS or expose service credentials to the browser.
  const { data, error } = await supabase.functions.invoke('admin-key-login', {
    body: { action: 'verify-session' },
  });
  if (error) throw error;
  return { user, isAdmin: data?.isAdmin === true };
}
