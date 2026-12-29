import { ensureMigrated } from "@/database";
import { nowIso } from "@/database/types";
import { decryptSecret, encryptSecret } from "@/lib/crypto";
import { getUserSettings, PROVIDER_IDS, type ProviderId } from "@/lib/settings";
import { badRequest, oneOf, optionalString } from "@/lib/validation";
import { callExternalProvider, ChatTurn, ExternalReply, ProviderRequestError, testExternalProviderConnection, type ExternalProviderId, type ProviderErrorKind } from "./external";

/** Falhas que exigem ação do usuário (chave ou modelo) e não devem ser tratadas como instabilidade temporária. */
const CONFIGURATION_ERROR_KINDS: ProviderErrorKind[] = ["auth", "permission", "not_found", "invalid_request"];

export function isConfigurationErrorKind(kind: string | null | undefined): boolean {
  return Boolean(kind && (CONFIGURATION_ERROR_KINDS as string[]).includes(kind));
}

export interface ProviderMeta {
  id: ProviderId;
  name: string;
  tagline: string;
  requiresKey: boolean;
  defaultModel: string;
  defaultBaseUrl: string;
  keyHint: string;
}

export const PROVIDER_META: Record<ProviderId, ProviderMeta> = {
  local: {
    id: "local",
    name: "Motor local ORVYX",
    tagline: "Interpretador, ferramentas e agentes determinísticos. Funciona sem internet e sem chaves.",
    requiresKey: false,
    defaultModel: "orvyx-local-v1",
    defaultBaseUrl: "",
    keyHint: "",
  },
  gemini: {
    id: "gemini",
    name: "Google Gemini",
    tagline: "Opcional. Responde a qualquer categoria via API do Google; falhas acionam o fallback do Smart Router.",
    requiresKey: true,
    defaultModel: "gemini-3.5-flash-lite",
    defaultBaseUrl: "https://generativelanguage.googleapis.com/v1beta",
    keyHint: "Chave criada no Google AI Studio (AIza...).",
  },
  groq: {
    id: "groq",
    name: "Groq",
    tagline: "Opcional. Inferência rápida em modelos abertos via API compatível com OpenAI; elegível para qualquer categoria.",
    requiresKey: true,
    defaultModel: "openai/gpt-oss-120b",
    defaultBaseUrl: "https://api.groq.com/openai/v1",
    keyHint: "Chave da API Groq (gsk_...).",
  },
  openrouter: {
    id: "openrouter",
    name: "OpenRouter",
    tagline: "Opcional. Acesso a vários modelos por uma única API compatível com OpenAI; elegível para qualquer categoria.",
    requiresKey: true,
    defaultModel: "openai/gpt-4o-mini",
    defaultBaseUrl: "https://openrouter.ai/api/v1",
    keyHint: "Chave da API OpenRouter (sk-or-...).",
  },
};

export const EXTERNAL_PROVIDER_IDS: ExternalProviderId[] = ["gemini", "groq", "openrouter"];

interface ProviderRow {
  id: string;
  user_id: string;
  provider: string;
  enabled: number;
  api_key_encrypted: string | null;
  model: string;
  base_url: string;
  last_tested_at: string | null;
  last_status: string | null;
  last_error: string | null;
  last_error_kind: string | null;
  created_at: string;
  updated_at: string;
}

export interface ProviderStatus {
  id: ProviderId;
  name: string;
  tagline: string;
  requiresKey: boolean;
  keyHint: string;
  enabled: boolean;
  available: boolean;
  hasKey: boolean;
  model: string;
  baseUrl: string;
  isDefault: boolean;
  lastTestedAt: string | null;
  lastStatus: string | null;
  lastError: string | null;
  lastErrorKind: string | null;
  status: "ready" | "configured" | "disabled" | "not_configured" | "error";
}

function isExternal(provider: ProviderId): provider is ExternalProviderId {
  return provider !== "local";
}

