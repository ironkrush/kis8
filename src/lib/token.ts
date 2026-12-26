import { createHmac, timingSafeEqual } from "node:crypto";

export const SESSION_MINUTES = 60;
export type StudentToken = { sid: string; ver: number; exp: number };

const sign = (body: string, secret: string) => createHmac("sha256", secret).update(body).digest();

export function createToken(sid: string, ver: number, secret: string, now = Date.now()): string {
  const body = Buffer.from(
    JSON.stringify({ sid, ver, exp: now + SESSION_MINUTES * 60_000 } satisfies StudentToken),
  ).toString("base64url");
  return `${body}.${sign(body, secret).toString("base64url")}`;
}

export function readToken(token: string | undefined, secret: string, now = Date.now()): StudentToken | null {
  const [body, mac, extra] = (token ?? "").split(".");
  if (!body || !mac || extra !== undefined) return null;
  const given = Buffer.from(mac, "base64url");
  const expected = sign(body, secret);
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  const data = JSON.parse(Buffer.from(body, "base64url").toString()) as StudentToken;
  return data.exp > now ? data : null;
}
