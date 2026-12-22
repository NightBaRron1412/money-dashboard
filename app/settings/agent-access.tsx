"use client";

import { confirmAction } from "../components/confirm-dialog";
import { useState } from "react";
import { toast } from "sonner";

type Connection = {
  id: string;
  label: string;
  can_write: boolean;
  expires_at: string;
  last_used_at: string | null;
};
type Event = {
  record_id: string;
  operation: string;
  resource: string;
  applied_at: string;
  money_agent_keys: { label: string };
};
async function request(method = "GET", data?: unknown) {
  const res = await fetch("/api/agent-keys", {
    method,
    cache: "no-store",
    headers: { "Content-Type": "application/json", "x-money-csrf": "1" },
    body: data ? JSON.stringify(data) : undefined,
  });
  if (!res.ok) throw new Error("Could not update access");
  return res.json();
}
const action =
  "money-primary-action min-h-11 rounded-xl px-4 text-sm font-semibold disabled:opacity-50";
async function copy(value: string) {
  try {
    await navigator.clipboard.writeText(value);
    toast.success("Copied");
  } catch {
    toast.error("Select the text to copy it manually");
  }
}

export function AgentAccess() {
  const [keys, setKeys] = useState<Connection[]>([]);
  const [oauth, setOauth] = useState(false);
  const [history, setHistory] = useState<Event[]>([]);
  const [url, setUrl] = useState("");
  const [secret, setSecret] = useState("");
  const [write, setWrite] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function load() {
    const data = await request();
    setKeys(data.keys);
    setHistory(data.history);
    setOauth(Boolean(data.oauth_enabled));
  }
  async function run(task: () => Promise<void>) {
    setBusy(true);
    setError("");
    try {
      await task();
    } catch {
      setError(
        "Couldn’t confirm access. Reopen this section to check your connections before retrying."
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <details
      id="settings-agents"
      className="money-settings-group min-w-0 rounded-2xl border border-border-subtle bg-bg-secondary p-5 sm:p-6"
      onToggle={(e) => {
        if (e.currentTarget.open) {
          setUrl(location.origin + "/api/mcp");
          void run(load);
        } else {
          setSecret("");
          setWrite(false);
        }
      }}
    >
      <summary>
        <h2 className="text-base font-semibold">AI agent access · MCP</h2>
      </summary>
      <div className="mt-4 space-y-4 text-sm">
        <p className="text-text-secondary">
          Connect a trusted agent to your financial records, including notes and tax details. Use a
          separate key for each agent. Anyone with a key has its permissions until it expires or you
          revoke it.
        </p>
        <div className="rounded-xl bg-bg-elevated p-3">
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold">Streamable HTTP</span>
            <button type="button" className="min-h-11 text-accent" onClick={() => copy(url)}>
              Copy URL
            </button>
          </div>
          <code className="break-all text-xs">{url}</code>
          <p className="mt-2 text-text-secondary">
            {oauth
              ? "For ChatGPT, choose OAuth and approve read-only or read/write access on the consent screen. No key to copy. Other MCP clients can still use bearer token authentication."
              : "Choose bearer token authentication in your MCP client. Paste the key into its secret field. Keep it out of chats."}
          </p>
        </div>
        {error && (
          <p role="alert" className="money-status-negative">
            {error}
          </p>
        )}
        {secret ? (
          <div className="space-y-3 rounded-xl border border-border-subtle p-4">
            <p className="font-medium">Copy this key now. It’s shown only once.</p>
            <code className="block select-all break-all text-xs">{secret}</code>
            <div className="flex gap-4">
              <button type="button" className={action} onClick={() => copy(secret)}>
                Copy key
              </button>
              <button type="button" onClick={() => setSecret("")}>
                Done
              </button>
            </div>
          </div>
        ) : (
          <form
            className="grid gap-3"
            onSubmit={(event) => {
              event.preventDefault();
              const form = event.currentTarget;
              const input = new FormData(form);
              void run(async () => {
                const data = await request("POST", {
                  label: input.get("label"),
                  can_write: write,
                  days: Number(input.get("days")),
                });
                form.reset();
                setWrite(false);
                setSecret(data.token);
                await load();
              });
            }}
          >
            <label>
              Agent name
              <input
                className="money-input mt-1"
                name="label"
                placeholder="Personal analyst"
                maxLength={60}
                required
              />
            </label>
            <div className="grid gap-3 sm:grid-cols-2">
              <label>
                Permissions
                <select
                  className="money-input mt-1"
                  value={write ? "write" : "read"}
                  onChange={(e) => setWrite(e.target.value === "write")}
                >
                  <option value="read">Read only</option>
                  <option value="write">Read and write</option>
                </select>
              </label>
              <label>
                Expires in
                <select name="days" className="money-input mt-1" defaultValue="7">
                  {[1, 7, 30, 90].map((n) => (
                    <option key={n} value={n}>
                      {n} {n === 1 ? "day" : "days"}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            {write && (
              <label className="flex items-start gap-3 rounded-xl bg-bg-elevated p-3">
                <input type="checkbox" className="mt-1 size-5 shrink-0" required />I trust this
                agent to create, edit and delete dashboard records without a separate approval in
                Money. It cannot move real funds.
              </label>
            )}
            <button className={action} disabled={busy}>
              Create {write ? "read/write" : "read-only"} key
            </button>
          </form>
        )}
        <h3 className="font-semibold">Active connections</h3>
        {!busy && !error && !keys.length && <p className="text-text-secondary">No active keys</p>}
        {keys.map((k) => (
          <div
            key={k.id}
            className="flex items-center justify-between gap-3 border-t border-border-subtle pt-3"
          >
            <div className="min-w-0 break-words">
              <strong>{k.label}</strong> · {k.can_write ? "Read and write" : "Read only"}
              <p className="text-xs text-text-secondary">
                Expires {new Date(k.expires_at).toLocaleString()}
                <br />
                Last used {k.last_used_at ? new Date(k.last_used_at).toLocaleString() : "never"}
              </p>
            </div>
            <button
              type="button"
              disabled={busy}
              className="money-status-negative min-h-11 shrink-0"
              onClick={() => {
                void confirmAction({
                  title: `Revoke access for ${k.label}?`,
                  description: "Anything using this key stops working right away.",
                  confirmLabel: "Revoke",
                }).then((confirmed) => {
                  if (confirmed)
                    void run(async () => {
                      await request("DELETE", { id: k.id });
                      setSecret("");
                      await load();
                    });
                });
              }}
            >
              Revoke
            </button>
          </div>
        ))}
        {history.length > 0 && (
          <details>
            <summary className="cursor-pointer py-3">Recent agent changes</summary>
            {history.map((h) => (
              <p key={h.applied_at + h.record_id} className="break-words py-2">
                {h.money_agent_keys.label} · {h.operation} {h.resource.replaceAll("_", " ")}
                <br />
                <span className="text-xs text-text-secondary">
                  {new Date(h.applied_at).toLocaleString()} · {h.record_id.slice(0, 8)}
                </span>
              </p>
            ))}
          </details>
        )}
      </div>
    </details>
  );
}
