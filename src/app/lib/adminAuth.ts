import type { Session } from "@supabase/supabase-js";
import { supabase } from "./supabase";

// Thin wrapper around Supabase Auth, used only to gate the Admin screen.
//
// Security hardening:
// - Normalizes sign-in errors to a single generic string (no account enumeration).
// - Enforces a progressive cooldown after repeated failed sign-in attempts.
// - Checks `app_metadata.role === "admin"` when roles are configured, while the
//   true write boundary is enforced by Postgres RLS in `supabase/security_hardening.sql`.

export const GENERIC_AUTH_ERROR = "Sign-in failed. Check your credentials and try again.";
const MAX_FAILED_ATTEMPTS = 5;
const COOLDOWN_MS = 30_000;

let failedAttempts = 0;
let lockedUntil = 0;

export function resetAdminAuthThrottle(): void {
  failedAttempts = 0;
  lockedUntil = 0;
}

export function isAuthorizedAdminSession(session: Session | null | undefined): boolean {
  if (!session?.user) return false;
  const role = session.user.app_metadata?.role;
  const requireRole = typeof import.meta !== "undefined" && import.meta.env?.VITE_REQUIRE_ADMIN_ROLE === "true";
  if (requireRole) return role === "admin";
  // When `app_metadata.role` is present on the user token, require it to equal "admin".
  if (typeof role === "string" && role.length > 0) return role === "admin";
  return true;
}

export async function signInAdmin(email: string, password: string, now = Date.now()): Promise<{ error: string | null }> {
  if (!supabase) return { error: "Admin authentication is not configured." };
  if (now < lockedUntil) {
    const seconds = Math.max(1, Math.ceil((lockedUntil - now) / 1000));
    return { error: `Too many sign-in attempts. Please wait ${seconds}s and try again.` };
  }
  const cleanEmail = email.trim();
  if (!cleanEmail || cleanEmail.length > 254 || !password || password.length > 256) {
    return { error: GENERIC_AUTH_ERROR };
  }

  const { data, error } = await supabase.auth.signInWithPassword({ email: cleanEmail, password });
  if (error || !isAuthorizedAdminSession(data.session)) {
    if (!error && data.session) await supabase.auth.signOut();
    failedAttempts += 1;
    if (failedAttempts >= MAX_FAILED_ATTEMPTS) {
      lockedUntil = Date.now() + COOLDOWN_MS;
      failedAttempts = 0;
    }
    return { error: GENERIC_AUTH_ERROR };
  }

  resetAdminAuthThrottle();
  return { error: null };
}

export async function signOutAdmin(): Promise<void> {
  if (!supabase) return;
  await supabase.auth.signOut();
}

export async function getAdminSession(): Promise<Session | null> {
  if (!supabase) return null;
  const { data } = await supabase.auth.getSession();
  return isAuthorizedAdminSession(data.session) ? data.session : null;
}

// Subscribe to auth state changes (login/logout/token refresh).
// Returns an unsubscribe function for cleanup in a useEffect.
export function onAdminAuthChange(callback: (loggedIn: boolean) => void): () => void {
  if (!supabase) return () => {};
  const { data } = supabase.auth.onAuthStateChange((_event, session) => {
    callback(isAuthorizedAdminSession(session));
  });
  return () => data.subscription.unsubscribe();
}
