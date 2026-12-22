import { z } from "zod";
import { getServerSupabase, requireAuth } from "@/lib/supabase-server";
import { OWNER_ID } from "@/lib/money/constants";
import { isTrustedDataProxyRequest } from "@/lib/money/data-proxy";
import { digest, issueKey } from "@/lib/agents/keys";
import { oauthConfig } from "@/lib/agents/oauth";

const reply = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
async function handle(req: Request) {
  if (!isTrustedDataProxyRequest(req)) return reply({ error: "Forbidden" }, 403);
  const denied = await requireAuth();
  if (denied) return denied;
  const db = getServerSupabase(),
    table = "money_agent_keys";
  if (req.method === "GET") {
    const { data, error } = await db
      .from(table)
      .select("id,label,can_write,expires_at,last_used_at")
      .eq("user_id", OWNER_ID)
      .is("revoked_at", null)
      .gt("expires_at", new Date().toISOString())
      .order("created_at", { ascending: false });
    const history = await db
      .from("money_agent_changes")
      .select("key_id,resource,operation,record_id,applied_at,money_agent_keys(label)")
      .eq("user_id", OWNER_ID)
      .not("applied_at", "is", null)
      .order("applied_at", { ascending: false })
      .limit(10);
    return error || history.error
      ? reply({ error: "Unable to load access" }, 503)
      : reply({ keys: data, history: history.data, oauth_enabled: Boolean(oauthConfig()) });
  }
  const body = await req.json().catch(() => null);
  if (req.method === "DELETE") {
    const parsed = z.strictObject({ id: z.guid() }).safeParse(body);
    if (!parsed.success) return reply({ error: "Invalid connection" }, 400);
    const { error } = await db
      .from(table)
      .update({ revoked_at: new Date().toISOString() })
      .eq("user_id", OWNER_ID)
      .eq("id", parsed.data.id)
      .select("id")
      .single();
    return error ? reply({ error: "Revoke failed" }, 503) : reply({ ok: true });
  }
  const parsed = z
    .strictObject({
      label: z.string().trim().min(1).max(60),
      can_write: z.boolean(),
      days: z.union([z.literal(1), z.literal(7), z.literal(30), z.literal(90)]),
    })
    .safeParse(body);
  if (!parsed.success) return reply({ error: "Check connection details" }, 400);
  const { label, can_write, days } = parsed.data;
  const token = issueKey();
  const { error } = await db.from(table).insert({
    label,
    can_write,
    user_id: OWNER_ID,
    token_hash: digest(token),
    expires_at: new Date(Date.now() + days * 86400000).toISOString(),
  });
  return error ? reply({ error: "Unable to create key" }, 503) : reply({ token });
}
export { handle as GET, handle as POST, handle as DELETE };
