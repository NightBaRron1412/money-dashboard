import { beforeEach, describe, expect, it, vi } from "vitest";

// In-memory stand-in for the drafts table, enforcing the unique dedupe rule.
const rows: { id: string; dedupe_hash: string; status: string }[] = [];
let raceOnce = false;
let recentCount: number | null = null; // drafts created in the last hour, as the database would count them

vi.mock("@/lib/supabase-server", () => ({
  requireAuth: async () => new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401 }),
  getServerSupabase: () => ({
    from: () => {
      let hash = "";
      const q = {
        select: (_cols?: string, opts?: { head?: boolean }) => (opts?.head
          ? { eq: () => ({ gte: async () => ({ count: recentCount ?? rows.length }) }) }
          : q),
        eq: (col: string, v: string) => { if (col === "dedupe_hash") hash = v; return q; },
        maybeSingle: async () => ({ data: raceOnce ? null : rows.find((r) => r.dedupe_hash === hash) ?? null }),
        update: (vals: { status: string }) => ({
          eq: (_c: string, id: string) => ({
            eq: async () => { const r = rows.find((x) => x.id === id); if (r) r.status = vals.status; return { error: null }; },
          }),
        }),
        insert: (row: { dedupe_hash: string }) => ({
          select: () => ({
            single: async () => {
              if (rows.some((r) => r.dedupe_hash === row.dedupe_hash)) return { data: null, error: { code: "23505" } };
              const saved = { id: `d${rows.length + 1}`, dedupe_hash: row.dedupe_hash, status: "pending" };
              rows.push(saved);
              return { data: saved, error: null };
            },
          }),
        }),
      };
      return q;
    },
  }),
}));

const TOKEN = "t".repeat(32);
const post = async (body: unknown, auth?: string) => {
  const { POST } = await import("../app/api/capture/route");
  return POST(new Request("https://x.test/api/capture", {
    method: "POST",
    headers: { "content-type": "application/json", ...(auth ? { authorization: auth } : {}) },
    body: JSON.stringify(body),
  }));
};
const alert = { source: "sms", text: "Your card ending 1234 was charged EGP 10.00 at SAMPLE SHOP" };

