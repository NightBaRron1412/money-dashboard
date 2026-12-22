import { getServerSupabase } from "@/lib/supabase-server";
import { digest } from "@/lib/agents/keys";
import {
  ACCESS_SECONDS,
  CALLBACK,
  normalizeScope,
  oauthConfig,
  oauthError,
  oauthJson,
  pkceHash,
  randomToken,
  validClient,
} from "@/lib/agents/oauth";
export const runtime = "nodejs";
export async function POST(req: Request) {
  const c = oauthConfig();
  if (!c) return oauthError("temporarily_unavailable", 404);
  if (!req.headers.get("content-type")?.startsWith("application/x-www-form-urlencoded"))
    return oauthError("invalid_request");
  const raw = await req.text();
  if (Buffer.byteLength(raw) > 8192) return oauthError("invalid_request");
  const p = new URLSearchParams(raw);
  for (const k of [
    "client_id",
    "grant_type",
    "scope",
    "resource",
    "redirect_uri",
    "code",
    "code_verifier",
    "refresh_token",
  ])
    if (p.getAll(k).length > 1) return oauthError("invalid_request");
  if (p.has("client_secret") || req.headers.has("authorization"))
    return oauthError("invalid_client", 401);
  const client = p.get("client_id") ?? "";
  if (!validClient(client)) return oauthError("invalid_client", 401);
  if (p.get("resource") !== c.resource) return oauthError("invalid_target");
  const scope = p.has("scope") ? normalizeScope(p.get("scope") ?? "") : null;
  if (p.has("scope") && !scope) return oauthError("invalid_scope");
  const grantType = p.get("grant_type");
  const token = randomToken("money_oauth_");
  const refresh = randomToken("money_refresh_");
  const common = {
    p_client: client,
    p_resource: c.resource,
    p_access_hash: digest(token),
    p_refresh_hash: digest(refresh),
  };
  let result;
  if (grantType === "authorization_code") {
    const code = p.get("code") ?? "";
    const challenge = pkceHash(p.get("code_verifier") ?? "");
    if (
      !/^money_code_[A-Za-z0-9_-]{43}$/.test(code) ||
      !challenge ||
      p.get("redirect_uri") !== CALLBACK
    )
      return oauthError("invalid_grant");
    result = await getServerSupabase().rpc("money_oauth_exchange", {
      ...common,
      p_code_hash: digest(code),
      p_redirect: CALLBACK,
      p_challenge: challenge,
    });
  } else if (grantType === "refresh_token") {
    const old = p.get("refresh_token") ?? "";
    if (!/^money_refresh_[A-Za-z0-9_-]{43}$/.test(old)) return oauthError("invalid_grant");
    result = await getServerSupabase().rpc("money_oauth_refresh", {
      ...common,
      p_old_hash: digest(old),
      p_scope: scope,
    });
  } else return oauthError("unsupported_grant_type");
  if (result.error) return oauthError("temporarily_unavailable", 503);
  if (!result.data) return oauthError("invalid_grant");
  return oauthJson({
    access_token: token,
    token_type: "Bearer",
    expires_in: ACCESS_SECONDS,
    refresh_token: refresh,
    scope: result.data,
  });
}
