import { beforeEach, describe, expect, it, vi } from "vitest";

// In-memory stand-in for the drafts table, enforcing the unique dedupe rule.
const rows: { id: string; dedupe_hash: string; status: string }[] = [];
let raceOnce = false;

vi.mock("@/lib/supabase-server", () => ({
  requireAuth: async () => new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401 }),
  getServerSupabase: () => ({
    from: () => {
      let hash = "";
      const q = {
        select: () => q,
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
  beforeEach(() => { rows.length = 0; raceOnce = false; process.env.MONEY_CAPTURE_TOKEN = TOKEN; });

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

    // Re-sent while still pending: re-read in place, still one draft.
    expect((await post(alert, `Bearer ${TOKEN}`)).status).toBe(201);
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
});
