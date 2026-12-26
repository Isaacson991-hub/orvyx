/** HTTP clients for optional external providers. Keys stay on the server. */

export type ExternalProviderId = "gemini" | "groq" | "openrouter";

export interface ChatTurn {
  role: "user" | "assistant";
  content: string;
}

export interface ExternalReply {
  text: string;
  model: string;
  totalTokens?: number;
}

/** Classes de falha usadas pelo Smart Router e exibidas ao usuário. */
export type ProviderErrorKind =
  | "auth"
  | "permission"
  | "not_found"
  | "rate_limit"
  | "unavailable"
  | "timeout"
  | "network"
  | "aborted"
  | "empty_response"
  | "invalid_request"
  | "unknown";

export class ProviderRequestError extends Error {
  kind: ProviderErrorKind;
  status?: number;

  constructor(message: string, kind: ProviderErrorKind = "unknown", status?: number) {
    super(message);
    this.name = "ProviderRequestError";
    this.kind = kind;
    this.status = status;
  }
}

interface RawResponse {
  response: Response;
  text: string;
}

/**
 * Faz a requisição e lê o corpo inteiro dentro do mesmo tempo limite.
 * O temporizador só é encerrado depois que o corpo termina de chegar; assim
 * uma conexão que envia cabeçalhos e para no meio do corpo não trava o chat.
 */
async function requestWithTimeout(url: string, init: RequestInit, timeoutMs: number, outerSignal?: AbortSignal): Promise<RawResponse> {
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);
  const onAbort = () => controller.abort();
  if (outerSignal) {
    if (outerSignal.aborted) controller.abort();
    else outerSignal.addEventListener("abort", onAbort, { once: true });
  }
  const timeoutLabel = timeoutMs >= 1000 ? `${Math.round(timeoutMs / 1000)}s` : `${timeoutMs} ms`;
  try {
    const response = await fetch(url, { ...init, signal: controller.signal, cache: "no-store" });
    const text = await response.text();
    return { response, text };
  } catch (error) {
    if (timedOut) {
      throw new ProviderRequestError(`Tempo limite de ${timeoutLabel} excedido ao chamar o provedor.`, "timeout");
    }
    if (outerSignal?.aborted) throw new ProviderRequestError("Requisição cancelada pelo usuário.", "aborted");
    if (error instanceof Error && error.name === "AbortError") {
      throw new ProviderRequestError(`Tempo limite de ${timeoutLabel} excedido ao chamar o provedor.`, "timeout");
    }
    throw new ProviderRequestError("Não foi possível conectar ao provedor externo.", "network");
  } finally {
    clearTimeout(timer);
    if (outerSignal) outerSignal.removeEventListener("abort", onAbort);
  }
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

