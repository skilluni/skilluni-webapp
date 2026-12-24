import { NextResponse } from "next/server";
import { DEFAULT_AVATAR, isAvatarId } from "../../../../lib/avatars";
import { createServerAuth } from "../../../../lib/serverAuth";
import { limitNetwork, limitSubject } from "../../../../lib/rateLimit";
import { getAppOrigin } from "../../../../lib/getAppOrigin";
import { field, validEmail, validPassword, validUsername } from "../../../../lib/validation";

export async function POST(request: Request) {
  const limited = await limitNetwork(request, "signup");
  if (limited) return limited;
  const body = await request.json().catch(() => null);
  const name = field(body?.name);
  const email = field(body?.email, 254).toLowerCase();
  const username = field(body?.username).toLowerCase();
  const institution = body?.institution ?? "Independent";
  const avatarId = body?.avatar_id === undefined ? DEFAULT_AVATAR : body.avatar_id;
  const invalid = () => NextResponse.json({ error: "Check your account details and try again." }, { status: 400 });
  if (!name || !validEmail(email) || !validUsername(username) || !validPassword(body?.password) ||
      !isAvatarId(avatarId) || !["School", "University", "Independent"].includes(institution)) return invalid();
  const metadata = {
    name, username, institution, avatar_id: avatarId,
    board_of_study: institution === "School" ? field(body.board_of_study) : null,
    class: institution === "School" ? field(body.class) : null,
    school_name: institution === "School" ? field(body.school_name) : null,
    university_name: institution === "University" ? field(body.university_name) : null,
    course: institution === "University" ? field(body.course) : null,
  };
  if (Object.values(metadata).includes("")) return invalid();
  const blocked = await limitSubject("signup", email);
  if (blocked) return blocked;
  try {
    // The auth.users trigger inserts the profile in the same transaction.
    // Never upsert an ID returned by an unconfirmed or obfuscated signup.
    const { data, error } = await createServerAuth().auth.signUp({
      email, password: body.password, options: { data: metadata, emailRedirectTo: getAppOrigin() + "/signin" },
    });
    if (error || !data.user) return invalid();
    const session = data.session && {
      access_token: data.session.access_token, refresh_token: data.session.refresh_token,
    };
    return NextResponse.json({ success: true, session }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "Signup temporarily unavailable." }, { status: 503 });
  }
}
