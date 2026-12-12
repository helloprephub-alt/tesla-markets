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
  // A narrow SECURITY DEFINER RPC checks only auth.uid() and is_admin. This
  // preserves the restrictive profile RLS policy and the existing password-only
  // administrator sign-in without exposing profile rows to the browser.
  const { data, error } = await supabase.rpc('is_current_user_admin');
  if (error) throw error;
  return { user, isAdmin: data === true };
}
