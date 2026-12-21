import { NextResponse } from "next/server";
import { createServerAuth } from "../../../../lib/serverAuth";
import { limitNetwork, limitSubject } from "../../../../lib/rateLimit";
import { recoveryEmail } from "../../../../lib/recovery";
import { getAppOrigin } from "../../../../lib/getAppOrigin";

export async function POST(request: Request) {
  const limited = await limitNetwork(request, "recover");
  if (limited) return limited;
  const body = await request.json().catch(() => null);
  if (!body?.username) return NextResponse.json({ error: "Username or email required." }, { status: 400 });
  try {
    const email = await recoveryEmail(body.username);
    const blocked = await limitSubject("recover", email ?? String(body.username).slice(0, 254));
    if (blocked) return blocked;
    if (email) {
      const { error } = await createServerAuth().auth.resetPasswordForEmail(email, {
        redirectTo: getAppOrigin() + "/signin",
      });
      if (error) console.warn("Recovery delivery failed");
    }
  } catch {
    console.error("Recovery service unavailable");
  }
  return NextResponse.json({ success: true, message: "If the account exists, check its email for a recovery code." });
}
