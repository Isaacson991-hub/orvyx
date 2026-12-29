import { NextRequest, NextResponse } from "next/server";
import { ApiError } from "./validation";

export const NO_STORE = { "Cache-Control": "no-store, max-age=0" };

export function ok<T>(data: T, status = 200): NextResponse {
  return NextResponse.json({ ok: true, data }, { status, headers: NO_STORE });
}

export function errorResponse(error: unknown): NextResponse {
  if (error instanceof ApiError) {
    return NextResponse.json(
      { ok: false, error: { code: error.code, message: error.message, details: error.details } },
      { status: error.status, headers: NO_STORE },
    );
  }
  const message = error instanceof Error ? error.message : "Erro inesperado.";
  if (message === "DATABASE_UNAVAILABLE" || message === "DATABASE_ERROR" || message === "DATABASE_PERMISSION") {
    console.error("[orvyx:api:db]", message);
    return NextResponse.json(
      { ok: false, error: { code: "DATABASE_UNAVAILABLE", message: "Banco de dados indisponível. Tente novamente." } },
      { status: 503, headers: NO_STORE },
    );
  }
  if (
    message === "SUPABASE_DB_URL_MISSING" ||
    message === "DATABASE_CONFIG_INVALID" ||
    message === "D1_UNAVAILABLE" ||
    message === "SQLITE_DISABLED_IN_PRODUCTION" ||
    message === "DATABASE_MODE_INVALID"
  ) {
    console.error("[orvyx:api:db]", message);
    return NextResponse.json(
      { ok: false, error: { code: "DATABASE_NOT_CONFIGURED", message: "Banco de dados não configurado no servidor." } },
      { status: 503, headers: NO_STORE },
    );
  }
  if (message === "DATABASE_READ_ONLY") {
    console.error("[orvyx:api:db]", message);
    return NextResponse.json(
      {
        ok: false,
        error: { code: "DATABASE_READ_ONLY", message: "Banco em modo somente leitura durante a exportação." },
      },
      { status: 503, headers: NO_STORE },
    );
  }
  if (message === "DATABASE_CONFLICT") {
    return NextResponse.json(
      { ok: false, error: { code: "CONFLICT", message: "Já existe um registro com estes dados." } },
      { status: 409, headers: NO_STORE },
    );
  }
  if (message === "DATABASE_FOREIGN_KEY" || message === "DATABASE_CONSTRAINT" || message === "DATABASE_NOT_NULL") {
    return NextResponse.json(
      { ok: false, error: { code: "BAD_REQUEST", message: "Dados inválidos para esta operação." } },
      { status: 400, headers: NO_STORE },
    );
  }
  if (message === "ENCRYPTION_KEY_MISSING") {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "ENCRYPTION_UNAVAILABLE",
          message: "Configure ORVYX_ENCRYPTION_KEY no servidor para armazenar chaves de API com segurança.",
        },
      },
      { status: 503, headers: NO_STORE },
    );
  }
  console.error("[orvyx:api]", error);
  return NextResponse.json(
    { ok: false, error: { code: "INTERNAL_ERROR", message: "Erro interno. Tente novamente." } },
    { status: 500, headers: NO_STORE },
  );
}

export function parseJsonField<T>(text: string | null | undefined, fallback: T): T {
  if (!text) return fallback;
  try {
    return JSON.parse(text) as T;
  } catch {
    return fallback;
  }
}

export async function readJson(req: NextRequest, maxBytes = 1_500_000): Promise<Record<string, unknown>> {
  const contentLength = Number(req.headers.get("content-length") || 0);
  if (contentLength > maxBytes) {
    throw new ApiError(413, "PAYLOAD_TOO_LARGE", "O conteúdo enviado é grande demais.");
  }
  const text = await req.text();
  if (text.length > maxBytes) {
    throw new ApiError(413, "PAYLOAD_TOO_LARGE", "O conteúdo enviado é grande demais.");
  }
  if (!text.trim()) return {};
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new ApiError(400, "BAD_REQUEST", "JSON inválido no corpo da requisição.");
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new ApiError(400, "BAD_REQUEST", "O corpo da requisição deve ser um objeto JSON.");
  }
  return parsed as Record<string, unknown>;
}

/**
 * CSRF guard: browser requests that change state must come from the same
 * origin. Non-browser clients without an Origin header still need a valid
 * session cookie and are not a CSRF vector.
 */
export function assertSameOrigin(req: NextRequest): void {
  if (["GET", "HEAD", "OPTIONS"].includes(req.method)) return;
  const origin = req.headers.get("origin");
  if (!origin) return;
  const allowed = new Set<string>();
  try {
    allowed.add(new URL(req.url).origin);
  } catch {
    // ignore malformed request URL
  }
  const host = req.headers.get("x-forwarded-host") || req.headers.get("host");
  const proto = req.headers.get("x-forwarded-proto") || new URL(req.url).protocol.replace(":", "");
  if (host) allowed.add(`${proto}://${host}`);
  if (process.env.ORVYX_APP_ORIGIN) allowed.add(process.env.ORVYX_APP_ORIGIN.replace(/\/$/, ""));
  if (!allowed.has(origin)) {
    throw new ApiError(403, "FORBIDDEN", "Origem não permitida para esta operação.");
  }
}

export function clientIp(req: NextRequest): string {
  return (
    req.headers.get("cf-connecting-ip") ||
    req.headers.get("x-real-ip") ||
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    "127.0.0.1"
  );
}

export function userAgent(req: NextRequest): string {
  return (req.headers.get("user-agent") || "").slice(0, 300);
}
