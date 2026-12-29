import type { D1DatabaseLike } from "./d1";

/**
 * Temporary D1 export helpers used only during the authorized D1 -> Supabase
 * transition. The ORVYX application itself never uses D1 except through the
 * isolated export endpoint and the explicit ORVYX_DB=d1 transition mode.
 */

const encoder = new TextEncoder();

async function sha256Bytes(value: string): Promise<Uint8Array> {
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(value));
  return new Uint8Array(digest);
}

/**
 * Checks `Authorization: Bearer <token>` against the server-only export token.
 * Both values are hashed to equal-length buffers before the constant-time
 * comparison, so token length and prefix do not leak through timing.
 */
export async function isD1ExportAuthorized(authorization: string | null, expectedToken: string | undefined): Promise<boolean> {
  const expected = expectedToken?.trim();
  if (!expected || !authorization) return false;
  const match = /^Bearer\s+(.+)$/i.exec(authorization.trim());
  if (!match) return false;
  const [actualHash, expectedHash] = await Promise.all([sha256Bytes(match[1]), sha256Bytes(expected)]);
  let diff = 0;
  for (let i = 0; i < actualHash.length; i++) diff |= actualHash[i] ^ expectedHash[i];
  return diff === 0;
}

export function isD1ExportTokenConfigured(token: string | undefined): boolean {
  return typeof token === "string" && token.trim().length >= 24;
}

/** Resolves the Cloudflare D1 binding when running inside the authorized runtime. */
export async function resolveD1ExportBinding(): Promise<D1DatabaseLike | null> {
  try {
    const mod = (await import("@opennextjs/cloudflare")) as unknown as {
      getCloudflareContext?: (opts?: { async?: boolean }) => Promise<{ env?: Record<string, unknown> }> | { env?: Record<string, unknown> };
    };
    if (typeof mod.getCloudflareContext !== "function") return null;
    const ctx = await mod.getCloudflareContext({ async: true });
    const binding = ctx?.env?.DB as D1DatabaseLike | undefined;
    if (binding && typeof binding.prepare === "function") return binding;
  } catch {
    // Outside the Cloudflare runtime there is no binding.
  }
  return null;
}
