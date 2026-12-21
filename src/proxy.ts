import { NextResponse, type NextRequest } from "next/server";
import { activeAdmin, adminCookie } from "./lib/adminAuth";

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const adminPage = pathname.startsWith("/admin/");
  const restricted = adminPage || pathname === "/api/youtube-comments" ||
    (["/api/courses", "/api/testimonials"].includes(pathname) && request.method !== "GET");
  if (restricted) {
    const token = request.cookies.get(adminCookie)?.value;
    if (!token || !(await activeAdmin(token).catch(() => null))) {
      return adminPage ? NextResponse.redirect(new URL("/admin", request.url))
        : NextResponse.json({ error: "Unauthorized access" }, { status: 401 });
    }
  }
  if (pathname.startsWith("/api/")) return NextResponse.next();

  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  const dev = process.env.NODE_ENV === "development";
  const csp = [
    "default-src 'self'", "base-uri 'none'", "object-src 'none'", "frame-ancestors 'none'", "form-action 'self'",
    "script-src 'self' 'nonce-" + nonce + "' 'strict-dynamic'" + (dev ? " 'unsafe-eval'" : ""),
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "img-src 'self' https: data: blob:", "font-src 'self' https://fonts.gstatic.com data:",
    "connect-src 'self' https://*.supabase.co" + (dev ? " ws: wss:" : ""),
    "worker-src 'self' blob:", "frame-src 'self' https://www.youtube.com https://youtube.com",
  ].join("; ");
  const headers = new Headers(request.headers);
  headers.set("Content-Security-Policy", csp);
  const response = NextResponse.next({ request: { headers } });
  response.headers.set("Content-Security-Policy", csp);
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
