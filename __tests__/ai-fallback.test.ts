import { describe, expect, it, vi } from "vitest";
import { withModelFallback } from "@/lib/money/ai";

describe("withModelFallback", () => {
  it("moves to the next model when one is overloaded, times out or replies with bad JSON", async () => {
    for (const failure of [new Error("[503 Service Unavailable] model overloaded"), new Error("Request timed out"), new SyntaxError("Unexpected token")]) {
      const seen: string[] = [];
      const result = await withModelFallback(["a", "b"], async (m) => {
        seen.push(m);
        if (m === "a") throw failure;
        return "ok";
      });
      expect(result).toBe("ok");
      expect(seen).toEqual(["a", "b"]);
    }
  });

  it("retries a quota error on the same model before moving on", async () => {
    vi.useFakeTimers();
    const seen: string[] = [];
    const p = withModelFallback(["a", "b"], async (m) => {
      seen.push(m);
      if (seen.length < 2) throw new Error("429 Too Many Requests");
      return m;
    });
    await vi.runAllTimersAsync();
    expect(await p).toBe("a");
    expect(seen).toEqual(["a", "a"]);
    vi.useRealTimers();
  });

  it("stops on a request error instead of trying every model", async () => {
    const seen: string[] = [];
    await expect(withModelFallback(["a", "b"], async (m) => { seen.push(m); throw new Error("400 Bad Request: invalid argument"); }))
      .rejects.toThrow("400");
    expect(seen).toEqual(["a"]);
  });
});
