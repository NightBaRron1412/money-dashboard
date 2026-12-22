import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { verifySessionToken, getStoredPinHash } from "@/lib/supabase-server";
import { SESSION_COOKIE } from "@/lib/money/constants";

export async function GET() {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE)?.value;

  const authenticated = token ? await verifySessionToken(token) : false;
  try {
    return NextResponse.json({ authenticated, pinExists: !!(await getStoredPinHash()) });
  } catch (error) {
    console.error("session check failed:", error instanceof Error ? error.message : "unknown error");
    // A signed session is only issued once a PIN exists, so a database blip doesn't sign you out.
    if (authenticated) return NextResponse.json({ authenticated, pinExists: true });
    return NextResponse.json({ error: "Could not check your session" }, { status: 503 });
  }
}

export async function DELETE() {
  const cookieStore = await cookies();
  cookieStore.delete(SESSION_COOKIE);
  return NextResponse.json({ ok: true });
}
