import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { digest } from "./keys";

// A separate opt-in prevents preview hosts or deployments without the migration advertising OAuth.
export const READ_SCOPE = "money:read";
export const WRITE_SCOPE = "money:write";
export const FULL_SCOPE = `${READ_SCOPE} ${WRITE_SCOPE}`;
export function normalizeScope(value: unknown) {
  if (typeof value !== "string") return null;
  const scopes = value.split(/ +/);
  if (scopes.some((s) => s !== READ_SCOPE && s !== WRITE_SCOPE) || !scopes.includes(READ_SCOPE))
    return null;
  return scopes.includes(WRITE_SCOPE) ? FULL_SCOPE : READ_SCOPE;
}
export const CALLBACK = "https://chatgpt.com/connector_platform_oauth_redirect";
export const ACCESS_SECONDS = 3600;
export function oauthConfig() {
  const value = process.env.MONEY_MCP_OAUTH_ORIGIN;
  if (!value) return null;
  let origin: URL;
  try {
    origin = new URL(value);
  } catch {
    return null;
  }
  if (origin.protocol !== "https:" || origin.origin !== value || !process.env.SESSION_SECRET)
    return null;
  return {
    issuer: value,
    resource: `${value}/api/mcp`,
    metadata: `${value}/.well-known/oauth-protected-resource/api/mcp`,
  };
}
export function oauthMetadata() {
  const c = oauthConfig();
  if (!c) return null;
  return {
    issuer: c.issuer,
    authorization_endpoint: `${c.issuer}/api/mcp/oauth/authorize`,
    token_endpoint: `${c.issuer}/api/mcp/oauth/token`,
    registration_endpoint: `${c.issuer}/api/mcp/oauth/register`,
    revocation_endpoint: `${c.issuer}/api/mcp/oauth/revoke`,
    revocation_endpoint_auth_methods_supported: ["none"],
    response_types_supported: ["code"],
    grant_types_supported: ["authorization_code", "refresh_token"],
    token_endpoint_auth_methods_supported: ["none"],
    code_challenge_methods_supported: ["S256"],
    scopes_supported: [READ_SCOPE, WRITE_SCOPE],
    authorization_response_iss_parameter_supported: true,
  };
}
export function resourceMetadata() {
  const c = oauthConfig();
  return (
    c && {
      resource: c.resource,
      authorization_servers: [c.issuer],
      scopes_supported: [READ_SCOPE, WRITE_SCOPE],
      bearer_methods_supported: ["header"],
    }
  );
}
export function oauthJson(body: unknown, status = 200) {
  return Response.json(body, {
    status,
    headers: { "Cache-Control": "no-store", Pragma: "no-cache" },
  });
}
export function oauthError(error: string, status = 400) {
  return oauthJson({ error }, status);
}
export function randomToken(prefix: string) {
  return prefix + randomBytes(32).toString("base64url");
}
function sign(payload: string) {
  const secret = process.env.SESSION_SECRET;
  if (!secret) throw new Error("SESSION_SECRET required");
  return createHmac("sha256", secret)
    .update("money-oauth-client-v1:" + payload)
    .digest("base64url");
}
// Stateless, authenticated registrations avoid an unauthenticated DB-write/registration DoS.
// Only the documented stable ChatGPT callback is allowed; no arbitrary redirect or outbound URL fetch.
export function registerClient() {
  const nonce = randomBytes(18).toString("base64url");
  return `money_chatgpt_${nonce}.${sign(nonce)}`;
}
export function validClient(clientId: string) {
  const m = /^money_chatgpt_([A-Za-z0-9_-]{24})\.([A-Za-z0-9_-]{43})$/.exec(clientId);
  return Boolean(m && timingSafeEqual(Buffer.from(m[2]), Buffer.from(sign(m[1]))));
}
export function parseAuthorization(params: URLSearchParams) {
  const c = oauthConfig();
  if (!c) return null;
  const keys = [
    "client_id",
    "redirect_uri",
    "response_type",
    "code_challenge",
    "code_challenge_method",
    "resource",
    "state",
    "scope",
  ];
  if (keys.some((key) => params.getAll(key).length > 1)) return null;
  const clientId = params.get("client_id") ?? "";
  const redirectUri = params.get("redirect_uri") ?? "";
  const challenge = params.get("code_challenge") ?? "";
  const state = params.get("state") ?? "";
  const scope = normalizeScope(params.get("scope") ?? FULL_SCOPE);
  if (
    !validClient(clientId) ||
    redirectUri !== CALLBACK ||
    params.get("response_type") !== "code" ||
    params.get("code_challenge_method") !== "S256" ||
    !/^[A-Za-z0-9_-]{43}$/.test(challenge) ||
    params.get("resource") !== c.resource ||
    !scope ||
    !state ||
    state.length > 1024
  )
    return null;
  return { clientId, redirectUri, challenge, state, resource: c.resource, scope };
}
export function pkceHash(verifier: string) {
  return /^[A-Za-z0-9._~-]{43,128}$/.test(verifier)
    ? Buffer.from(digest(verifier), "hex").toString("base64url")
    : null;
}
export function callbackUrl(
  auth: NonNullable<ReturnType<typeof parseAuthorization>>,
  result: { code: string } | { error: string }
) {
  const url = new URL(auth.redirectUri);
  for (const [key, value] of Object.entries(result)) url.searchParams.set(key, value);
  url.searchParams.set("state", auth.state);
  url.searchParams.set("iss", oauthConfig()!.issuer);
  return url;
}
export function oauthTokenHash(req: Request) {
  const token = req.headers
    .get("authorization")
    ?.match(/^Bearer (money_oauth_[A-Za-z0-9_-]{43})$/i)?.[1];
  return token ? digest(token) : null;
}
export const privateHeaders = {
  "Cache-Control": "no-store",
  "Referrer-Policy": "no-referrer",
  "X-Content-Type-Options": "nosniff",
  "Content-Security-Policy":
    // Chromium enforces form-action on the 303 redirect after consent as well.
    // The registration and authorization validators still allow only CALLBACK.
    `default-src 'none'; style-src 'unsafe-inline'; form-action 'self' ${CALLBACK}; frame-ancestors 'none'; base-uri 'none'`,
};
