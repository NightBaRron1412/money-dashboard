import {
  CALLBACK,
  FULL_SCOPE,
  normalizeScope,
  oauthConfig,
  oauthError,
  oauthJson,
  registerClient,
} from "@/lib/agents/oauth";
export const runtime = "nodejs";
export async function POST(req: Request) {
  if (!oauthConfig()) return oauthError("temporarily_unavailable", 404);
  if (!req.headers.get("content-type")?.startsWith("application/json"))
    return oauthError("invalid_client_metadata");
  const raw = await req.text();
  if (Buffer.byteLength(raw) > 8192) return oauthError("invalid_client_metadata");
  let body;
  try {
    body = JSON.parse(raw);
  } catch {
    return oauthError("invalid_client_metadata");
  }
  if (
    !body ||
    !Array.isArray(body.redirect_uris) ||
    body.redirect_uris.length !== 1 ||
    body.redirect_uris[0] !== CALLBACK
  )
    return oauthError("invalid_redirect_uri");
  if (body.token_endpoint_auth_method && body.token_endpoint_auth_method !== "none")
    return oauthError("invalid_client_metadata");
  if (body.scope && !normalizeScope(body.scope)) return oauthError("invalid_client_metadata");
  return oauthJson(
    {
      client_id: registerClient(),
      client_name: "ChatGPT",
      redirect_uris: [CALLBACK],
      token_endpoint_auth_method: "none",
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
      scope: FULL_SCOPE,
    },
    201
  );
}