async function getRow(userId: string, provider: ProviderId): Promise<ProviderRow | undefined> {
  const db = await ensureMigrated();
  return db.get<ProviderRow>(
    "SELECT id, user_id, provider, enabled, api_key_encrypted, model, base_url, last_tested_at, last_status, last_error, last_error_kind, created_at, updated_at FROM providers WHERE user_id = ? AND provider = ?",
    [userId, provider],
  );
}

export async function listProviderStatuses(userId: string): Promise<{ defaultProvider: string; providers: ProviderStatus[] }> {
  const db = await ensureMigrated();
  const settings = await getUserSettings(userId);
  const rows = await db.all<ProviderRow>(
    "SELECT id, user_id, provider, enabled, api_key_encrypted, model, base_url, last_tested_at, last_status, last_error, last_error_kind, created_at, updated_at FROM providers WHERE user_id = ?",
    [userId],
  );
  const byProvider = new Map(rows.map((row) => [row.provider, row]));
  const providers = PROVIDER_IDS.map((id): ProviderStatus => {
    const meta = PROVIDER_META[id];
    if (id === "local") {
      return {
        id,
        name: meta.name,
        tagline: meta.tagline,
        requiresKey: false,
        keyHint: "",
        enabled: true,
        // O motor local está sempre disponível, independente do provedor padrão.
        available: true,
        hasKey: false,
        model: meta.defaultModel,
        baseUrl: "",
        isDefault: settings.defaultProvider === "local",
        lastTestedAt: null,
        lastStatus: "ready",
        lastError: null,
        lastErrorKind: null,
        status: "ready",
      };
    }
    const row = byProvider.get(id);
    const hasKey = Boolean(row?.api_key_encrypted);
    const enabled = Boolean(row?.enabled) && hasKey;
    const lastErrorKind = row?.last_error_kind ?? null;
    // Falha de configuração recente (chave/modelo) bloqueia a seleção automática até
    // novo teste bem-sucedido ou troca de chave/modelo. Falhas temporárias não bloqueiam.
    const configurationBroken = enabled && row?.last_status === "error" && isConfigurationErrorKind(lastErrorKind);
    return {
      id,
      name: meta.name,
      tagline: meta.tagline,
      requiresKey: true,
      keyHint: meta.keyHint,
      enabled: Boolean(row?.enabled),
      available: enabled && !configurationBroken,
      hasKey,
      model: row?.model || meta.defaultModel,
      baseUrl: row?.base_url || meta.defaultBaseUrl,
      isDefault: settings.defaultProvider === id,
      lastTestedAt: row?.last_tested_at ?? null,
      lastStatus: row?.last_status ?? null,
      lastError: row?.last_error ?? null,
      lastErrorKind,
      status: enabled ? (configurationBroken ? "error" : "configured") : hasKey ? "disabled" : "not_configured",
    };
  });
  return { defaultProvider: settings.defaultProvider, providers };
}

export async function getProviderStatus(userId: string, providerId: ProviderId): Promise<ProviderStatus> {
  const { providers } = await listProviderStatuses(userId);
  const found = providers.find((p) => p.id === providerId);
  if (!found) throw badRequest("Provedor inválido.");
  return found;
}

