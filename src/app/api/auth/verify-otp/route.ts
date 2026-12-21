import { NextResponse } from "next/server";
import { createServerAuth } from "../../../../lib/serverAuth";
import { limitNetwork, limitSubject } from "../../../../lib/rateLimit";
import { recoveryEmail } from "../../../../lib/recovery";

export async function POST(request: Request) {
  const limited = await limitNetwork(request, "verify");
  if (limited) return limited;
  const body = await request.json().catch(() => null);
  if (!body?.username || typeof body.token !== "string") {
    return NextResponse.json({ error: "Username and verification code required." }, { status: 400 });
  }
  const invalid = () => NextResponse.json({ error: "Invalid or expired verification code." }, { status: 401 });
  try {
    const email = await recoveryEmail(body.username);
    const blocked = await limitSubject("verify", email ?? String(body.username).slice(0, 254));
    if (blocked) return blocked;
    const token = body.token.trim();
    if (!email || !/^\d{6,10}$/.test(token)) return invalid();
    const { data, error } = await createServerAuth().auth.verifyOtp({ email, token, type: "recovery" });
    if (error || !data.session) return invalid();
    const { access_token, refresh_token } = data.session;
    return NextResponse.json({ success: true, session: { access_token, refresh_token } },
      { headers: { "Cache-Control": "no-store" } });
  } catch {
    return invalid();
  }
}
