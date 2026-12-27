import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

// The codes of Google Authenticator and similar apps: RFC 6238 with SHA-1, 6 digits, 30 seconds.

const LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

export function base32(bytes: Buffer): string {
  const bits = [...bytes].map((b) => b.toString(2).padStart(8, "0")).join("");
  return (bits.match(/.{1,5}/g) ?? []).map((b) => LETTERS[parseInt(b.padEnd(5, "0"), 2)]).join("");
}

export const stepAt = (now = Date.now()) => Math.floor(now / 30_000);

export function codeAt(secret: Buffer, step: number): string {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const mac = createHmac("sha1", secret).update(counter).digest();
  const n = mac.readUInt32BE(mac[19] & 15) & 0x7fffffff;
  return String(n % 1_000_000).padStart(6, "0");
}

/** The time step of a correct code, or null. One step early or late is fine: phone clocks differ a little. */
export function matchStep(secret: Buffer, code: string, now = Date.now()): number | null {
  if (!/^\d{6}$/.test(code)) return null;
  const at = stepAt(now);
  return [at, at - 1, at + 1].find((s) => timingSafeEqual(Buffer.from(codeAt(secret, s)), Buffer.from(code))) ?? null;
}

export const newSecret = () => randomBytes(20);

/** 20 letters and digits, about 100 bits: far too many to guess. */
export const newBackupCode = () => base32(randomBytes(13)).slice(0, 20);

export const inFours = (s: string) => s.match(/.{1,4}/g)?.join("-") ?? "";

/** A backup code may be typed in small letters, without the dashes, or with 0, 1 and 8 for O, I and B. Anything else is left alone. */
export function tidyPassword(typed: string): string {
  const code = typed.toUpperCase().replace(/[\s-]/g, "").replace(/[018]/g, (d) => ({ 0: "O", 1: "I", 8: "B" })[d]!);
  return /^[A-Z2-7]{20}$/.test(code) ? code : typed;
}
