import { createClient, type Session } from "@supabase/supabase-js";

// Publieke sleutels (veilig om in de browser te gebruiken; data is beschermd met RLS).
export const SUPABASE_URL = "https://kocljptisexuwwpcsidd.supabase.co";
export const SUPABASE_KEY = "sb_publishable_oAYXOBXwPPkGCYFF9S9HRQ_NKTWq4Ve";
export const VAPID_PUBLIC_KEY = "BJLoJpCY8YXmHOEhyl32yNDAZEgIphb7uHMcLrAjegzueh0ccnYHtUwsW3PpcXJIoTyeWgDsndvfvHJC8jyPSAU";

const SESSION_KEY = "sb-kocljptisexuwwpcsidd-auth-token";
/** De sessie zoals die op het toestel staat. Zonder bereik kan hij niet ververst worden, maar je bent dan nog wel ingelogd. */
export function storedSession(): Session | null {
  try {
    const s = JSON.parse(localStorage.getItem(SESSION_KEY) ?? "null") as Session | null;
    return s?.user?.id ? s : null;
  } catch {
    return null;
  }
}

export const supabase = createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
});
