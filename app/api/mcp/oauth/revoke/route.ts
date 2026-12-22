import { getServerSupabase } from "@/lib/supabase-server";
import { digest } from "@/lib/agents/keys";
import { oauthConfig, oauthError, validClient } from "@/lib/agents/oauth";
export const runtime = "nodejs";
export async function POST(req: Request) {
  const config = oauthConfig();
  if (!config) return oauthError("temporarily_unavailable", 404);
  if (!req.headers.get("content-type")?.startsWith("application/x-www-form-urlencoded"))
    return oauthError("invalid_request");
  const raw = await req.text();
  if (Buffer.byteLength(raw) > 8192) return oauthError("invalid_request");
  const body = new URLSearchParams(raw);
  if (["client_id", "token", "resource"].some((k) => body.getAll(k).length > 1))
    return oauthError("invalid_request");
  const client = body.get("client_id") ?? "",
    token = body.get("token") ?? "";
  if (!validClient(client) || body.has("client_secret") || req.headers.has("authorization"))
    return oauthError("invalid_client", 401);
  if (body.has("resource") && body.get("resource") !== config.resource)
    return oauthError("invalid_target");
  if (/^money_(oauth|refresh)_[A-Za-z0-9_-]{43}$/.test(token)) {
    const { error } = await getServerSupabase().rpc("money_oauth_revoke", {
      p_client: client,
      p_resource: config.resource,
      p_token_hash: digest(token),
    });
    if (error) return oauthError("temporarily_unavailable", 503);
  }
  // RFC 7009 deliberately does not reveal whether a token existed.
  return new Response(null, {
    status: 200,
    headers: { "Cache-Control": "no-store", Pragma: "no-cache" },
  });
}
