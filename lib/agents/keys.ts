import { createHash, randomBytes } from "node:crypto";
export function issueKey() {
  return "money_" + randomBytes(32).toString("base64url");
}
export function digest(key: string) {
  return createHash("sha256").update(key).digest("hex");
}
export function bearer(req: Request) {
  const token = req.headers.get("authorization")?.match(/^Bearer (money_[A-Za-z0-9_-]{43})$/i)?.[1];
  return token ? digest(token) : null;
}