export async function updateProvider(userId: string, providerId: ProviderId, input: Record<string, unknown>): Promise<ProviderStatus> {
  if (providerId === "local") throw badRequest("O motor local é sempre ativo e não precisa de configuração.");
  const db = await ensureMigrated();
  const meta = PROVIDER_META[providerId];
  const existing = await getRow(userId, providerId);
  let encrypted = existing?.api_key_encrypted ?? null;
  let keyChanged = false;

  if (input.clearKey === true) {
    encrypted = null;
    keyChanged = true;
  } else if (typeof input.apiKey === "string" && input.apiKey.trim()) {
    const key = input.apiKey.trim();
    if (key.length < 8 || key.length > 500) throw badRequest("A chave de API deve ter entre 8 e 500 caracteres.");
    encrypted = await encryptSecret(key);
    keyChanged = true;
  } else if (input.apiKey !== undefined && input.apiKey !== null && input.apiKey !== "") {
    throw badRequest("Chave de API inválida.");
  }

  const modelInput = input.model !== undefined ? optionalString(input.model, "model", { max: 120 }) : existing?.model ?? meta.defaultModel;
  const model = modelInput || meta.defaultModel;
  const enabled = input.enabled !== undefined ? Boolean(input.enabled) : Boolean(existing?.enabled);
  if (enabled && !encrypted) throw badRequest("Informe uma chave de API antes de ativar este provedor.");
  // Valida antes de gravar: uma requisição inválida não pode alterar o provedor parcialmente.
  if (input.isDefault === true && (!enabled || !encrypted)) throw badRequest("Ative o provedor e configure uma chave antes de torná-lo padrão.");
  if (input.baseUrl !== undefined && input.baseUrl !== meta.defaultBaseUrl) {
    throw badRequest("A URL base é fixa por segurança. Use o endpoint oficial do provedor.");
  }

  const now = nowIso();
  const resetTest = keyChanged || model !== (existing?.model ?? meta.defaultModel);
  await db.run(
    `INSERT INTO providers (id, user_id, provider, enabled, api_key_encrypted, model, base_url, last_tested_at, last_status, last_error, last_error_kind, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, NULL, NULL, NULL, NULL, ?, ?)
     ON CONFLICT(user_id, provider) DO UPDATE SET
       enabled = excluded.enabled,
       api_key_encrypted = excluded.api_key_encrypted,
       model = excluded.model,
       base_url = excluded.base_url,
       last_tested_at = CASE WHEN ? = 1 THEN NULL ELSE providers.last_tested_at END,
       last_status = CASE WHEN ? = 1 THEN NULL ELSE providers.last_status END,
       last_error = CASE WHEN ? = 1 THEN NULL ELSE providers.last_error END,
       last_error_kind = CASE WHEN ? = 1 THEN NULL ELSE providers.last_error_kind END,
       updated_at = excluded.updated_at`,
    [crypto.randomUUID(), userId, providerId, enabled && Boolean(encrypted), encrypted, model, meta.defaultBaseUrl, now, now, resetTest ? 1 : 0, resetTest ? 1 : 0, resetTest ? 1 : 0, resetTest ? 1 : 0],
  );

  if (!enabled) {
    // Um provedor desativado não pode continuar como padrão.
    await db.run("UPDATE user_settings SET default_provider = 'auto', updated_at = ? WHERE user_id = ? AND default_provider = ?", [now, userId, providerId]);
  }
  if (input.isDefault === true) {
    await db.run("UPDATE user_settings SET default_provider = ?, updated_at = ? WHERE user_id = ?", [providerId, now, userId]);
  } else if (input.isDefault === false) {
    await db.run("UPDATE user_settings SET default_provider = 'auto', updated_at = ? WHERE user_id = ? AND default_provider = ?", [now, userId, providerId]);
  }
  return getProviderStatus(userId, providerId);
}

export async function testProvider(userId: string, providerId: ProviderId): Promise<{ ok: boolean; message: string; latencyMs: number; model: string; errorKind?: ProviderErrorKind }> {
  const meta = PROVIDER_META[providerId];
  if (providerId === "local") {
    return { ok: true, message: "Motor local disponível: ferramentas determinísticas e nove agentes operacionais.", latencyMs: 0, model: meta.defaultModel };
  }
  const row = await getRow(userId, providerId);
  if (!row?.api_key_encrypted) throw badRequest("Configure uma chave de API antes de testar este provedor.");
  let apiKey: string;
  try {
    apiKey = await decryptSecret(row.api_key_encrypted);
  } catch {
    throw new Error("ENCRYPTION_KEY_MISSING");
  }
  const model = row.model || meta.defaultModel;
  const baseUrl = meta.defaultBaseUrl;
  const result = await testExternalProviderConnection(providerId, { apiKey, model, baseUrl });
  await updateProviderHealth(userId, providerId, {
    ok: result.ok,
    error: result.ok ? null : result.message.slice(0, 500),
    errorKind: result.ok ? null : result.errorKind ?? null,
  });
  return { ok: result.ok, message: result.message, latencyMs: result.latencyMs, model, errorKind: result.errorKind };
}