describe("POST /api/capture", () => {
  beforeEach(() => { rows.length = 0; raceOnce = false; recentCount = null; process.env.MONEY_CAPTURE_TOKEN = TOKEN; });

  it("rejects a missing or wrong token with a readable summary", async () => {
    for (const auth of [undefined, "Bearer wrong", `Bearer ${TOKEN}x`, TOKEN]) {
      const res = await post(alert, auth);
      expect(res.status).toBe(401);
      expect((await res.json()).summary).toMatch(/Not saved/);
    }
  });

  it("refuses a configured token shorter than 24 characters", async () => {
    process.env.MONEY_CAPTURE_TOKEN = "short";
    expect((await post(alert, "Bearer short")).status).toBe(401);
  });

  it("saves once and reports the same alert as a duplicate, including a simultaneous retry", async () => {
    const first = await post(alert, `Bearer ${TOKEN}`);
    expect(first.status).toBe(201);
    expect((await first.json()).summary).toBe("EGP 10.00 · SAMPLE SHOP");

    // Re-sent while still pending: re-read in place, still one draft, and the caller is told.
    const resent = await post(alert, `Bearer ${TOKEN}`);
    expect(resent.status).toBe(200);
    expect(await resent.json()).toMatchObject({ ok: true, status: "duplicate", duplicate: true });
    expect(rows).toHaveLength(1);

    raceOnce = true; // both requests passed the existence check; the insert hits the unique rule
    const raced = await post(alert, `Bearer ${TOKEN}`);
    expect(raced.status).toBe(200);
    expect(await raced.json()).toMatchObject({ ok: true, duplicate: true });
    expect(rows).toHaveLength(1);
  });

  it("brings back an alert you dismissed when it is sent again", async () => {
    await post(alert, `Bearer ${TOKEN}`);
    rows[0].status = "dismissed";
    const again = await post(alert, `Bearer ${TOKEN}`);
    expect(again.status).toBe(201);
    expect(rows).toHaveLength(1);
    expect(rows[0].status).toBe("pending");
  });

  it("rejects an empty capture", async () => {
    const res = await post({ text: "  " }, `Bearer ${TOKEN}`);
    expect(res.status).toBe(400);
  });

  it("labels every outcome with a machine-readable status", async () => {
    expect(await (await post(alert, "Bearer wrong")).json()).toMatchObject({ ok: false, status: "unauthorized" });
    expect(await (await post({ text: " " }, `Bearer ${TOKEN}`)).json()).toMatchObject({ ok: false, status: "rejected" });
    expect(await (await post(alert, `Bearer ${TOKEN}`)).json()).toMatchObject({ ok: true, status: "saved", id: "d1" });
  });

  const tap = { source: "wallet", amount: "$4.50", merchant: "Tim Hortons", card: "Wealthsimple VIP", date: "2026-11-29" };

  it("keeps two identical Wallet taps as two drafts, and a retry of one tap as one", async () => {
    const first = await post({ ...tap, event_id: "2026-11-29T08:01:02.120-0500" }, `Bearer ${TOKEN}`);
    const second = await post({ ...tap, event_id: "2026-11-29T08:03:40.007-0500" }, `Bearer ${TOKEN}`);
    expect([first.status, second.status]).toEqual([201, 201]);
    expect(rows).toHaveLength(2);

    const retry = await post({ ...tap, event_id: "2026-11-29T08:01:02.120-0500" }, `Bearer ${TOKEN}`);
    expect(await retry.json()).toMatchObject({ status: "duplicate" });
    expect(rows).toHaveLength(2);
  });

  it("keeps a Wallet tap that only names the card, but rejects an empty manual run", async () => {
    const cardOnly = await post({ source: "wallet", amount: "", merchant: "", card: "Wealthsimple VIP", event_id: "e1" }, `Bearer ${TOKEN}`);
    expect(cardOnly.status).toBe(201);
    expect((await cardOnly.json()).summary).toMatch(/Amount needed/);

    const manualRun = await post({ source: "wallet", amount: "", merchant: "", card: "", event_id: "e2" }, `Bearer ${TOKEN}`);
    expect(manualRun.status).toBe(400);
    expect(rows).toHaveLength(1);
  });

  it("self-test and dry run check the whole path but never write", async () => {
    const self = await post({ text: "DEBUG SELF TEST" }, `Bearer ${TOKEN}`);
    expect(await self.json()).toMatchObject({ ok: true, status: "test", summary: expect.stringMatching(/^SELF_TEST_OK/) });

    const dry = await post({ ...alert, dry_run: true }, `Bearer ${TOKEN}`);
    expect(await dry.json()).toMatchObject({ status: "test", draft: { amount: 10, currency: "EGP", merchant: "SAMPLE SHOP" } });
    expect(rows).toHaveLength(0);

    // Without a valid token, the self-test is refused like anything else.
    expect((await post({ text: "DEBUG SELF TEST" }, "Bearer wrong")).status).toBe(401);
  });

  it("accepts the previous token during a rotation, and only while it is set", async () => {
    const OLD = "o".repeat(32);
    process.env.MONEY_CAPTURE_TOKEN_PREVIOUS = OLD;
    expect((await post(alert, `Bearer ${OLD}`)).status).toBe(201);
    delete process.env.MONEY_CAPTURE_TOKEN_PREVIOUS;
    expect((await post(alert, `Bearer ${OLD}`)).status).toBe(401);
  });

  it("never drafts a declined or failed payment", async () => {
    const res = await post({ source: "sms", text: "Your card ending 1234 transaction of EGP 50.00 at SHOP was declined" }, `Bearer ${TOKEN}`);
    expect(res.status).toBe(422);
    expect(await res.json()).toMatchObject({ ok: false, status: "rejected" });
    expect(rows).toHaveLength(0);
  });

  it("rate-limits new drafts per hour, but still answers duplicates and fails open", async () => {
    await post(alert, `Bearer ${TOKEN}`);
    recentCount = 60;
    const limited = await post({ ...alert, text: alert.text + " again" }, `Bearer ${TOKEN}`);
    expect(limited.status).toBe(429);
    expect(await limited.json()).toMatchObject({ ok: false, status: "rate_limited" });
    expect(await (await post(alert, `Bearer ${TOKEN}`)).json()).toMatchObject({ status: "duplicate" });
    expect(rows).toHaveLength(1);
  });

  it("reads a replayed outbox file as JSON even without a JSON content type", async () => {
    const { POST } = await import("../app/api/capture/route");
    const res = await POST(new Request("https://x.test/api/capture", {
      method: "POST",
      headers: { authorization: `Bearer ${TOKEN}`, "content-type": "application/octet-stream" },
      body: JSON.stringify({ ...tap, event_id: "replayed-1" }),
    }));
    expect(res.status).toBe(201);
    expect((await res.json()).summary).toMatch(/4\.50 · Tim Hortons/);
  });

  it("labels an SMS whose sender the phone couldn't confirm as unverified", async () => {
    const dry = await post({ ...alert, expected_sender: "QNB", dry_run: true }, `Bearer ${TOKEN}`);
    expect((await dry.json()).draft.source_label).toBe("QNB (unverified)");
    const actual = await post({ ...alert, sender: "QNB", expected_sender: "QNB", dry_run: true }, `Bearer ${TOKEN}`);
    expect((await actual.json()).draft.source_label).toBe("QNB");
  });

  const ipn = (ref: string, account = "1234", extra = {}) => ({
    source: "sms", expected_sender: "QNB", captured_at: "2026-12-03T10:00:00-05:00",
    text: `IPN transfer sent with amount of EGP 500.00 from ${account} on 20/11 at 02:36 PM. Ref# ${ref}. For more details call 19700`, ...extra,
  });

  it("keeps two transfers of the same amount apart by their bank reference", async () => {
    expect((await post(ipn("aaaa1111"), `Bearer ${TOKEN}`)).status).toBe(201);
    expect((await post(ipn("bbbb2222"), `Bearer ${TOKEN}`)).status).toBe(201);
    expect(rows).toHaveLength(2);
  });

  it("treats the same reference as one transfer: redelivered, or shared again by hand", async () => {
    await post(ipn("aaaa1111"), `Bearer ${TOKEN}`);
    expect(await (await post(ipn("aaaa1111"), `Bearer ${TOKEN}`)).json()).toMatchObject({ status: "duplicate" });
    expect(await (await post(ipn("aaaa1111", "1234", { source: "manual" }), `Bearer ${TOKEN}`)).json()).toMatchObject({ status: "duplicate" });
    expect(rows).toHaveLength(1);
  });

  it("scopes references to the account", async () => {
    await post(ipn("aaaa1111", "1234"), `Bearer ${TOKEN}`);
    expect((await post(ipn("aaaa1111", "9999"), `Bearer ${TOKEN}`)).status).toBe(201);
    expect(rows).toHaveLength(2);
  });

  it("refuses an unrelated message that matched the IPN trigger, and writes nothing", async () => {
    const res = await post({ source: "sms", expected_sender: "QNB", text: "Try IPN transfer now! Send up to EGP 100,000 instantly" }, `Bearer ${TOKEN}`);
    expect(res.status).toBe(422);
    expect(await res.json()).toMatchObject({ ok: false, status: "rejected" });
    expect(rows).toHaveLength(0);
  });
});