function sanitizeUpstream(raw: unknown): string {
  if (typeof raw !== "string") return "";
  // Remove anything that looks like a bearer token or Google key before display.
  return raw
    .replace(/key=[^&\s"']+/gi, "key=***")
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, "Bearer ***")
    .replace(/AIza[0-9A-Za-z_-]{10,}/g, "***")
    .replace(/gsk_[0-9A-Za-z]{10,}/g, "***")
    .replace(/sk-or-[0-9A-Za-z-]{10,}/g, "***")
    .slice(0, 300);
}

function errorFromResponse(response: Response, bodyText: string): ProviderRequestError {
  const data = parseJson(bodyText) as { error?: { message?: string; status?: string; details?: { reason?: string }[] } | string; message?: string } | null;
  const rawDetail = data ? (typeof data.error === "string" ? data.error : data.error?.message || data.message || "") : "";
  const rawReason = data && typeof data.error === "object" && data.error ? [data.error.status, ...(data.error.details ?? []).map((d) => d.reason)].filter(Boolean).join(" ") : "";
  const safe = sanitizeUpstream(rawDetail);
  const status = response.status;
  const apiKeyInvalid = /api_key_invalid|api key not valid|api key expired|invalid api key/i.test(`${rawDetail} ${rawReason}`);
  const permissionDenied = /PERMISSION_DENIED/i.test(`${rawReason} ${rawDetail}`);
  const modelMissing = /model_not_found|model not found|does not exist|decommissioned|no such model|unknown model|model.*not available|not a valid model|invalid model/i.test(`${rawReason} ${rawDetail}`);
  let kind: ProviderErrorKind;
  let hint: string;
  if (status === 401 || (status === 400 && apiKeyInvalid)) {
    kind = "auth";
    hint = "Chave inválida ou não autorizada.";
  } else if (status === 403 || permissionDenied) {
    kind = "permission";
    hint = "Chave sem permissão para este recurso.";
  } else if (status === 404 || modelMissing) {
    kind = "not_found";
    hint = "Modelo ou endpoint não encontrado.";
  } else if (status === 429) {
    kind = "rate_limit";
    hint = "Limite de uso ou cota atingido.";
  } else if (status === 408 || status === 504) {
    kind = "timeout";
    hint = "O provedor demorou demais para responder.";
  } else if (status >= 500) {
    kind = "unavailable";
    hint = "O provedor está indisponível no momento.";
  } else if (status === 400 || status === 422) {
    kind = "invalid_request";
    hint = "A requisição foi recusada.";
  } else {
    kind = "invalid_request";
    hint = "A requisição foi recusada.";
  }
  return new ProviderRequestError(`${hint} (HTTP ${status})${safe ? `: ${safe}` : ""}`, kind, status);
}

const DEFAULT_SYSTEM_PROMPT = [
  "Você é a ORVYX, uma plataforma de inteligência artificial autônoma e modular.",
  "Responda em português do Brasil, de forma clara, direta e honesta.",
  "Nesta chamada você produz apenas texto conversacional. Ferramentas, memória, projetos e Fios de Intenção são executados pelo motor local da ORVYX e não estão disponíveis para você agora.",
  "Nunca afirme ter executado ações, acessado arquivos, navegado na internet ou consultado sistemas externos.",
  "Se não souber algo, diga que não sabe. Não invente fontes.",
].join(" ");

const DEFAULT_TIMEOUT_MS: Record<ExternalProviderId, number> = {
  gemini: 25_000,
  groq: 15_000,
  openrouter: 20_000,
};

interface GeminiPart {
  text?: string;
  thought?: boolean;
}

async function callGemini(
  config: { apiKey: string; model: string; baseUrl: string },
  input: { turns: ChatTurn[]; signal?: AbortSignal },
  system: string,
  timeoutMs: number,
): Promise<ExternalReply> {
  // Aceita tanto "gemini-x" quanto "models/gemini-x", igual ao teste de conexão.
  const modelSlug = config.model.replace(/^models\//, "");
  const url = `${config.baseUrl.replace(/\/$/, "")}/models/${encodeURIComponent(modelSlug)}:generateContent?key=${encodeURIComponent(config.apiKey)}`;
  // Gemini 2.5 Flash liga "thinking" por padrão. Isso aumenta muito a latência e pode
  // consumir todo o orçamento de saída, devolvendo texto vazio. Desligamos o modo
  // de raciocínio quando o modelo permite.
  const disablesThinking = /gemini-2\.5-flash/i.test(config.model);
  const buildBody = (withThinkingDisabled: boolean): string =>
    JSON.stringify({
      systemInstruction: { parts: [{ text: system }] },
      contents: input.turns.map((turn) => ({ role: turn.role === "assistant" ? "model" : "user", parts: [{ text: turn.content }] })),
      generationConfig: {
        temperature: 0.4,
        maxOutputTokens: 2048,
        ...(withThinkingDisabled ? { thinkingConfig: { thinkingBudget: 0 } } : {}),
      },
    });

  let result = await requestWithTimeout(
    url,
    { method: "POST", headers: { "Content-Type": "application/json" }, body: buildBody(disablesThinking) },
    timeoutMs,
    input.signal,
  );
  // Se o provedor não aceitar thinkingConfig para este modelo, repete uma única vez sem o campo.
  if (!result.response.ok && result.response.status === 400 && disablesThinking && /thinking/i.test(result.text)) {
    result = await requestWithTimeout(
      url,
      { method: "POST", headers: { "Content-Type": "application/json" }, body: buildBody(false) },
      timeoutMs,
      input.signal,
    );
  }
  if (!result.response.ok) throw errorFromResponse(result.response, result.text);
  const data = parseJson(result.text) as {
    candidates?: { content?: { parts?: GeminiPart[] }; finishReason?: string }[];
    usageMetadata?: { totalTokenCount?: number };
    promptFeedback?: { blockReason?: string };
  } | null;
  if (!data) throw new ProviderRequestError("O provedor retornou uma resposta inválida.", "unknown");
  const candidate = data.candidates?.[0];
  const rawParts = candidate?.content?.parts ?? [];
  const text = rawParts
    .filter((part) => part && part.thought !== true)
    .map((part) => part.text ?? "")
    .join("")
    .trim();
  if (!text) {
    if (data.promptFeedback?.blockReason) {
      throw new ProviderRequestError(`Resposta bloqueada pelo provedor (${data.promptFeedback.blockReason}).`, "empty_response");
    }
    const finishReason = candidate?.finishReason;
    if (rawParts.some((part) => part.thought === true)) {
      throw new ProviderRequestError("O provedor retornou apenas raciocínio interno, sem texto utilizável.", "empty_response");
    }
    if (finishReason && !["STOP", "MAX_TOKENS"].includes(finishReason)) {
      throw new ProviderRequestError(`Resposta bloqueada ou interrompida pelo provedor (${finishReason}).`, "empty_response");
    }
    if (finishReason === "MAX_TOKENS") {
      throw new ProviderRequestError("O provedor atingiu o limite de tokens antes de produzir texto utilizável.", "empty_response");
    }
    throw new ProviderRequestError("O provedor não retornou texto.", "empty_response");
  }
  return { text, model: config.model, totalTokens: data.usageMetadata?.totalTokenCount };
}

export async function callExternalProvider(
  provider: ExternalProviderId,
  config: { apiKey: string; model: string; baseUrl: string },
  input: { system: string; turns: ChatTurn[]; signal?: AbortSignal; timeoutMs?: number },
): Promise<ExternalReply> {
  const timeoutMs = input.timeoutMs ?? DEFAULT_TIMEOUT_MS[provider];
  const system = `${DEFAULT_SYSTEM_PROMPT}\n\n${input.system}`.trim();

  if (provider === "gemini") {
    return callGemini(config, input, system, timeoutMs);
  }

  // Groq and OpenRouter share the OpenAI-compatible chat completions shape.
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    Authorization: `Bearer ${config.apiKey}`,
  };
  if (provider === "openrouter") {
    headers["HTTP-Referer"] = process.env.ORVYX_APP_ORIGIN || "https://orvyx-b20gfr.freebuff.site";
    headers["X-Title"] = "ORVYX";
  }
  const tokenLimitField = provider === "groq" ? { max_completion_tokens: 2048 } : { max_tokens: 2048 };
  const result = await requestWithTimeout(
    `${config.baseUrl.replace(/\/$/, "")}/chat/completions`,
    {
      method: "POST",
      headers,
      body: JSON.stringify({
        model: config.model,
        messages: [{ role: "system", content: system }, ...input.turns.map((turn) => ({ role: turn.role, content: turn.content }))],
        temperature: 0.4,
        ...tokenLimitField,
      }),
    },
    timeoutMs,
    input.signal,
  );
  if (!result.response.ok) throw errorFromResponse(result.response, result.text);
  const data = parseJson(result.text) as {
    choices?: { message?: { content?: string | null; reasoning?: string | null; reasoning_content?: string | null } }[];
    usage?: { total_tokens?: number };
  } | null;
  if (!data) throw new ProviderRequestError("O provedor retornou uma resposta inválida.", "unknown");
  const message = data.choices?.[0]?.message;
  const text = (message?.content ?? "").trim();
  if (!text) {
    if (message?.reasoning || message?.reasoning_content) {
      throw new ProviderRequestError("O provedor retornou apenas raciocínio interno, sem texto utilizável.", "empty_response");
    }
    throw new ProviderRequestError("O provedor não retornou texto.", "empty_response");
  }
  return { text, model: config.model, totalTokens: data.usage?.total_tokens };
}

export async function testExternalProviderConnection(
  provider: ExternalProviderId,
  config: { apiKey: string; model: string; baseUrl: string },
  timeoutMs = 12_000,
): Promise<{ ok: boolean; message: string; latencyMs: number; availableModels?: string[]; errorKind?: ProviderErrorKind }> {
  const started = Date.now();
  const modelSlug = config.model.replace(/^models\//, "");
  const prompt = "Responda apenas: OK";
  try {
    if (provider === "gemini") {
      const disablesThinking = /gemini-2\.5-flash/i.test(config.model);
      const buildBody = (withThinkingDisabled: boolean): string =>
        JSON.stringify({
          contents: [{ role: "user", parts: [{ text: prompt }] }],
          generationConfig: {
            temperature: 0,
            // Orçamento suficiente para modelos que gastam tokens em raciocínio antes do texto.
            maxOutputTokens: 256,
            ...(withThinkingDisabled ? { thinkingConfig: { thinkingBudget: 0 } } : {}),
          },
        });
      const url = `${config.baseUrl.replace(/\/$/, "")}/models/${encodeURIComponent(modelSlug)}:generateContent?key=${encodeURIComponent(config.apiKey)}`;
      let result = await requestWithTimeout(
        url,
        { method: "POST", headers: { "Content-Type": "application/json" }, body: buildBody(disablesThinking) },
        timeoutMs,
      );
      if (!result.response.ok && result.response.status === 400 && disablesThinking && /thinking/i.test(result.text)) {
        result = await requestWithTimeout(
          url,
          { method: "POST", headers: { "Content-Type": "application/json" }, body: buildBody(false) },
          timeoutMs,
        );
      }
      if (!result.response.ok) {
        const error = errorFromResponse(result.response, result.text);
        return { ok: false, message: error.message, latencyMs: Date.now() - started, errorKind: error.kind };
      }
      const data = parseJson(result.text) as {
        candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] } }[];
      } | null;
      const rawParts = data?.candidates?.[0]?.content?.parts ?? [];
      const text = rawParts
        .filter((part) => part && part.thought !== true)
        .map((part) => part.text ?? "")
        .join("")
        .trim();
      if (!text) {
        return { ok: false, message: "O provedor respondeu sem texto utilizável (geração mínima falhou).", latencyMs: Date.now() - started, errorKind: "empty_response" };
      }
      return {
        ok: true,
        message: `Conexão e geração mínima bem-sucedidas (HTTP ${result.response.status}). Resposta: "${text.slice(0, 80)}".`,
        latencyMs: Date.now() - started,
      };
    }

    // Groq e OpenRouter compartilham o formato compatível com OpenAI.
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      Authorization: `Bearer ${config.apiKey}`,
    };
    if (provider === "openrouter") headers["X-Title"] = "ORVYX";
    // 256 tokens cobrem o raciocínio interno de modelos como openai/gpt-oss-120b
    // antes do texto "OK"; 16 tokens davam falso negativo de resposta vazia.
    const tokenLimitField = provider === "groq" ? { max_completion_tokens: 256 } : { max_tokens: 256 };
    const result = await requestWithTimeout(
      `${config.baseUrl.replace(/\/$/, "")}/chat/completions`,
      {
        method: "POST",
        headers,
        body: JSON.stringify({
          model: config.model,
          messages: [{ role: "user", content: prompt }],
          temperature: 0,
          ...tokenLimitField,
        }),
      },
      timeoutMs,
    );
    if (!result.response.ok) {
      const error = errorFromResponse(result.response, result.text);
      return { ok: false, message: error.message, latencyMs: Date.now() - started, errorKind: error.kind };
    }
    const data = parseJson(result.text) as { choices?: { message?: { content?: string | null } }[] } | null;
    const text = (data?.choices?.[0]?.message?.content ?? "").trim();
    if (!text) {
      return { ok: false, message: "O provedor respondeu sem texto utilizável (geração mínima falhou).", latencyMs: Date.now() - started, errorKind: "empty_response" };
    }
    return {
      ok: true,
      message: `Conexão e geração mínima bem-sucedidas (HTTP ${result.response.status}). Resposta: "${text.slice(0, 80)}".`,
      latencyMs: Date.now() - started,
    };
  } catch (error) {
    return {
      ok: false,
      message: error instanceof Error ? error.message : "Falha ao testar o provedor.",
      latencyMs: Date.now() - started,
      errorKind: error instanceof ProviderRequestError ? error.kind : "unknown",
    };
  }
}
