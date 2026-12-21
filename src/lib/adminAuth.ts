import { cookies } from "next/headers";
import { supabaseAdmin } from "./supabase-admin";

export const adminCookie = "skilluni_admin_session";
export const pendingCookie = "skilluni_admin_pending";

export async function activeAdmin(token: string) {
  // Only inspect claims after Auth verifies this exact token and returns the current role.
  const { data: { user }, error } = await supabaseAdmin.auth.getUser(token);
  if (error || !user || user.app_metadata?.role !== "admin") return null;
  const claims = JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString());
  if (claims.aal !== "aal2" || !claims.session_id || claims.sub !== user.id) return null;
  const { data, error: sessionError } = await supabaseAdmin.rpc("skilluni_session_active", {
    p_user: user.id, p_session: claims.session_id,
  });
  return !sessionError && data === true ? user.id : null;
}

export async function currentAdmin() {
  try {
    const token = (await cookies()).get(adminCookie)?.value;
    return token ? await activeAdmin(token) : null;
  } catch {
    return null;
  }
}

export async function validateAdminSession() {
  return Boolean(await currentAdmin());
}
