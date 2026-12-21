import { NextResponse } from "next/server";
import { createServerAuth } from "../../../../lib/serverAuth";
import { limitNetwork, limitSubject } from "../../../../lib/rateLimit";
import { supabaseAdmin } from "../../../../lib/supabase-admin";
import { field } from "../../../../lib/validation";

export async function POST(request: Request) {
  const limited = await limitNetwork(request, "signin");
  if (limited) return limited;
  const body = await request.json().catch(() => null);
  const username = field(body?.username).toLowerCase();
  if (!username || typeof body?.password !== "string" || !body.password) {
    return NextResponse.json({ error: "Username and password are required." }, { status: 400 });
  }
  const blocked = await limitSubject("signin", username);
  if (blocked) return blocked;
  const invalid = () => NextResponse.json({ error: "Invalid username or password." }, { status: 401 });
  try {
    const { data: email, error } = await supabaseAdmin.rpc("get_email_by_username", { username_input: username });
    if (error || !email) return invalid();
    const result = await createServerAuth().auth.signInWithPassword({ email, password: body.password });
    if (result.error || !result.data.session) return invalid();
    const { access_token, refresh_token } = result.data.session;
    return NextResponse.json({ success: true, session: { access_token, refresh_token } },
      { headers: { "Cache-Control": "no-store" } });
  } catch {
    return invalid();
  }
}
