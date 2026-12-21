import { createHmac, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { activeAdmin, adminCookie, pendingCookie, validateAdminSession } from "../../../lib/adminAuth";
import { createServerAuth } from "../../../lib/serverAuth";
import { supabaseAdmin } from "../../../lib/supabase-admin";
import { limitNetwork, limitSubject } from "../../../lib/rateLimit";

const flags = { path: "/", httpOnly: true, sameSite: "strict" as const, secure: process.env.NODE_ENV === "production" };
const deny = () => NextResponse.json({ error: "Administrator authentication failed." }, { status: 401 });

// Bind the second step to the server-issued factor, account and short lifetime.
function signature(payload: string) {
  return createHmac("sha256", process.env.SUPABASE_SERVICE_ROLE_KEY!)
    .update("admin-mfa:" + payload).digest();
}

function readPending(raw: string) {
  const [payload, mac] = raw.split(".");
  if (!payload || !mac || !timingSafeEqual(signature(payload), Buffer.from(mac, "base64url"))) throw Error("Invalid challenge");
  return JSON.parse(Buffer.from(payload, "base64url").toString());
}

export async function GET() {
  return NextResponse.json({ authenticated: await validateAdminSession() }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: Request) {
  const blocked = await limitNetwork(request, "admin");
  if (blocked) return blocked;
  if (!request.headers.get("content-type")?.startsWith("application/json")) return deny();
  const jar = await cookies();
  const { auth } = createServerAuth();
  try {
    const body = await request.json();
    if (typeof body.code === "string") {
      const raw = jar.get(pendingCookie)?.value;
      if (!raw || !/^\d{6}$/.test(body.code)) return deny();
      const pending = readPending(raw);
      if (pending.until <= Date.now()) return deny();
      const limited = await limitSubject("admin", "mfa:" + pending.email);
      if (limited) return limited;
      const { data, error } = await auth.setSession(pending);
      if (error || !data.user || data.user.app_metadata.role !== "admin") return deny();
      const verified = await auth.mfa.challengeAndVerify({ factorId: pending.factor, code: body.code });
      const session = verified.data;
      if (verified.error || !session || !await activeAdmin(session.access_token)) return deny();
      jar.delete(pendingCookie);
      jar.set(adminCookie, session.access_token, { ...flags, maxAge: session.expires_in });
      return NextResponse.json({ success: true });
    }

    const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    if (!email || email.length > 254 || typeof body.password !== "string" || !body.password) return deny();
    const limited = await limitSubject("admin", "login:" + email);
    if (limited) return limited;
    const { data, error } = await auth.signInWithPassword({ email, password: body.password });
    if (error || !data.session || data.user.app_metadata.role !== "admin") return deny();
    const factors = await auth.mfa.listFactors();
    if (factors.error) return deny();
    let factor = factors.data.totp[0]?.id;
    let setupKey;
    if (!factor) {
      if (factors.data.all.some(item => item.status === "verified")) return deny();
      // First enrollment is available only to an already provisioned administrator.
      // Clear abandoned, unverified setup attempts before issuing another key.
      for (const item of factors.data.all) {
        if (item.factor_type === "totp" && item.status === "unverified") {
          await auth.mfa.unenroll({ factorId: item.id });
        }
      }
      const enrolled = await auth.mfa.enroll({ factorType: "totp", issuer: "SkillUni" });
      if (enrolled.error) return deny();
      factor = enrolled.data.id;
      setupKey = enrolled.data.totp.secret;
    }
    const { access_token, refresh_token } = data.session;
    const payload = Buffer.from(JSON.stringify({ access_token, refresh_token, email, factor, until: Date.now() + 300000 })).toString("base64url");
    jar.set(pendingCookie, payload + "." + signature(payload).toString("base64url"),
      { ...flags, maxAge: 300 });
    return NextResponse.json({ requiresMfa: true, setupKey }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return deny();
  }
}

export async function DELETE() {
  const jar = await cookies();
  const token = jar.get(adminCookie)?.value;
  const pending = jar.get(pendingCookie)?.value;
  try {
    for (const value of [token, pending ? readPending(pending).access_token : null]) {
      if (value) {
        const { error } = await supabaseAdmin.auth.admin.signOut(value, "local");
        if (error) throw error;
      }
    }
    return NextResponse.json({ success: true });
  } catch {
    return NextResponse.json({ error: "Signed out locally. Session revocation could not be verified." }, { status: 503 });
  } finally {
    jar.delete(adminCookie);
    jar.delete(pendingCookie);
  }
}
