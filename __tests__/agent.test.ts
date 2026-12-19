import { describe, it, expect, vi, beforeEach } from "vitest";
import { issueKey, digest } from "@/lib/agents/keys";
import { columns, models, resource } from "@/lib/agents/schema";
import { summarize } from "@/lib/agents/server";
import { POST } from "../app/api/mcp/route";
import type { Transaction } from "@/lib/money/database.types";
import { z } from "zod";

const { db } = vi.hoisted(() => ({ db: { from: vi.fn(), rpc: vi.fn() } }));
vi.mock("@/lib/supabase-server", () => ({ getServerSupabase: () => db }));
const token = issueKey(),
  id = crypto.randomUUID();
let key: { id: string; can_write: boolean } | null;
const chain = {
  update: vi.fn().mockReturnThis(),
  eq: vi.fn().mockReturnThis(),
  is: vi.fn().mockReturnThis(),
  gt: vi.fn().mockReturnThis(),
  select: vi.fn().mockReturnThis(),
  maybeSingle: () => ({ data: key }),
  insert: vi.fn().mockReturnThis(),
  single: () => ({ data: { id, record_id: id } }),
};
beforeEach(() => {
  vi.clearAllMocks();
  db.from.mockReturnValue(chain);
  key = { id, can_write: false };
});
function send(method: string, params: unknown = {}, auth = token, origin = "https://money.test") {
  return POST(
    new Request("https://money.test/api/mcp", {
      method: "POST",
      headers: {
        accept: "application/json, text/event-stream",
        origin,
        "content-type": "application/json",
        authorization: "Bearer " + auth,
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    })
  );
}
describe("MCP financial access", () => {
  it("rejects missing keys, revoked credentials and foreign origins", async () => {
    expect((await send("tools/list", {}, "")).status).toBe(401);
    expect((await send("tools/list", {}, token, "https://other.test")).status).toBe(403);
    expect(db.from).not.toHaveBeenCalled();
    key = null;
    expect((await send("tools/list")).status).toBe(401);
    expect(chain.eq).toHaveBeenCalledWith("token_hash", digest(token));
    expect(chain.is).toHaveBeenCalledWith("revoked_at", null);
    expect(chain.gt).toHaveBeenCalledWith("expires_at", expect.any(String));
  });
  it("negotiates MCP and hides writes from analysts", async () => {
    const init = await send("initialize", {
      protocolVersion: "2025-06-18",
      capabilities: {},
      clientInfo: { name: "test", version: "1" },
    });
    expect((await init.json()).result.serverInfo.name).toBe("money-dashboard");
    const res = await send("tools/list");
    expect((await res.json()).result.tools.map((t: { name: string }) => t.name)).toEqual([
      "describe_records",
      "list_records",
      "account_ledger",
      "cash_flow",
      "card_summary",
    ]);
    const denied = await send("tools/call", {
      name: "apply_change",
      arguments: { preview_id: id },
    });
    expect(JSON.stringify(await denied.json())).toMatch(/not found|Unknown|isError/);
    expect(db.rpc).not.toHaveBeenCalled();
  });
  it("validates every model and excludes security fields", () => {
    for (const r of resource.options) {
      expect(columns(r)).not.toMatch(/pin_hash|locked_until|failed_attempts|user_id|owner_id/);
      expect(models[r].partial().safeParse({ user_id: id }).success).toBe(false);
      expect(z.toJSONSchema(models[r], { io: "input" })).toHaveProperty("properties");
    }
  });
  it("stages only validated changes and commits using the authenticated key", async () => {
    key = { id, can_write: true };
    const preview = (fields: unknown) =>
      send("tools/call", {
        name: "preview_change",
        arguments: { resource: "credit_card_charges", operation: "create", fields },
      });
    const fields = { amount: 45, card_id: id, date: "2026-01-03" };
    for (const patch of [
      { user_id: id },
      { amount: -1 },
      { date: "2026-02-30" },
      { linked_transaction_id: id },
    ]) {
      expect((await (await preview({ ...fields, ...patch })).json()).result.isError).toBe(true);
    }
    expect(chain.insert).not.toHaveBeenCalled();
    const good = await (await preview(fields)).json();
    expect(good.result.isError).toBeFalsy();
    expect(chain.insert).toHaveBeenCalledWith(expect.objectContaining({ fields, key_id: id }));
    expect(db.rpc).not.toHaveBeenCalled();
    db.rpc.mockResolvedValue({ data: id });
    const applied = await send("tools/call", {
      name: "apply_change",
      arguments: { preview_id: id },
    });
    expect((await applied.json()).result.content[0].text).toContain("applied");
    expect(db.rpc).toHaveBeenCalledWith("money_apply_change", { p_key: id, p_change: id });
  });
  it("keeps currencies separate and counts shares, refunds and exclusions once", () => {
    const t = { type: "expense", date: "2026-01-01", amount: 100, currency: "CAD" } as Transaction;
    expect(
      summarize(
        [
          { ...t, personal_share_percent: 50, refunded_amount: 10 },
          { ...t, currency: "USD" },
          { ...t, type: "transfer" },
          { ...t, exclude_from_monthly: true },
          { ...t, type: "income", refund_of_transaction_id: id },
        ],
        "month"
      ).map((r) => r.net)
    ).toEqual([-45, -100]);
  });
});
