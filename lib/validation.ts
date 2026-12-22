export type ErrorCode =
  | "BAD_REQUEST"
  | "VALIDATION_ERROR"
  | "UNAUTHORIZED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "CONFLICT"
  | "RATE_LIMITED"
  | "PAYLOAD_TOO_LARGE"
  | "PROVIDER_ERROR"
  | "ENCRYPTION_UNAVAILABLE"
  | "INTERNAL_ERROR";

export class ApiError extends Error {
  status: number;
  code: ErrorCode;
  details?: unknown;

  constructor(status: number, code: ErrorCode, message: string, details?: unknown) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export const badRequest = (message: string, details?: unknown) => new ApiError(400, "VALIDATION_ERROR", message, details);
export const unauthorized = (message = "Faça login para continuar.") => new ApiError(401, "UNAUTHORIZED", message);
export const forbidden = (message = "Você não tem permissão para esta operação.") => new ApiError(403, "FORBIDDEN", message);
export const notFound = (message = "Registro não encontrado.") => new ApiError(404, "NOT_FOUND", message);
export const conflict = (message: string) => new ApiError(409, "CONFLICT", message);

export function requireString(value: unknown, field: string, opts: { min?: number; max?: number } = {}): string {
  const min = opts.min ?? 1;
  const max = opts.max ?? 2000;
  if (typeof value !== "string") throw badRequest(`O campo "${field}" é obrigatório.`);
  const trimmed = value.trim();
  if (trimmed.length < min) throw badRequest(`O campo "${field}" precisa de pelo menos ${min} caractere(s).`);
  if (trimmed.length > max) throw badRequest(`O campo "${field}" aceita no máximo ${max} caracteres.`);
  return trimmed;
}

export function optionalString(value: unknown, field: string, opts: { max?: number; fallback?: string } = {}): string {
  if (value === undefined || value === null || value === "") return opts.fallback ?? "";
  if (typeof value !== "string") throw badRequest(`O campo "${field}" deve ser texto.`);
  const trimmed = value.trim();
  const max = opts.max ?? 2000;
  if (trimmed.length > max) throw badRequest(`O campo "${field}" aceita no máximo ${max} caracteres.`);
  return trimmed;
}

export function requireEmail(value: unknown): string {
  const email = requireString(value, "email", { max: 254 }).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) throw badRequest("Informe um e-mail válido.");
  return email;
}

export function requirePassword(value: unknown, field = "senha"): string {
  if (typeof value !== "string") throw badRequest(`O campo "${field}" é obrigatório.`);
  if (value.length < 8) throw badRequest(`A ${field} precisa ter pelo menos 8 caracteres.`);
  if (value.length > 200) throw badRequest(`A ${field} aceita no máximo 200 caracteres.`);
  if (!/[A-Za-z]/.test(value) || !/[0-9]/.test(value)) {
    throw badRequest(`A ${field} precisa combinar letras e números.`);
  }
  return value;
}

export function oneOf<T extends string>(value: unknown, allowed: readonly T[], field: string, fallback?: T): T {
  if ((value === undefined || value === null || value === "") && fallback !== undefined) return fallback;
  if (typeof value !== "string" || !allowed.includes(value as T)) {
    throw badRequest(`O campo "${field}" deve ser um de: ${allowed.join(", ")}.`);
  }
  return value as T;
}

export function booleanValue(value: unknown, field: string, fallback?: boolean): boolean {
  if (value === undefined || value === null) {
    if (fallback !== undefined) return fallback;
    throw badRequest(`O campo "${field}" é obrigatório.`);
  }
  if (typeof value === "boolean") return value;
  if (value === 1 || value === "1" || value === "true") return true;
  if (value === 0 || value === "0" || value === "false") return false;
  throw badRequest(`O campo "${field}" deve ser verdadeiro ou falso.`);
}

export function intInRange(value: unknown, field: string, min: number, max: number, fallback?: number): number {
  if ((value === undefined || value === null || value === "") && fallback !== undefined) return fallback;
  const num = typeof value === "number" ? value : Number(value);
  if (!Number.isInteger(num) || num < min || num > max) {
    throw badRequest(`O campo "${field}" deve ser um inteiro entre ${min} e ${max}.`);
  }
  return num;
}

export function safeJsonParse<T>(text: string | null | undefined, fallback: T): T {
  if (!text) return fallback;
  try {
    return JSON.parse(text) as T;
  } catch {
    return fallback;
  }
}
