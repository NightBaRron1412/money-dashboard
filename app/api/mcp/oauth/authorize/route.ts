import { getServerSupabase, requireAuth } from "@/lib/supabase-server";
import { digest } from "@/lib/agents/keys";
import {
  callbackUrl,
  FULL_SCOPE,
  oauthConfig,
  parseAuthorization,
  privateHeaders,
  randomToken,
} from "@/lib/agents/oauth";
export const runtime = "nodejs";
const html = (content: string, status = 200) =>
  new Response(
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Connect Money Dashboard</title><style>body{font:16px system-ui;background:#101212;color:#eef1ee;max-width:38rem;margin:10vh auto;padding:1.25rem}main{border:1px solid #39423d;border-radius:18px;padding:2rem}button,a{font:inherit;color:inherit}button{padding:.7rem 1.1rem;border-radius:10px;border:1px solid #64816e;background:#213d2e;cursor:pointer}a{color:#a3e9bd}p{line-height:1.6}</style></head><body><main>${content}</main></body></html>`,
    {
      status,
      headers: {
        ...privateHeaders,
        // Chromium sends Origin: null for a form POST from a no-referrer document.
        // Keep the strict same-origin CSRF check, and never leak authorization URLs cross-origin.
        "Referrer-Policy": "same-origin",
        "Content-Type": "text/html; charset=utf-8",
      },
    }
  );
const escape = (s: string) =>
  s.replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!
  );
const invalid = () =>
  html(
    "<h1>Invalid authorization request</h1><p>Return to ChatGPT and start the connection again.</p>",
    400
  );
function redirect(url: URL) {
  return new Response(null, {
    status: 303,
    headers: { ...privateHeaders, Location: url.toString() },
  });
}
export async function GET(req: Request) {
  const params = new URL(req.url).searchParams;
  if (!parseAuthorization(params)) return invalid();
  if (await requireAuth())
    return html(
      '<h1>Sign in first</h1><p>Unlock your Money Dashboard in a separate tab, then reload this page.</p><a href="/" target="_blank" rel="noopener noreferrer">Open Money Dashboard</a>'
    );
  const hidden = [...params.entries()]
    .filter(([k]) =>
      [
        "client_id",
        "redirect_uri",
        "state",
        "resource",
        "scope",
        "response_type",
        "code_challenge",
        "code_challenge_method",
      ].includes(k)
    )
    .map(([k, v]) => `<input type="hidden" name="${escape(k)}" value="${escape(v)}">`)
    .join("");
  return html(
    `<h1>Connect ChatGPT</h1><p>Grant ChatGPT access to your Money Dashboard records, cash flow and balances for up to 90 days. Read/write clients can also create, edit and delete dashboard records; they cannot move real funds. A write-enabled client may submit previews and apply them itself. Revoke access at any time in Settings → AI agent access.</p><form method="post" action="/api/mcp/oauth/authorize">${hidden}<button name="decision" value="read">Allow read-only</button> ${parseAuthorization(params)?.scope === FULL_SCOPE ? '<button name="decision" value="write">Allow read and write</button>' : ""} <button name="decision" value="deny">Decline</button></form>`
  );
}
export async function POST(req: Request) {
  const config = oauthConfig();
  if (
    !config ||
    req.headers.get("origin") !== config.issuer ||
    !req.headers.get("content-type")?.startsWith("application/x-www-form-urlencoded")
  )
    return invalid();
  const raw = await req.text();
  if (Buffer.byteLength(raw) > 8192) return invalid();
  const params = new URLSearchParams(raw);
  const auth = parseAuthorization(params);
  if (!auth || params.getAll("decision").length !== 1) return invalid();
  if (await requireAuth())
    return html(
      "<h1>Session expired</h1><p>Sign in to Money Dashboard, then restart the ChatGPT connection.</p>",
      401
    );
  if (params.get("decision") === "deny")
    return redirect(callbackUrl(auth, { error: "access_denied" }));
  const decision = params.get("decision");
  if (decision !== "read" && !(decision === "write" && auth.scope === FULL_SCOPE)) return invalid();
  const code = randomToken("money_code_");
  const { error } = await getServerSupabase().rpc("money_oauth_issue", {
    p_key_hash: digest(randomToken("unused_")),
    p_code_hash: digest(code),
    p_client: auth.clientId,
    p_redirect: auth.redirectUri,
    p_challenge: auth.challenge,
    p_resource: auth.resource,
    p_can_write: decision === "write",
  });
  return error
    ? html("<h1>Connection unsuccessful</h1><p>Please try again later.</p>", 503)
    : redirect(callbackUrl(auth, { code }));
}
