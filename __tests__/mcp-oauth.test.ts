import { beforeEach, describe, expect, it, vi } from "vitest";
import { createHash } from "node:crypto";
import { CALLBACK, FULL_SCOPE, READ_SCOPE, pkceHash, validClient } from "@/lib/agents/oauth";
import { POST as register } from "../app/api/mcp/oauth/register/route";
import { GET as consent, POST as authorize } from "../app/api/mcp/oauth/authorize/route";
import { POST as revoke } from "../app/api/mcp/oauth/revoke/route";
import { POST as token } from "../app/api/mcp/oauth/token/route";
import { POST as mcp } from "../app/api/mcp/route";
import { GET as metadata } from "../app/.well-known/oauth-authorization-server/route";
import { GET as resourceMetadata } from "../app/.well-known/oauth-protected-resource/api/mcp/route";

const { db, requireAuth } = vi.hoisted(() => ({ db: { rpc: vi.fn() }, requireAuth: vi.fn() }));
vi.mock("@/lib/supabase-server", () => ({ getServerSupabase: () => db, requireAuth }));
const origin = "https://money.test",
  resource = origin + "/api/mcp";
const verifier = "a".repeat(64),
  challenge = createHash("sha256").update(verifier).digest("base64url");
function form(path: string, values: Record<string, string>, from = origin) {
  return new Request(origin + path, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded", origin: from },
    body: new URLSearchParams(values),
  });
}
async function client(redirect = CALLBACK) {
  const res = await register(
    new Request(origin + "/api/mcp/oauth/register", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ redirect_uris: [redirect], token_endpoint_auth_method: "none" }),
    })
  );
  return { status: res.status, body: await res.json() };
}
function params(client_id: string, scope = FULL_SCOPE) {
  return {
    client_id,
    scope,
    redirect_uri: CALLBACK,
    response_type: "code",
    code_challenge: challenge,
    code_challenge_method: "S256",
    state: "test-state",
    resource,
  };
}
function mcpRequest(auth?: string) {
  return new Request(resource, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
      ...(auth ? { authorization: "Bearer " + auth } : {}),
    },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} }),
  });
}
beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("MONEY_MCP_OAUTH_ORIGIN", origin);
  vi.stubEnv("SESSION_SECRET", "test-secret");
  requireAuth.mockResolvedValue(null);
});
describe("MCP OAuth", () => {
  it("is opt-in and advertises the exact resource, issuer, PKCE and grant support", async () => {
    expect(await (await metadata()).json()).toMatchObject({
      issuer: origin,
      code_challenge_methods_supported: ["S256"],
      authorization_response_iss_parameter_supported: true,
    });
    expect(await (await resourceMetadata()).json()).toMatchObject({
      resource,
      authorization_servers: [origin],
    });
    const challenged = await mcp(mcpRequest("invalid"));
    expect(challenged.status).toBe(401);
    expect(challenged.headers.get("WWW-Authenticate")).toContain(
      origin + "/.well-known/oauth-protected-resource/api/mcp"
    );
    vi.stubEnv("MONEY_MCP_OAUTH_ORIGIN", "");
    expect(metadata().status).toBe(404);
  });
  it("exposes descriptors only and challenges all anonymous tool calls without database access", async () => {
    const list = await mcp(mcpRequest());
    expect(list.status).toBe(200);
    const tools = (await list.json()).result.tools;
    expect(tools).toHaveLength(7);
    expect(
      tools.find((t: { name: string }) => t.name === "cash_flow")._meta.securitySchemes[0]
    ).toEqual({ type: "oauth2", scopes: ["money:read"] });
    expect(
      tools.find((t: { name: string }) => t.name === "apply_change")._meta.securitySchemes[0]
    ).toEqual({ type: "oauth2", scopes: ["money:read", "money:write"] });
    for (const args of [
      { name: "describe_records", arguments: {} },
      { name: "apply_change", arguments: { preview_id: "11111111-1111-1111-1111-111111111111" } },
    ]) {
      const res = await mcp(
        new Request(resource, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            accept: "application/json, text/event-stream",
          },
          body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: args }),
        })
      );
      const payload = await res.json();
      expect(payload.result.isError).toBe(true);
      expect(payload.result._meta["mcp/www_authenticate"][0]).toContain(
        origin + "/.well-known/oauth-protected-resource/api/mcp"
      );
    }
    expect(db.rpc).not.toHaveBeenCalled();
  });
  it("restricts DCR to ChatGPT callback and authenticates client IDs", async () => {
    expect((await client("https://evil.test/callback")).status).toBe(400);
    const c = await client();
    expect(c.status).toBe(201);
    expect(validClient(c.body.client_id)).toBe(true);
    expect(validClient(c.body.client_id + "x")).toBe(false);
  });
  it("requires owner login, exact origin and explicit consent; only offers write when requested", async () => {
    const p = params((await client()).body.client_id, READ_SCOPE);
    const url = origin + "/api/mcp/oauth/authorize?" + new URLSearchParams(p);
    requireAuth.mockResolvedValueOnce(new Response(null, { status: 401 }));
    expect(await (await consent(new Request(url))).text()).toContain("Sign in first");
    const consentPage = await consent(new Request(url));
    expect(consentPage.headers.get("referrer-policy")).toBe("same-origin");
    expect(consentPage.headers.get("content-security-policy")).toContain(
      `form-action 'self' ${CALLBACK};`
    );
    expect(await consentPage.text()).not.toContain("Allow read and write");
    expect(
      (await authorize(form("/api/mcp/oauth/authorize", { ...p, decision: "read" }, "null"))).status
    ).toBe(400);
    expect(
      (await authorize(form("/api/mcp/oauth/authorize", { ...p, decision: "write" }))).status
    ).toBe(400);
    expect(
      (
        await authorize(
          form("/api/mcp/oauth/authorize", { ...p, decision: "read" }, "https://evil.test")
        )
      ).status
    ).toBe(400);
    requireAuth.mockResolvedValueOnce(new Response(null, { status: 401 }));
    expect(
      (await authorize(form("/api/mcp/oauth/authorize", { ...p, decision: "read" }))).status
    ).toBe(401);
    expect(db.rpc).not.toHaveBeenCalled();
  });
  it("binds consent and token exchange to client/resource/redirect/PKCE, returns granted scope", async () => {
    const p = params((await client()).body.client_id);
    db.rpc.mockResolvedValueOnce({ data: "id", error: null });
    const res = await authorize(form("/api/mcp/oauth/authorize", { ...p, decision: "write" }));
    expect(res.status).toBe(303);
    expect(res.headers.get("referrer-policy")).toBe("no-referrer");
    const callback = new URL(res.headers.get("location")!);
    expect(callback.origin + callback.pathname).toBe(CALLBACK);
    expect(callback.searchParams.get("iss")).toBe(origin);
    expect(callback.searchParams.get("state")).toBe(p.state);
    expect(db.rpc).toHaveBeenCalledWith(
      "money_oauth_issue",
      expect.objectContaining({ p_can_write: true, p_challenge: challenge, p_resource: resource })
    );
    const body = {
      grant_type: "authorization_code",
      client_id: p.client_id,
      redirect_uri: CALLBACK,
      resource,
      code: callback.searchParams.get("code")!,
      code_verifier: verifier,
    };
    expect(
      (await token(form("/api/mcp/oauth/token", { ...body, resource: "https://evil.test" }))).status
    ).toBe(400);
    expect(
      (await token(form("/api/mcp/oauth/token", { ...body, code_verifier: "short" }))).status
    ).toBe(400);
    db.rpc.mockResolvedValueOnce({ data: FULL_SCOPE, error: null });
    const exchanged = await token(form("/api/mcp/oauth/token", body));
    expect(exchanged.status).toBe(200);
    const tokens = await exchanged.json();
    expect(tokens).toMatchObject({ scope: FULL_SCOPE, expires_in: 3600, token_type: "Bearer" });
    expect(db.rpc).toHaveBeenCalledWith(
      "money_oauth_exchange",
      expect.objectContaining({
        p_challenge: challenge,
        p_client: p.client_id,
        p_resource: resource,
      })
    );
    expect(pkceHash(verifier)).toBe(challenge);
    db.rpc.mockResolvedValueOnce({ data: FULL_SCOPE, error: null });
    expect(
      (
        await token(
          form("/api/mcp/oauth/token", {
            grant_type: "refresh_token",
            client_id: p.client_id,
            resource,
            refresh_token: tokens.refresh_token,
          })
        )
      ).status
    ).toBe(200);
    db.rpc.mockResolvedValueOnce({ data: null, error: null });
    expect((await token(form("/api/mcp/oauth/token", body))).status).toBe(400);
  });
  it("revokes tokens without disclosing whether they existed", async () => {
    const client_id = (await client()).body.client_id;
    const access = "money_oauth_" + "a".repeat(43);
    db.rpc.mockResolvedValueOnce({ error: null });
    expect((await revoke(form("/api/mcp/oauth/revoke", { client_id, token: access }))).status).toBe(
      200
    );
    expect(db.rpc).toHaveBeenCalledWith(
      "money_oauth_revoke",
      expect.objectContaining({ p_client: client_id, p_resource: resource })
    );
    expect(
      (
        await revoke(
          form("/api/mcp/oauth/revoke", { client_id, token: access, resource: "https://evil.test" })
        )
      ).status
    ).toBe(400);
  });
  it("authenticates resource-bound OAuth tokens and uses the database permission", async () => {
    const access = "money_oauth_" + "x".repeat(43);
    db.rpc.mockResolvedValueOnce({ data: { id: "test-key", can_write: false }, error: null });
    const read = await (await mcp(mcpRequest(access))).json();
    expect(read.result.tools.map((t: { name: string }) => t.name)).not.toContain("apply_change");
    db.rpc.mockResolvedValueOnce({ data: { id: "test-key", can_write: true }, error: null });
    const write = await (await mcp(mcpRequest(access))).json();
    expect(write.result.tools.map((t: { name: string }) => t.name)).toContain("apply_change");
    expect(db.rpc).toHaveBeenCalledWith(
      "money_oauth_authenticate",
      expect.objectContaining({ p_resource: resource })
    );
    db.rpc.mockResolvedValueOnce({ data: null, error: null });
    expect((await mcp(mcpRequest(access))).status).toBe(401);
  });
});
