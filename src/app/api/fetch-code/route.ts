import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { limitNetwork, limitSubject } from "../../../lib/rateLimit";

export const dynamic = "force-dynamic";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || "";
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || "";

function getAdmin() {
  return createClient(supabaseUrl, supabaseServiceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

function getLanguageFromExtension(filename: string): string {
  const ext = filename.split(".").pop()?.toLowerCase();
  switch (ext) {
    case "java":
      return "java";
    case "py":
      return "python";
    case "js":
      case "jsx":
      return "javascript";
    case "ts":
      case "tsx":
      return "typescript";
    case "cpp":
      case "cc":
      case "cxx":
      return "cpp";
    case "c":
      case "h":
      return "c";
    case "html":
      return "html";
    case "css":
      return "css";
    case "json":
      return "json";
    case "md":
      return "markdown";
    case "sql":
      return "sql";
    case "xml":
      return "xml";
    case "yaml":
      case "yml":
      return "yaml";
    default:
      return "plaintext";
  }
}

export async function GET(request: Request) {
  try {
    const limited = await limitNetwork(request, "code");
    if (limited) return limited;
    const token = request.headers.get("authorization")?.replace("Bearer ", "");
    if (!token) {
      return NextResponse.json({ error: true, message: "Unauthorized" }, { status: 401 });
    }

    const admin = getAdmin();
    const { data: { user }, error: authErr } = await admin.auth.getUser(token);
    if (authErr || !user) {
      return NextResponse.json({ error: true, message: "Unauthorized" }, { status: 401 });
    }

    const userLimit = await limitSubject("code", user.id);
    if (userLimit) return userLimit;
    const { searchParams } = new URL(request.url);
    const lectureId = searchParams.get("lecture");
    const index = searchParams.get("file");
    if (!lectureId || !index || !/^\d{1,5}$/.test(index)) {
      return NextResponse.json({ error: true, message: "Lecture and file number required." }, { status: 400 });
    }
    const { data, error } = await admin.from("lectures").select("code_files").eq("id", lectureId).maybeSingle();
    const url = data?.code_files?.[Number(index)];
    if (error || typeof url !== "string") {
      return NextResponse.json({ error: true, message: "File not found." }, { status: 404 });
    }
    let parsedUrl;
    try {
      parsedUrl = new URL(url);
    } catch {
      return NextResponse.json({ error: true, message: "Invalid URL format" }, { status: 400 });
    }

    if (parsedUrl.protocol !== "https:") {
      return NextResponse.json({ error: true, message: "Only HTTPS URLs are allowed" }, { status: 400 });
    }

    const hostname = parsedUrl.hostname.toLowerCase();
    const isGoogleDomain = hostname === "docs.google.com" || hostname === "drive.google.com";
    if (!isGoogleDomain) {
      return NextResponse.json({ error: true, message: "Only Google Drive or Google Docs URLs are allowed" }, { status: 400 });
    }

    // Extract File ID from Google Drive URL
    let fileId = "";
    const dMatch = url.match(/\/d\/([a-zA-Z0-9_-]+)/);
    if (dMatch) {
      fileId = dMatch[1];
    } else {
      const idMatch = url.match(/[?&]id=([a-zA-Z0-9_-]+)/);
      if (idMatch) {
        fileId = idMatch[1];
      }
    }

    if (!fileId) {
      return NextResponse.json({
        error: true,
        message: "Could not parse Google Drive File ID from URL.",
        url,
      }, { status: 400 });
    }

    // Google Drive direct download endpoint
    const downloadUrl = `https://docs.google.com/uc?export=download&id=${fileId}`;

    const res = await fetch(downloadUrl, {
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36",
      },
      signal: AbortSignal.timeout(8000),
    });

    if (!res.ok) {
      return NextResponse.json({
        error: true,
        message: `Google Drive file fetch failed with status ${res.status}. Make sure the file is shared as 'Anyone with the link can view'.`,
        url,
      }, { status: 502 });
    }

    // Try to get filename from content-disposition
    const disposition = res.headers.get("content-disposition");
    let name = "code-file";
    if (disposition) {
      const filenameMatch = disposition.match(/filename="?([^";]+)"?/);
      if (filenameMatch && filenameMatch[1]) {
        name = filenameMatch[1];
      }
    }

    // Implement response size cap (e.g. 2 MB)
    let content = "";
    if (res.body) {
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let totalBytes = 0;
      const limit = 2 * 1024 * 1024; // 2 MB

      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;

          totalBytes += value.length;
          if (totalBytes > limit) {
            await reader.cancel();
            return NextResponse.json({ error: true, message: "File exceeds 2 MiB." }, { status: 413 });
          }
          content += decoder.decode(value, { stream: true });
        }
        content += decoder.decode(); // flush
      } finally {
        reader.releaseLock();
      }
    } else {
      content = await res.text();
      if (new TextEncoder().encode(content).length > 2 * 1024 * 1024) {
        return NextResponse.json({ error: true, message: "File exceeds 2 MiB." }, { status: 413 });
      }
    }

    // Check if the response is HTML, which means Google Drive returned a landing page/error instead of raw file text
    if (content.trim().startsWith("<!DOCTYPE html>") || content.trim().startsWith("<html")) {
      return NextResponse.json({
        error: true,
        message: "Google Drive returned an HTML page instead of raw code. Please make sure the sharing link is public ('Anyone with the link' can View) and is not a folder link.",
        url,
      }, { status: 502 });
    }

    const language = getLanguageFromExtension(name);

    return NextResponse.json({
      name,
      content,
      language,
      url,
    });
  } catch (error) {
    console.error("Fetch code API route error:", error);
    return NextResponse.json({
      error: true,
      message: "Could not download file.",
    }, { status: 502 });
  }
}
