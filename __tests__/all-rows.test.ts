import { describe, expect, it } from "vitest";
import { allRows } from "@/lib/money/all-rows";

// Mimics PostgREST: honours the requested range but never returns more than `cap` rows.
const table = (n: number, cap: number) => {
  const rows = Array.from({ length: n }, (_, i) => ({ id: i }));
  const calls: Array<[number, number]> = [];
  const page = async (from: number, to: number) => {
    calls.push([from, to]);
    return { data: rows.slice(from, Math.min(to + 1, from + cap)), error: null };
  };
  return { rows, calls, page };
};

describe("allRows", () => {
  it("returns every row when the server caps each response below the total", async () => {
    const t = table(2500, 1000);
    expect((await allRows(t.page)).data).toEqual(t.rows);
  });

  it("keeps going when the server cap is smaller than the page size", async () => {
    const t = table(7, 3);
    expect((await allRows(t.page)).data.map((r) => r.id)).toEqual([0, 1, 2, 3, 4, 5, 6]);
  });

  it("throws instead of returning a partial list when a page fails", async () => {
    let n = 0;
    const page = async () => (n++ === 0 ? { data: [{ id: 1 }], error: null } : { data: null, error: new Error("boom") });
    await expect(allRows(page)).rejects.toThrow("boom");
  });
});
