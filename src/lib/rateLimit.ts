import { createHmac } from "node:crypto";
import { isIP } from "node:net";
import { NextResponse } from "next/server";
import { supabaseAdmin } from "./supabase-admin";

// Each action has a shared-network ceiling and an independent principal budget.
// Only use Vercel's overwritten address on Vercel. Local clients share loopback.
const budgets = {
  signin: [100, 10, 60],
  signup: [50, 5, 60],
  recover: [50, 5, 60],
  verify: [100, 10, 60],
  admin: [25, 5, 900],
  change: [50, 5, 900],
  delete: [50, 5, 900],
  code: [300, 30, 60],
  comments: [60, 30, 60],
} as const;
type Action = keyof typeof budgets;

async function consume(action: Action, kind: "ip" | "subject", value: string) {
  const [network, individual, seconds] = budgets[action];
  try {
    const bucket = createHmac("sha256", process.env.SUPABASE_SERVICE_ROLE_KEY!)
      .update(JSON.stringify([process.env.VERCEL_ENV || "local", action, kind, value]))
      .digest("hex");
    const { data, error } = await supabaseAdmin.rpc("skilluni_consume", {
      p_bucket: bucket, p_limit: kind === "ip" ? network : individual, p_seconds: seconds,
    }).abortSignal(AbortSignal.timeout(4000));
    if (error || !Number.isSafeInteger(data) || data < 0 || data > seconds) throw Error("Quota unavailable");
    if (!data) return null;
    return NextResponse.json({ error: "Too many attempts. Please try again later.", message: "Too many requests. Please try again later." },
      { status: 429, headers: { "Retry-After": String(data), "Cache-Control": "no-store" } });
  } catch {
    console.error("Security quota unavailable", { action, kind });
    return NextResponse.json({ error: "Temporarily unavailable. Please try again shortly." },
      { status: 503, headers: { "Retry-After": "10", "Cache-Control": "no-store" } });
  }
}

export function limitNetwork(request: Request, action: Action) {
  const ip = process.env.VERCEL === "1" ? request.headers.get("x-forwarded-for")?.split(",")[0].trim() : "127.0.0.1";
  if (!ip || !isIP(ip)) {
    console.error("Missing trusted address", { action });
    return NextResponse.json({ error: "Temporarily unavailable" }, { status: 503 });
  }
  return consume(action, "ip", ip);
}

export function limitSubject(action: Action, id: string) {
  return consume(action, "subject", id.trim().toLowerCase());
}
