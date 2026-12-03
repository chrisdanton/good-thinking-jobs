import { NextRequest, NextResponse } from "next/server";
import { applyFlag } from "@/lib/apply-flag";
import { tokenMatches, authFailureMessage, logAuthFailure, readShareFields } from "@/lib/share-auth";

// POST/GET /api/flag  { token, url, note }
//
// The phone "fix this" endpoint. From his phone, Chris shares a job (either its
// board link, .../jobs/<id>, or the original apply link) plus a short plain note
// of what's wrong — "salary is 166k to 276k", "company should be LEGO", "take it
// down". The note is parsed deterministically (see flag-note.ts) and applied to
// the row; anything unparseable is emailed for a human rather than guessed at.
//
// The same behaviour is also reachable through /api/share (a share that carries a
// note is treated as a fix), so Chris's one existing Shortcut can do both. This
// endpoint stays as the dedicated, self-documenting entry point.
//
// Auth reuses SHARE_TOKEN — the same secret the "post a job" Shortcut carries.

export const dynamic = "force-dynamic";

async function handle(req: NextRequest, token: string, rawUrl: string, note: string) {
  if (!process.env.SHARE_TOKEN) {
    return NextResponse.json(
      { ok: false, message: "Flagging isn't set up yet — add a SHARE_TOKEN in Vercel." },
      { status: 500 }
    );
  }
  if (!tokenMatches(token)) {
    logAuthFailure("flag", req, token);
    return NextResponse.json({ ok: false, message: authFailureMessage(token) }, { status: 401 });
  }

  const result = await applyFlag(rawUrl, note);
  return NextResponse.json(
    { ok: result.ok, id: result.id, applied: result.applied, message: result.message },
    { status: result.status }
  );
}

// POST accepts JSON or a form body; GET (query params) lets a flag be fired by
// pasting a link in a browser for testing.
async function fromRequest(req: NextRequest) {
  const f = await readShareFields(req);
  return handle(req, f.token || "", f.url || f.job || "", f.note || f.text || f.fix || "");
}

export async function POST(req: NextRequest) {
  return fromRequest(req);
}

export async function GET(req: NextRequest) {
  return fromRequest(req);
}
