export function getAppOrigin(): string {
  const url = process.env.VERCEL_ENV === "preview" && process.env.VERCEL_URL
    ? "https://" + process.env.VERCEL_URL
    : process.env.NEXT_PUBLIC_APP_URL;
  if (!url && process.env.NODE_ENV !== "production") return "http://localhost:3000";
  if (!url) throw Error("Application origin missing");
  const parsed = new URL(url.includes("://") ? url : "https://" + url);
  if (parsed.protocol !== "https:" && process.env.NODE_ENV === "production") throw Error("HTTPS required");
  return parsed.origin;
}
