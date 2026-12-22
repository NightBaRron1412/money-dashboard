import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const cookieStore = { get: vi.fn(), set: vi.fn(), delete: vi.fn() };
vi.mock("next/headers", () => ({ cookies: async () => cookieStore }));

type Call = { method: string; table: string; body: Record<string, unknown> | null };
let calls: Call[];
let respond: (call: Call) => Response;

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://project.supabase.co");
  vi.stubEnv("SUPABASE_PUBLISHABLE_KEY", "sb_publishable_test");
  vi.stubEnv("MONEY_DATA_GATEWAY_SECRET", "gateway-secret");
  vi.stubEnv("SESSION_SECRET", "session-secret");
  vi.spyOn(console, "error").mockImplementation(() => {});
  calls = [];
  respond = () => json([]);
  vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    const call = {
      method: init?.method ?? "GET",
      table: new URL(String(input)).pathname.split("/").pop()!,
      body: init?.body ? JSON.parse(String(init.body)) : null,
    };
    calls.push(call);
    return respond(call);
  });
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const setPin = async () => {
  const { POST } = await import("../app/api/set-pin/route");
  return POST(new Request("https://money.test/api/set-pin", { method: "POST", body: JSON.stringify({ pin: "123456" }) }));
};

describe("a reset keeps the PIN", () => {
  it("clears the data but never deletes the settings row or touches the PIN", async () => {
    const { generateSessionToken } = await import("@/lib/supabase-server");
    cookieStore.get.mockReturnValue({ value: await generateSessionToken() });
    const { POST } = await import("../app/api/reset/route");

    expect((await POST()).status).toBe(200);

    const deleted = calls.filter((c) => c.method === "DELETE").map((c) => c.table);
    expect(deleted).toContain("money_transactions");
    expect(deleted).not.toContain("money_settings");
    const settings = calls.filter((c) => c.table === "money_settings" && c.method === "PATCH");
    expect(settings).toHaveLength(1);
    for (const key of ["pin_hash", "failed_attempts", "locked_until"]) expect(settings[0].body).not.toHaveProperty(key);
  });
});

describe("a failed database read never looks like a missing PIN", () => {
  beforeEach(() => {
    respond = () => json({ message: "boom" }, 500);
  });

  it("refuses to set a PIN", async () => {
    expect((await setPin()).status).toBe(503);
    expect(calls.every((c) => c.method === "GET")).toBe(true);
  });

  it("doesn't tell the login screen that no PIN exists", async () => {
    cookieStore.get.mockReturnValue(undefined);
    const { GET } = await import("../app/api/session/route");
    const res = await GET();
    expect(res.status).toBe(503);
    expect(await res.json()).not.toHaveProperty("pinExists");
  });
});

it("keeps a signed-in session through a database failure", async () => {
  respond = () => json({ message: "boom" }, 500);
  const { generateSessionToken } = await import("@/lib/supabase-server");
  cookieStore.get.mockReturnValue({ value: await generateSessionToken() });
  const { GET } = await import("../app/api/session/route");
  expect(await (await GET()).json()).toEqual({ authenticated: true, pinExists: true });
});

it("a new install can still choose its first PIN", async () => {
  expect((await setPin()).status).toBe(200);
  expect(calls.find((c) => c.method === "POST")?.body).toHaveProperty("pin_hash");
});
