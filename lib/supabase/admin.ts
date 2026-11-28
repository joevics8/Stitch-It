import { createClient as createSupabaseClient } from '@supabase/supabase-js';

/**
 * Service-role client: bypasses RLS. Server-only — never import this from a
 * client component. Orders are created and settled exclusively through it so
 * customers can never write to their own orders directly.
 */
export function createAdminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) {
    throw new Error('SUPABASE_SERVICE_ROLE_KEY is not configured on the server.');
  }
  return createSupabaseClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
