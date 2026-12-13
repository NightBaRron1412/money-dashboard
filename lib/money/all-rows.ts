const PAGE = 1000;

/**
 * Supabase returns at most `max_rows` (1000 by default) per request and silently drops the rest,
 * so balances lost their oldest transactions once there were more. Fetch page by page until an
 * empty page (a short page can't mean "done": max_rows may be lower than PAGE).
 * The query needs a unique last order, e.g. `.order("id")`, so pages don't overlap.
 */
export async function allRows<T>(
  page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>,
): Promise<{ data: T[] }> {
  const rows: T[] = [];
  for (;;) {
    const { data, error } = await page(rows.length, rows.length + PAGE - 1);
    if (error) throw error;
    if (!data?.length) return { data: rows };
    rows.push(...data);
  }
}
