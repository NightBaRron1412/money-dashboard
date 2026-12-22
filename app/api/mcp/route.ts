import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { getServerSupabase } from "@/lib/supabase-server";
import { OWNER_ID } from "@/lib/money/constants";
import { bearer } from "@/lib/agents/keys";
import { oauthConfig, oauthTokenHash, FULL_SCOPE } from "@/lib/agents/oauth";
import { moneyServer } from "@/lib/agents/server";

export const runtime = "nodejs";
export const maxDuration = 30;
const reject = (status: number) =>
  new Response(null, {
    status,
    headers: {
      "Cache-Control": "private, no-store",
      ...(status === 401
        ? {
            "WWW-Authenticate": oauthConfig()
              ? `Bearer realm="Money", resource_metadata="${oauthConfig()!.metadata}", scope="${FULL_SCOPE}"`
              : 'Bearer realm="Money"',
          }
        : {}),
    },
  });
export async function POST(req: Request) {
  const origin = req.headers.get("origin");
  if (origin && origin !== new URL(req.url).origin) return reject(403);
  const hash = bearer(req);
  const oauth = oauthConfig();
  const oauthHash = oauth ? oauthTokenHash(req) : null;
  const discovery = !hash && !oauthHash && Boolean(oauth) && !req.headers.has("authorization");
  if (!hash && !oauthHash && !discovery) return reject(401);
  if (!req.headers.get("content-type")?.toLowerCase().startsWith("application/json"))
    return reject(415);
  if (Number(req.headers.get("content-length")) > 65536) return reject(413);
  try {
    const raw = await req.text();
    if (Buffer.byteLength(raw) > 65536) return reject(413);
    let parsedBody;
    try {
      parsedBody = JSON.parse(raw);
    } catch {
      return reject(400);
    }
    if (!parsedBody || Array.isArray(parsedBody) || typeof parsedBody !== "object")
      return reject(400);
    // Allow only MCP negotiation, public descriptors, and tool-level OAuth challenges
    // without credentials. No financial data or database client is loaded for discovery.
    if (
      discovery &&
      !["initialize", "notifications/initialized", "ping", "tools/list", "tools/call"].includes(
        parsedBody.method
      )
    )
      return reject(401);
    let server;
    if (discovery) {
      // Every tool callback has a second guard in moneyServer. It cannot touch the DB.
      server = moneyServer(
        {} as ReturnType<typeof getServerSupabase>,
        { id: "discovery", can_write: true },
        true
      );
    } else {
      const db = getServerSupabase();
      const now = new Date().toISOString();
      const { data: key, error } =
        oauthHash && oauth
          ? await (async () => {
              const r = await db.rpc("money_oauth_authenticate", {
                p_access_hash: oauthHash,
                p_resource: oauth.resource,
              });
              const data = r.data as { id: string; can_write: boolean } | null;
              return { data, error: r.error };
            })()
          : await db
              .from("money_agent_keys")
              .update({ last_used_at: now })
              .eq("user_id", OWNER_ID)
              .eq("token_hash", hash)
              .is("revoked_at", null)
              .gt("expires_at", now)
              .select("id,can_write")
              .maybeSingle();
      if (error || !key) return reject(401);
      server = moneyServer(db, key);
    }

    const transport = new WebStandardStreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      enableJsonResponse: true,
    });
    await server.connect(transport);
    try {
      const res = await transport.handleRequest(req, { parsedBody });
      res.headers.set("Cache-Control", "private, no-store");
      return res;
    } finally {
      await server.close();
    }
  } catch {
    return reject(503);
  }
}
