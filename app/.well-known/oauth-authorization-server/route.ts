import { oauthJson, oauthMetadata } from "@/lib/agents/oauth";
export const dynamic = "force-dynamic";
export function GET() {
  const metadata = oauthMetadata();
  return metadata ? oauthJson(metadata) : new Response(null, { status: 404 });
}
