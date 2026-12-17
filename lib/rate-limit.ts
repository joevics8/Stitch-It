import type { SupabaseClient } from '@supabase/supabase-js';

/**
 * Per-user rate limit backed by the api_usage table (own-row RLS).
 * Returns true if the call is allowed and records it; false if over the limit.
 */
export async function allowRequest(
  supabase: SupabaseClient,
  userId: string,
  endpoint: string,
  maxPerWindow: number,
  windowMs = 60 * 60 * 1000
): Promise<boolean> {
  const since = new Date(Date.now() - windowMs).toISOString();
  const { count } = await supabase
    .from('api_usage')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', userId)
    .eq('endpoint', endpoint)
    .gte('created_at', since);
  if ((count ?? 0) >= maxPerWindow) return false;
  await supabase.from('api_usage').insert({ user_id: userId, endpoint });
  return true;
}
