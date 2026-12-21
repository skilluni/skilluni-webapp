import { supabaseAdmin } from "./supabase-admin";
import { field, validEmail, validUsername } from "./validation";

export async function recoveryEmail(value: unknown) {
  const id = field(value, 254).toLowerCase();
  if (validEmail(id)) return id;
  if (!validUsername(id)) return null;
  const { data, error } = await supabaseAdmin.rpc("get_email_by_username", { username_input: id });
  if (error) throw Error("Lookup unavailable");
  return typeof data === "string" && validEmail(data) ? data.toLowerCase() : null;
}
