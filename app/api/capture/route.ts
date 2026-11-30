import { createHash, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { getServerSupabase, requireAuth } from "@/lib/supabase-server";
import { OWNER_ID } from "@/lib/money/constants";
import { parseCapture, type CaptureInput } from "@/lib/money/capture";
import { needsReceiptHelp, refineReceipt } from "@/lib/money/capture-ai";
import { generateJSON, isGeminiConfigured } from "@/lib/money/ai";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

const MAX_BODY_BYTES = 16_000;

/** Shortcuts authenticate with a capture-only bearer token; the app uses its session. */
function hasCaptureToken(req: Request): boolean {
  const secret = process.env.MONEY_CAPTURE_TOKEN;
  const header = req.headers.get("authorization") ?? "";
  if (!secret || secret.length < 24 || !header.startsWith("Bearer ")) return false;
  const a = Buffer.from(header.slice(7));
  const b = Buffer.from(secret);
  return a.length === b.length && timingSafeEqual(a, b);
}

// A slow model must not stall the Shortcut: past the limit, keep the rule-based reading.
function withTimeout<T>(ms: number, p: Promise<T>): Promise<T> {
  return Promise.race([p, new Promise<T>((_, reject) => setTimeout(() => reject(new Error("timeout")), ms))]);
}

function summaryOf(draft: ReturnType<typeof parseCapture>): string {
  return [
    draft.amount != null ? `${draft.currency ?? "?"} ${draft.amount.toFixed(2)}` : "Amount needed",
    draft.merchant ?? draft.source_label,
    draft.uncertain.length ? `check ${draft.uncertain.join(", ")}` : null,
  ].filter(Boolean).join(" · ");
}

function todayEST(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Toronto" }).format(new Date());
}

/**
 * POST /api/capture — create a draft from shared text or structured fields.
 * Accepts JSON or plain text. Never creates a ledger transaction.
 */
export async function POST(req: Request) {
  if (!hasCaptureToken(req)) {
    const authErr = await requireAuth();
    if (authErr) {
      return NextResponse.json(
        { error: "Unauthorized", summary: "Not saved: check the Authorization header is \"Bearer \" + your token" },
        { status: 401 },
      );
    }
  }

  const raw = await req.text();
  if (new TextEncoder().encode(raw).byteLength > MAX_BODY_BYTES) {
    return NextResponse.json({ error: "Capture is too large", summary: "Not saved: text too long" }, { status: 413 });
  }
  let input: CaptureInput;
  try {
    input = (req.headers.get("content-type") ?? "").includes("application/json")
      ? (JSON.parse(raw) as CaptureInput)
      : { text: raw, source: new URL(req.url).searchParams.get("source") };
  } catch {
    return NextResponse.json({ error: "Invalid JSON", summary: "Not saved: request body must be JSON" }, { status: 400 });
  }
  if (typeof input !== "object" || input === null) {
    return NextResponse.json({ error: "Invalid capture", summary: "Not saved: unreadable request" }, { status: 400 });
  }
  for (const k of ["text", "source", "sender", "merchant", "currency", "card", "date"] as const) {
    if (input[k] != null && typeof input[k] !== "string") input[k] = String(input[k]);
  }
  if (!input.text?.trim() && input.amount == null && !input.merchant) {
    return NextResponse.json({ error: "Nothing to capture", summary: "Not saved: no text was sent. Share text or a screenshot to the shortcut." }, { status: 400 });
  }

  let draft = parseCapture(input, todayEST());
  const text = (input.text ?? "").replace(/\s+/g, " ").trim();
  if (text && isGeminiConfigured() && needsReceiptHelp(input.text ?? "", draft)) {
    // Receipts vary too much for rules alone; the model's answer is checked against the text.
    draft = await refineReceipt(input.text ?? "", draft, (t) => withTimeout(8_000,
      generateJSON(
        'You read OCR text from a purchase receipt. Reply with JSON {"merchant": string|null, "total": number|null, "currency": "CAD"|"USD"|"EGP"|null}. merchant is the business or brand name (1 to 4 words) exactly as written in the text, never a slogan, tagline, address, mall name or item; null if no business name is written. total is the final amount paid, including tax. Never guess values that are not in the text.',
        t.slice(0, 4000),
      ),
    ));
  }
  // The same alert shared twice (or a Shortcut retry) must not create two drafts.
  // Same text = same capture; fields only identify text-less captures (AI output can vary).
  const dedupe_hash = createHash("sha256")
    .update(JSON.stringify(text ? [draft.source, text] : [draft.source, draft.amount, draft.merchant, draft.occurred_on, draft.card_hint]))
    .digest("hex");

  const supabase = getServerSupabase();
  const { data: existing } = await supabase
    .from("money_capture_drafts")
    .select("id, status")
    .eq("user_id", OWNER_ID)
    .eq("dedupe_hash", dedupe_hash)
    .maybeSingle();
  if (existing && existing.status !== "dismissed" && existing.status !== "pending") {
    return NextResponse.json({ ok: true, duplicate: true, id: existing.id, summary: "Already added from your inbox" });
  }
  if (existing) {
    // Sent again while pending (re-read with the current rules) or after you dismissed it
    // (bring it back). Edits in the inbox aren't stored until you confirm, so nothing is lost.
    const { error: reviveError } = await supabase
      .from("money_capture_drafts")
      .update({ ...draft, status: "pending", transaction_id: null, resolved_at: null, created_at: new Date().toISOString() })
      .eq("id", existing.id)
      .eq("user_id", OWNER_ID);
    if (reviveError) return NextResponse.json({ error: "Could not save draft", summary: "Not saved: server error, try again" }, { status: 500 });
    return NextResponse.json({ ok: true, id: existing.id, summary: summaryOf(draft) }, { status: 201 });
  }

  const { data, error } = await supabase
    .from("money_capture_drafts")
    .insert({ ...draft, dedupe_hash, user_id: OWNER_ID })
    .select("id")
    .single();
  if (error) {
    // A simultaneous retry won the insert: the draft is saved, so report it as a duplicate.
    if (error.code === "23505") {
      return NextResponse.json({ ok: true, duplicate: true, summary: "Already in your inbox" });
    }
    return NextResponse.json({ error: "Could not save draft", summary: "Not saved: server error, try again" }, { status: 500 });
  }

  return NextResponse.json({ ok: true, id: data.id, summary: summaryOf(draft) }, { status: 201 });
}

/** GET /api/capture: tells the signed-in app whether Shortcuts can authenticate. */
export async function GET(req: Request) {
  const authErr = await requireAuth();
  if (authErr) return authErr;
  const secret = process.env.MONEY_CAPTURE_TOKEN;
  const configured = !!secret && secret.length >= 24;
  // ?reveal=1 lets the PIN-signed-in owner copy the token into a Shortcut. The session
  // already has full data access; the token itself can only create drafts.
  const reveal = new URL(req.url).searchParams.get("reveal") === "1";
  return NextResponse.json(
    reveal && configured ? { configured, token: secret } : { configured },
    { headers: { "Cache-Control": "no-store, private" } },
  );
}
