import { NextResponse } from "next/server";
import { createServerAuth } from "../../../../lib/serverAuth";
import { limitNetwork, limitSubject } from "../../../../lib/rateLimit";
import { validPassword } from "../../../../lib/validation";

export async function POST(request: Request) {
  const limited = await limitNetwork(request, "change");
  if (limited) return limited;
  const token = request.headers.get("authorization")?.match(/^Bearer (\S+)$/i)?.[1];
  const unauthorized = () => NextResponse.json({ error: "Please sign in again." }, { status: 401 });
  if (!token) return unauthorized();
  const { auth } = createServerAuth();
  const { data: { user }, error } = await auth.getUser(token);
  if (error || !user?.email) return unauthorized();
  const blocked = await limitSubject("change", user.id);
  if (blocked) return blocked;
  const body = await request.json().catch(() => null);
  if (!validPassword(body?.newPassword) || typeof body.currentPassword !== "string" ||
      body.currentPassword === body.newPassword || body.confirmPassword !== body.newPassword) {
    return NextResponse.json({ error: "Check the current and new passwords." }, { status: 400 });
  }
  const login = await auth.signInWithPassword({ email: user.email, password: body.currentPassword });
  if (login.error || login.data.user.id !== user.id) return unauthorized();
  const result = await auth.updateUser({ password: body.newPassword });
  if (result.error) {
    await auth.signOut({ scope: "local" });
    return NextResponse.json({ error: "Could not change password." }, { status: 400 });
  }
  // Password updates can revoke older sessions, including the browser's previous one.
  const { access_token, refresh_token } = login.data.session;
  return NextResponse.json({ success: true, message: "Password changed successfully.", session: { access_token, refresh_token } },
    { headers: { "Cache-Control": "no-store" } });
}
