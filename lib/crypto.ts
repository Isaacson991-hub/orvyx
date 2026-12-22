import { fromBase64, randomToken, toBase64 } from "./password";

const encoder = new TextEncoder();

function encryptionSecret(): string {
  const secret = process.env.ORVYX_ENCRYPTION_KEY?.trim();
  if (!secret) {
    throw new Error("ENCRYPTION_KEY_MISSING");
  }
  return secret;
}

async function aesKey(): Promise<CryptoKey> {
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(encryptionSecret()));
  return crypto.subtle.importKey("raw", digest, { name: "AES-GCM" }, false, ["encrypt", "decrypt"]);
}

/** Encrypts a secret with AES-256-GCM. Output: v1.<iv>.<ciphertext>. */
export async function encryptSecret(plain: string): Promise<string> {
  const key = await aesKey();
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const cipher = await crypto.subtle.encrypt({ name: "AES-GCM", iv: iv as unknown as BufferSource }, key, encoder.encode(plain));
  return `v1.${toBase64(iv)}.${toBase64(new Uint8Array(cipher))}`;
}

export async function decryptSecret(payload: string): Promise<string> {
  const [version, ivText, cipherText] = payload.split(".");
  if (version !== "v1" || !ivText || !cipherText) throw new Error("INVALID_SECRET_PAYLOAD");
  const key = await aesKey();
  const iv = fromBase64(ivText);
  const cipher = fromBase64(cipherText);
  const plain = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: iv as unknown as BufferSource },
    key,
    cipher as unknown as BufferSource,
  );
  return new TextDecoder().decode(plain);
}

/** Short non-secret fingerprint to show which key is stored. */
export function keyFingerprint(plain: string): string {
  let hash = 2166136261;
  for (let i = 0; i < plain.length; i++) {
    hash ^= plain.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `••••${(hash >>> 0).toString(16).padStart(8, "0").slice(-4)}`;
}

export function randomIvText(): string {
  return randomToken(12);
}
