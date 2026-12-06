import { beforeEach, describe, expect, it, vi } from "vitest";

// In-memory stand-in for the drafts table, enforcing the unique dedupe rule.
const rows: { id: string; dedupe_hash: string; status: string; currency?: string | null; uncertain?: string[] }[] = [];
// Your accounts and cards as the database holds them (archived ones are ignored by matching).
let owned: Record<string, object[]> = { money_accounts: [], money_credit_cards: [] };
let ownedFails = false;
let raceOnce = false;
let recentCount: number | null = null; // drafts created in the last hour, as the database would count them

vi.mock("@/lib/supabase-server", () => ({
  requireAuth: async () => new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401 }),
  getServerSupabase: () => ({
    from: (table: string) => {
      if (table === "money_accounts" || table === "money_credit_cards") {
        return { select: () => ({ eq: async () => (ownedFails ? { data: null, error: { message: "down" } } : { data: owned[table], error: null }) }) };
      }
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
        insert: (row: { dedupe_hash: string; currency?: string | null; uncertain?: string[] }) => ({
          select: () => ({
            single: async () => {
              if (rows.some((r) => r.dedupe_hash === row.dedupe_hash)) return { data: null, error: { code: "23505" } };
              const saved = { id: `d${rows.length + 1}`, dedupe_hash: row.dedupe_hash, status: "pending", currency: row.currency, uncertain: row.uncertain };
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
  beforeEach(() => {
    rows.length = 0; raceOnce = false; recentCount = null; ownedFails = false;
    owned = { money_accounts: [], money_credit_cards: [] };
    process.env.MONEY_CAPTURE_TOKEN = TOKEN;
  });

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

  // Shaped like the real setup on 2026-12-06: the Wallet card name is an alias you saved.
  const realSetup = () => {
    owned = {
      money_accounts: [
        { id: "td-main", name: "TD Main", type: "checking", currency: "CAD", archived: false, aliases: [] },
        { id: "td-usd", name: "TD USD", type: "checking", currency: "USD", archived: false, aliases: [] },
        { id: "qnb-egp", name: "QNB EGP", type: "checking", currency: "EGP", archived: false, aliases: [] },
        { id: "qnb-usd", name: "QNB USD", type: "checking", currency: "USD", archived: false, aliases: [] },
        { id: "ws-spend", name: "WealthSimple Spending", type: "checking", currency: "CAD", archived: false, aliases: [] },
        { id: "old", name: "Wealthsimple Old", type: "checking", currency: "USD", archived: true, aliases: ["Wealthsimple VIP"] },
      ],
      money_credit_cards: [
        { id: "td-visa", name: "TD VISA", currency: "CAD", archived: false, aliases: [] },
        { id: "ws-visa", name: "WealthSimple VISA IP", currency: "CAD", archived: false, aliases: ["Wealthsimple VIP"] },
      ],
    };
  };
  const walletTap = (merchant: string, amount: string, event_id: string) =>
    ({ source: "wallet", amount, merchant, card: "Wealthsimple VIP", captured_at: "2026-12-05T15:43:57-05:00", event_id });

  it("Apple Pay: the Wallet card's alias gives the currency, stored and in the notification", async () => {
    realSetup();
    const res = await post(walletTap("Foot Locker Canada", "$135.59", "ap-1"), `Bearer ${TOKEN}`);
    expect(res.status).toBe(201);
    expect((await res.json()).summary).toBe("CAD 135.59 · Foot Locker Canada · WealthSimple VISA IP");
    expect(rows[0]).toMatchObject({ currency: "CAD", uncertain: [] });
  });

  it("dry runs go through the same matching and still write nothing", async () => {
    realSetup();
    const dry = await (await post({ ...walletTap("SQ * Kanafani Sweets & Cof", "$19.19", "ap-2"), dry_run: true }, `Bearer ${TOKEN}`)).json();
    expect(dry).toMatchObject({ status: "test", account: "WealthSimple VISA IP", draft: { currency: "CAD", uncertain: [] } });
    expect(dry.summary).toBe("Test only, nothing saved · CAD 19.19 · SQ * Kanafani Sweets & Cof · WealthSimple VISA IP");
    expect(rows).toHaveLength(0);
  });

  it("without a matching alias the card stays ambiguous: no currency is assumed", async () => {
    realSetup();
    owned.money_credit_cards = (owned.money_credit_cards as { aliases: string[] }[]).map((c) => ({ ...c, aliases: [] }));
    const res = await (await post(walletTap("TST-Monasaba - Scarbor", "$36.30", "ap-3"), `Bearer ${TOKEN}`)).json();
    expect(res.summary).toBe("? 36.30 · TST-Monasaba - Scarbor · check currency");
    expect(rows[0]).toMatchObject({ currency: null, uncertain: ["currency"] });
  });

  it("a stated currency is never changed: a USD tap on a CAD card isn't matched to it", async () => {
    realSetup();
    const res = await (await post({ ...walletTap("Amazon.com", "US$20.00", "ap-4") }, `Bearer ${TOKEN}`)).json();
    expect(res.summary).toBe("USD 20.00 · Amazon.com");
    expect(rows[0]).toMatchObject({ currency: "USD" });
  });

  it("typed text and screenshots name the card the same way", async () => {
    realSetup();
    const typed = await (await post({ source: "manual", text: "Spent $5.50 at Starbucks using TD Visa", dry_run: true }, `Bearer ${TOKEN}`)).json();
    expect(typed.summary).toBe("Test only, nothing saved · CAD 5.50 · Starbucks · TD VISA");
    const shot = await (await post({ source: "screenshot", text: "Payment $42.10 to Uber using TD Visa", dry_run: true }, `Bearer ${TOKEN}`)).json();
    expect(shot.draft.currency).toBe("CAD");
    expect(shot.account).toBe("TD VISA");
  });

  it("an ambiguous typed account keeps its currency open", async () => {
    realSetup();
    const res = await (await post({ source: "manual", text: "Spent $40 using TD debit", dry_run: true }, `Bearer ${TOKEN}`)).json();
    expect(res).toMatchObject({ account: null, draft: { currency: null } });
    expect(res.summary).toMatch(/check currency/);
  });

  it("QNB SMS keep their stated currency; the account is named once its card digits are an alias", async () => {
    realSetup();
    const sms = {
      source: "sms", sender: "QNB EGYPT", expected_sender: "QNB", captured_at: "2026-12-03T18:05:00-05:00", dry_run: true,
      text: "IPN transfer sent with amount of EGP 150.00 from 1234 on 04/12 at 01:05 AM. Ref# a1b2c3d4. For more details call 19700",
    };
    expect(await (await post(sms, `Bearer ${TOKEN}`)).json()).toMatchObject({ account: null, draft: { currency: "EGP", direction: "out" } });
    (owned.money_accounts[2] as { aliases: string[] }).aliases = ["•1234"];
    const res = await (await post({
      source: "sms", sender: "QNB EGYPT", expected_sender: "QNB", captured_at: "2026-12-03T18:05:00-05:00", dry_run: true,
      text: "IPN transfer sent with amount of EGP 150.00 from 1234 on 04/12 at 01:05 AM. Ref# a1b2c3d4. For more details call 19700",
    }, `Bearer ${TOKEN}`)).json();
    expect(res).toMatchObject({ account: "QNB EGP", draft: { currency: "EGP", direction: "out" } });
    expect(res.summary).toMatch(/· QNB EGP · check kind$/);
  });

  it("a failed account read never blocks a capture", async () => {
    realSetup();
    ownedFails = true;
    const res = await post(walletTap("Pizza Pizza # 143", "$32.97", "ap-5"), `Bearer ${TOKEN}`);
    expect(res.status).toBe(201);
    expect((await res.json()).summary).toBe("? 32.97 · Pizza Pizza # 143 · check currency");
  });

  it("a duplicate is still a duplicate, with the matched summary", async () => {
    realSetup();
    await post(walletTap("Foot Locker Canada", "$135.59", "ap-6"), `Bearer ${TOKEN}`);
    const again = await (await post(walletTap("Foot Locker Canada", "$135.59", "ap-6"), `Bearer ${TOKEN}`)).json();
    expect(again).toMatchObject({ status: "duplicate", summary: "Already in your inbox · CAD 135.59 · Foot Locker Canada · WealthSimple VISA IP" });
    expect(rows).toHaveLength(1);
  });
});

