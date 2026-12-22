import { oauthJson, resourceMetadata } from "@/lib/agents/oauth";
export const dynamic = "force-dynamic";
export function GET() {
  const metadata = resourceMetadata();
  return metadata ? oauthJson(metadata) : new Response(null, { status: 404 });
}
