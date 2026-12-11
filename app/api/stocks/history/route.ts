import { NextRequest, NextResponse } from "next/server";
import { fetchYahooHistory, HISTORY_RANGES, type HistoryRange } from "@/lib/money/yahoo-finance";

export const dynamic = "force-dynamic";

const MAX_SYMBOLS = 25;
const SYMBOL_RE = /^[A-Z0-9.^=/-]{1,20}$/i;

/** GET /api/stocks/history?symbols=VOO,AAPL&range=1y → daily closes per symbol. */
export async function GET(req: NextRequest) {
  const symbols = (req.nextUrl.searchParams.get("symbols") ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter((symbol) => SYMBOL_RE.test(symbol))
    .slice(0, MAX_SYMBOLS);
  if (symbols.length === 0) {
    return NextResponse.json({ error: "No valid symbols provided" }, { status: 400 });
  }
  const rangeParam = req.nextUrl.searchParams.get("range") ?? "1y";
  const range: HistoryRange = (HISTORY_RANGES as readonly string[]).includes(rangeParam) ? (rangeParam as HistoryRange) : "1y";

  try {
    const results = await fetchYahooHistory(symbols, range);
    return NextResponse.json(
      { results },
      { headers: { "Cache-Control": "private, max-age=3600" } }
    );
  } catch {
    return NextResponse.json({ results: {} });
  }
}
