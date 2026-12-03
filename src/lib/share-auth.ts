import { NextRequest } from "next/server";

// Shared token check for the phone endpoints (/api/share and /api/flag).
//
// SHARE_TOKEN holds the original token; SHARE_TOKENS is an optional
// comma-separated list of extra tokens, one per extra person, so any one phone
// can be cut off without touching the others.
//
// A bare "Not authorized" was impossible to debug from a phone, so a failure
// now says WHY (no code arrived vs. a code arrived but didn't match) and logs
// the shape of the request (never the token itself) to the Vercel runtime log.

function validTokens(): string[] {
  const tokens: string[] = [];
  const primary = (process.env.SHARE_TOKEN || "").trim();
  if (primary) tokens.push(primary);
  for (const t of (process.env.SHARE_TOKENS || "").split(",")) {
    const trimmed = t.trim();
    if (trimmed) tokens.push(trimmed);
  }
  return tokens;
}

// Compare without leaking length/prefix information through timing.
function equalsConstantTime(expected: string, provided: string): boolean {
  if (expected.length !== provided.length) return false;
  let diff = 0;
  for (let i = 0; i < expected.length; i++) {
    diff |= expected.charCodeAt(i) ^ provided.charCodeAt(i);
  }
  return diff === 0;
}

export function tokenMatches(providedRaw: string): boolean {
  // Both sides are trimmed: a stray trailing newline looks exactly like a wrong token.
  const provided = (providedRaw || "").trim();
  if (!provided) return false;
  let matched = false;
  for (const expected of validTokens()) {
    if (equalsConstantTime(expected, provided)) matched = true;
  }
  return matched;
}

// Plain-English reason for a failed check, safe to show on the phone. It only
// describes what the caller sent, never the real token.
export function authFailureMessage(providedRaw: string): string {
  const provided = (providedRaw || "").trim();
  if (!provided) {
    return "Not authorized: no code arrived with this request. The Shortcut or page didn't send it.";
  }
  const lengths = validTokens().map((t) => t.length);
  const sameLength = lengths.includes(provided.length);
  return (
    `Not authorized: a code arrived (${provided.length} characters, starts "${provided.slice(0, 4)}") ` +
    (sameLength ? "but it doesn't match." : "but it's the wrong length, so it may be cut off or have extra text.")
  );
}

export function logAuthFailure(endpoint: string, req: NextRequest, providedRaw: string) {
  const provided = (providedRaw || "").trim();
  console.warn(
    `[${endpoint}] auth failed`,
    JSON.stringify({
      method: req.method,
      host: req.headers.get("host"),
      contentType: req.headers.get("content-type"),
      userAgent: req.headers.get("user-agent"),
      providedLength: provided.length,
      providedHasWhitespace: /\s/.test(provided),
      validLengths: validTokens().map((t) => t.length),
    })
  );
}

// Read the request fields whether the caller sent JSON, a form, or query params.
// iOS Shortcuts can send any of these depending on how "Get Contents of URL" is set.
export async function readShareFields(req: NextRequest): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  req.nextUrl.searchParams.forEach((v, k) => (out[k] = v));
  if (req.method !== "POST") return out;

  const raw = await req.text().catch(() => "");
  if (!raw) return out;
  try {
    const body = JSON.parse(raw);
    if (body && typeof body === "object") {
      for (const [k, v] of Object.entries(body)) if (v != null) out[k] = String(v);
      return out;
    }
  } catch {
    // not JSON; fall through
  }
  new URLSearchParams(raw).forEach((v, k) => (out[k] = v));
  return out;
}
