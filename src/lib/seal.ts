import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

// AES-256-GCM. The owner is part of the seal, so a sealed PIN copied to another student does not open.

export function seal(text: string, owner: string, key: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", Buffer.from(key, "base64url"), iv).setAAD(Buffer.from(owner));
  const body = Buffer.concat([c.update(text, "utf8"), c.final()]);
  return `v1.${Buffer.concat([iv, c.getAuthTag(), body]).toString("base64url")}`;
}

/** The text, or null when it cannot be opened (for example after the key was changed). */
export function unseal(sealed: string, owner: string, key: string): string | null {
  try {
    const raw = Buffer.from(sealed.replace(/^v1\./, ""), "base64url");
    const d = createDecipheriv("aes-256-gcm", Buffer.from(key, "base64url"), raw.subarray(0, 12), { authTagLength: 16 })
      .setAAD(Buffer.from(owner))
      .setAuthTag(raw.subarray(12, 28));
    return Buffer.concat([d.update(raw.subarray(28)), d.final()]).toString("utf8");
  } catch {
    return null;
  }
}
