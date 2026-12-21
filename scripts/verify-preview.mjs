// Only run in Vercel preview builds. A random, short-lived counter never
// overlaps student quotas and requires no production traffic or user records.
import { createClient } from "@supabase/supabase-js";
import { randomBytes } from "node:crypto";
import { strict as assert } from "node:assert";

if (process.env.VERCEL_ENV === "preview") {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const client = () => createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const bucket = randomBytes(32).toString("hex");
  async function reserve() {
    const { data, error } = await client().rpc("skilluni_consume", {
      p_bucket: bucket, p_limit: 2, p_seconds: 5,
    }).abortSignal(AbortSignal.timeout(4000));
    assert.ok(!error && Number.isSafeInteger(data), "Shared counter unavailable");
    return data;
  }
  const results = await Promise.all([reserve(), reserve(), reserve(), reserve()]);
  assert.equal(results.filter(n => n === 0).length, 2);
  assert.equal(results.filter(n => n > 0 && n <= 5).length, 2);
  await new Promise(resolve => setTimeout(resolve, 5100));
  assert.equal(await reserve(), 0);
  console.log("Preview quota verified: two admitted, two limited, one admitted after expiry.");
}
