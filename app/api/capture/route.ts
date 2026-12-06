import { createHash, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { getServerSupabase, requireAuth } from "@/lib/supabase-server";
import { OWNER_ID } from "@/lib/money/constants";
import { maskLongNumbers, parseCapture, rejectionReason, type CaptureInput } from "@/lib/money/capture";
import { needsReceiptHelp, refineReceipt } from "@/lib/money/capture-ai";
import { generateJSON, isGeminiConfigured } from "@/lib/money/ai";
import { paymentCandidates, resolveCaptureAccount, type PaymentCandidate } from "@/lib/money/account-resolution";
import type { Account, CreditCard } from "@/lib/money/database.types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

const MAX_BODY_BYTES = 16_000;
const HOURLY_LIMIT = 60;

/**
 * Shortcuts authenticate with a capture-only bearer token; the app uses its session.
 * MONEY_CAPTURE_TOKEN_PREVIOUS keeps the old token working while you update Shortcuts
 * during a rotation; remove it once they all use the new one.
 */
function hasCaptureToken(req: Request): boolean {
  const header = req.headers.get("authorization") ?? "";
  if (!header.startsWith("Bearer ")) return false;
  const a = Buffer.from(header.slice(7));
  return [process.env.MONEY_CAPTURE_TOKEN, process.env.MONEY_CAPTURE_TOKEN_PREVIOUS].some((secret) => {
    if (!secret || secret.length < 24) return false;
    const b = Buffer.from(secret);
    return a.length === b.length && timingSafeEqual(a, b);
  });
}

/**
 * Every reply carries `status` so callers never have to guess from `summary`:
 * saved / duplicate / test are successes (the draft is in the inbox, or nothing was meant
 * to be written); rejected and unauthorized won't succeed on retry; rate_limited and error may.
 */
type CaptureStatus = "saved" | "duplicate" | "test" | "rejected" | "unauthorized" | "rate_limited" | "error";
function reply(status: CaptureStatus, summary: string, http: number, extra: Record<string, unknown> = {}) {
  const ok = status === "saved" || status === "duplicate" || status === "test";
  return NextResponse.json({ ok, status, summary, ...(ok ? {} : { error: summary }), ...extra }, { status: http });
}

const SELF_TEST = "DEBUG SELF TEST";

// A slow model must not stall the Shortcut: past the limit, keep the rule-based reading.
function withTimeout<T>(ms: number, p: Promise<T>): Promise<T> {
  return Promise.race([p, new Promise<T>((_, reject) => setTimeout(() => reject(new Error("timeout")), ms))]);
}

function summaryOf(draft: ReturnType<typeof parseCapture>, account: PaymentCandidate | null): string {
  return [
    draft.amount != null ? `${draft.currency ?? "?"} ${draft.amount.toFixed(2)}` : "Amount needed",
    draft.merchant ?? draft.source_label,
    account?.name,
    draft.uncertain.length ? `check ${draft.uncertain.join(", ")}` : null,
  ].filter(Boolean).join(" · ");
}

/** Your active accounts and cards. A failed read only means the capture isn't matched to one. */
async function ownerCandidates(supabase: ReturnType<typeof getServerSupabase>): Promise<PaymentCandidate[]> {
  try {
    const [accounts, cards] = await Promise.all([
      supabase.from("money_accounts").select("id, name, type, currency, archived, aliases").eq("user_id", OWNER_ID),
      supabase.from("money_credit_cards").select("id, name, currency, archived, aliases").eq("user_id", OWNER_ID),
    ]);
    return paymentCandidates((accounts.data ?? []) as Account[], (cards.data ?? []) as CreditCard[]);
  } catch {
    return [];
  }
}

function todayEST(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Toronto" }).format(new Date());
}

/**
 * POST /api/capture — create a draft from shared text or structured fields.
 * Accepts JSON or plain text. Never creates a ledger transaction.
 * `dry_run: true` (or the text "DEBUG SELF TEST") checks auth and parsing without writing.
 */
export async function POST(req: Request) {
  if (!hasCaptureToken(req)) {
    const authErr = await requireAuth();
    if (authErr) {
      return reply("unauthorized", "Not saved: check the Authorization header is \"Bearer \" + your token", 401);
    }
  }

  const raw = await req.text();
  if (new TextEncoder().encode(raw).byteLength > MAX_BODY_BYTES) {
    return reply("rejected", "Not saved: text too long", 413);
  }
  let input: CaptureInput;
  try {
    const declaredJson = (req.headers.get("content-type") ?? "").includes("application/json");
    // A Shortcut replaying a saved .json file may not label it as JSON.
    let parsed: unknown = null;
    if (declaredJson) parsed = JSON.parse(raw);
    else if (raw.trimStart().startsWith("{")) try { parsed = JSON.parse(raw); } catch { /* plain text that starts with "{" */ }
    input = (parsed as CaptureInput) ?? { text: raw, source: new URL(req.url).searchParams.get("source") };
  } catch {
    return reply("rejected", "Not saved: request body must be JSON", 400);
  }
  if (typeof input !== "object" || input === null) {
    return reply("rejected", "Not saved: unreadable request", 400);
  }
  for (const k of ["text", "source", "sender", "expected_sender", "merchant", "currency", "card", "date", "captured_at", "event_id"] as const) {
    if (input[k] != null && typeof input[k] !== "string") input[k] = String(input[k]);
  }
  const eventId = input.event_id?.trim().slice(0, 100) || null;
  const dryRun = (input as { dry_run?: unknown }).dry_run === true;
  if (input.text?.trim() === SELF_TEST) {
    return reply("test", "SELF_TEST_OK · token, network and server work. Nothing was saved.", 200);
  }
  // A Wallet tap with only the card still proves a purchase happened: keep it for review.
  // Manual runs of the Wallet automation send nothing at all and are rejected here.
  if (!input.text?.trim() && (input.amount == null || String(input.amount).trim() === "") && !input.merchant?.trim() && !input.card?.trim()) {
    return reply("rejected", "Not saved: nothing to capture. Share text or a screenshot to the shortcut.", 400);
  }

  let draft = parseCapture(input, todayEST());
  const rejection = rejectionReason(input, draft);
  if (rejection) return reply("rejected", `Not saved: ${rejection}`, 422);

  // Match the capture's card or account against yours now (dry runs included), so the stored
  // draft and the notification already carry its currency and name.
  const supabase = getServerSupabase();
  const resolved = resolveCaptureAccount(draft, await ownerCandidates(supabase));
  draft = resolved.draft;
  const account = resolved.account;
  const text = (input.text ?? "").replace(/\s+/g, " ").trim();
  // Receipts vary too much for rules alone; the model's answer is checked against the text.
  // Bank alerts and Wallet taps never go to the model, and long numbers are masked first.
  const refine = async () => {
    if (!text || !isGeminiConfigured() || !needsReceiptHelp(input.text ?? "", draft)) return;
    draft = await refineReceipt(input.text ?? "", draft, (t) => withTimeout(8_000,
      generateJSON(
        'You read OCR text from a purchase receipt. Reply with JSON {"merchant": string|null, "total": number|null, "currency": "CAD"|"USD"|"EGP"|null}. merchant is the business or brand name (1 to 4 words) exactly as written in the text, never a slogan, tagline, address, mall name or item; null if no business name is written. total is the final amount paid, including tax. Never guess values that are not in the text.',
        maskLongNumbers(t.slice(0, 4000)),
      ),
    ));
  };
  if (dryRun) {
    await refine();
    return reply("test", `Test only, nothing saved · ${summaryOf(draft, account)}`, 200, { draft, account: account?.name ?? null });
  }

  // The same alert shared twice (or a Shortcut retry) must not create two drafts.
  // An event id names one real-world event, so it wins: two identical coffees bought a
  // minute apart are two Wallet taps with different ids, not one. Without an id, same
  // text = same capture; fields only identify text-less captures (never sent to the model).
  const dedupe_hash = createHash("sha256")
    .update(JSON.stringify(
      // A bank reference names the transfer itself, so the SMS and a manual share of it
      // are one event; scoped to the bank and account it came from.
      draft.reference ? ["ref", "QNB", draft.card_hint, draft.reference]
      : eventId ? [draft.source, "event", eventId]
      : text ? [draft.source, text]
      : [draft.source, draft.amount, draft.merchant, draft.occurred_on, draft.card_hint],
    ))
    .digest("hex");

  const { data: existing } = await supabase
    .from("money_capture_drafts")
    .select("id, status")
    .eq("user_id", OWNER_ID)
    .eq("dedupe_hash", dedupe_hash)
    .maybeSingle();
  // Answered before any model call, so resending the same text costs nothing.
  if (existing && existing.status !== "dismissed") {
    // Say so when it merged: a second, real purchase typed identically must not vanish unnoticed.
    const summary = existing.status === "pending" ? `Already in your inbox · ${summaryOf(draft, account)}` : "Already added from your inbox";
    return reply("duplicate", summary, 200, { duplicate: true, id: existing.id });
  }

  // Abuse guard: a stolen token can only add drafts, but shouldn't flood the inbox or the model.
  // Fails open: a counting hiccup must never cost a real capture.
  const { count } = await supabase
    .from("money_capture_drafts")
    .select("id", { count: "exact", head: true })
    .eq("user_id", OWNER_ID)
    .gte("created_at", new Date(Date.now() - 3_600_000).toISOString());
  if ((count ?? 0) >= HOURLY_LIMIT) {
    return reply("rate_limited", `Not saved: more than ${HOURLY_LIMIT} captures in the last hour. Try again later.`, 429);
  }

  await refine();
  if (existing) {
    // Sent again after you dismissed it: bring it back.
    const { error: reviveError } = await supabase
      .from("money_capture_drafts")
      .update({ ...draft, status: "pending", transaction_id: null, resolved_at: null, created_at: new Date().toISOString() })
      .eq("id", existing.id)
      .eq("user_id", OWNER_ID);
    if (reviveError) return reply("error", "Not saved: server error, try again", 500);
    return reply("saved", summaryOf(draft, account), 201, { id: existing.id });
  }

  const { data, error } = await supabase
    .from("money_capture_drafts")
    .insert({ ...draft, dedupe_hash, user_id: OWNER_ID })
    .select("id")
    .single();
  if (error) {
    // A simultaneous retry won the insert: the draft is saved, so report it as a duplicate.
    if (error.code === "23505") {
      return reply("duplicate", "Already in your inbox", 200, { duplicate: true });
    }
    return reply("error", "Not saved: server error, try again", 500);
  }

  return reply("saved", summaryOf(draft, account), 201, { id: data.id });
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
