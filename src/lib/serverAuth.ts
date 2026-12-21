import { createClient } from "@supabase/supabase-js";

// Never share a session-bearing auth client between requests, even on the same worker.
export function createServerAuth() {
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
  });
}