/** Persiste a saúde observada do provedor (teste manual ou execução real do chat). */
export async function updateProviderHealth(
  userId: string,
  providerId: ExternalProviderId,
  input: { ok: boolean; error?: string | null; errorKind?: string | null },
): Promise<void> {
  const db = await ensureMigrated();
  const now = nowIso();
  await db.run(
    "UPDATE providers SET last_tested_at = ?, last_status = ?, last_error = ?, last_error_kind = ?, updated_at = ? WHERE user_id = ? AND provider = ?",
    [
      now,
      input.ok ? "ok" : "error",
      input.ok ? null : (input.error ?? "Falha ao chamar o provedor.").slice(0, 500),
      input.ok ? null : (input.errorKind ?? null),
      now,
      userId,
      providerId,
    ],
  );
}

export interface ResolvedProvider {
  requested: string;
  provider: ExternalProviderId | "local";
  reason: string;
}

/** Decides which engine handles free-form conversation. Never throws for missing config. */
export async function resolveProvider(userId: string, requested?: string | null): Promise<ResolvedProvider> {
  const choice = requested && requested !== "auto" ? oneOf(requested, PROVIDER_IDS, "provider") : undefined;
  if (choice) {
    if (choice === "local") return { requested: choice, provider: "local", reason: "Seleção explícita do motor local." };
    const row = await getRow(userId, choice);
    if (row?.enabled && row.api_key_encrypted && !(row.last_status === "error" && isConfigurationErrorKind(row.last_error_kind))) {
      return { requested: choice, provider: choice, reason: "Provedor selecionado e configurado." };
    }
    return { requested: choice, provider: "local", reason: `O provedor ${PROVIDER_META[choice].name} não está disponível. Usando o motor local.` };
  }
  const settings = await getUserSettings(userId);
  if (settings.defaultProvider === "local" || settings.defaultProvider === "auto") {
    return { requested: requested ?? "auto", provider: "local", reason: settings.defaultProvider === "auto" ? "Modo automático com motor local." : "Motor local definido como padrão." };
  }
  const preferred = settings.defaultProvider as ProviderId;
  if (isExternal(preferred)) {
    const row = await getRow(userId, preferred);
    if (row?.enabled && row.api_key_encrypted && !(row.last_status === "error" && isConfigurationErrorKind(row.last_error_kind))) {
      return { requested: requested ?? "auto", provider: preferred, reason: "Provedor padrão das configurações." };
    }
    return { requested: requested ?? "auto", provider: "local", reason: `O provedor padrão ${PROVIDER_META[preferred].name} não está disponível. Usando o motor local.` };
  }
  return { requested: requested ?? "auto", provider: "local", reason: "Motor local." };
}

export interface ConversationalResult {
  provider: "local" | ExternalProviderId;
  text: string;
  model: string;
  notice?: string;
  fallbackFrom?: string;
  totalTokens?: number;
}

export async function generateWithExternal(
  userId: string,
  provider: ExternalProviderId,
  input: { system: string; turns: ChatTurn[]; signal?: AbortSignal },
): Promise<ExternalReply> {
  const row = await getRow(userId, provider);
  if (!row?.api_key_encrypted || !row.enabled) throw new ProviderRequestError("Provedor não configurado ou desativado.");
  let apiKey: string;
  try {
    apiKey = await decryptSecret(row.api_key_encrypted);
  } catch {
    throw new ProviderRequestError("Não foi possível ler a chave criptografada. Verifique ORVYX_ENCRYPTION_KEY no servidor.");
  }
  return callExternalProvider(provider, { apiKey, model: row.model || PROVIDER_META[provider].defaultModel, baseUrl: PROVIDER_META[provider].defaultBaseUrl }, input);
}

export { PROVIDER_IDS };
export type { ProviderId, ExternalProviderId };
