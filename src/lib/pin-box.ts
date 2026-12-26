import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

// AES-256-GCM. The student's id is part of the seal, so a sealed PIN copied to another student does not open.

export function sealPin(pin: string, studentId: string, key: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", Buffer.from(key, "base64url"), iv).setAAD(Buffer.from(studentId));
  const body = Buffer.concat([c.update(pin, "utf8"), c.final()]);
  return `v1.${Buffer.concat([iv, c.getAuthTag(), body]).toString("base64url")}`;
}

/** The PIN, or null when it cannot be opened (for example after the key was changed). */
export function openPin(sealed: string, studentId: string, key: string): string | null {
  try {
    const raw = Buffer.from(sealed.replace(/^v1\./, ""), "base64url");
    const d = createDecipheriv("aes-256-gcm", Buffer.from(key, "base64url"), raw.subarray(0, 12), { authTagLength: 16 })
      .setAAD(Buffer.from(studentId))
      .setAuthTag(raw.subarray(12, 28));
    return Buffer.concat([d.update(raw.subarray(28)), d.final()]).toString("utf8");
  } catch {
    return null;
  }
}
