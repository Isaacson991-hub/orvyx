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

export class ProviderRequestError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ProviderRequestError";
  }
}

async function fetchWithTimeout(url: string, init: RequestInit, timeoutMs: number, outerSignal?: AbortSignal): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const onAbort = () => controller.abort();
  if (outerSignal) {
    if (outerSignal.aborted) controller.abort();
    else outerSignal.addEventListener("abort", onAbort, { once: true });
  }
  try {
    return await fetch(url, { ...init, signal: controller.signal, cache: "no-store" });
  } catch (error) {
    if (outerSignal?.aborted) throw new ProviderRequestError("Requisição cancelada pelo usuário.");
    if (error instanceof Error && error.name === "AbortError") {
      throw new ProviderRequestError(`Tempo limite de ${Math.round(timeoutMs / 1000)}s excedido ao chamar o provedor.`);
    }
    throw new ProviderRequestError("Não foi possível conectar ao provedor externo.");
  } finally {
    clearTimeout(timer);
    if (outerSignal) outerSignal.removeEventListener("abort", onAbort);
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

async function errorFromResponse(response: Response): Promise<ProviderRequestError> {
  let detail = "";
  try {
    const data = (await response.json()) as { error?: { message?: string } | string; message?: string };
    detail = typeof data.error === "string" ? data.error : data.error?.message || data.message || "";
  } catch {
    // body is not JSON
  }
  const safe = sanitizeUpstream(detail);
  const hint =
    response.status === 401 || response.status === 403
      ? "Chave inválida ou sem permissão."
      : response.status === 404
        ? "Modelo ou endpoint não encontrado."
        : response.status === 429
          ? "Limite de uso ou cota atingido."
          : response.status >= 500
            ? "O provedor está indisponível no momento."
            : "A requisição foi recusada.";
  return new ProviderRequestError(`${hint} (HTTP ${response.status})${safe ? `: ${safe}` : ""}`);
}

const DEFAULT_SYSTEM_PROMPT = [
  "Você é a ORVYX, uma plataforma de inteligência artificial autônoma e modular.",
  "Responda em português do Brasil, de forma clara, direta e honesta.",
  "Nesta chamada você produz apenas texto conversacional. Ferramentas, memória, projetos e Fios de Intenção são executados pelo motor local da ORVYX e não estão disponíveis para você agora.",
  "Nunca afirme ter executado ações, acessado arquivos, navegado na internet ou consultado sistemas externos.",
  "Se não souber algo, diga que não sabe. Não invente fontes.",
].join(" ");

export async function callExternalProvider(
  provider: ExternalProviderId,
  config: { apiKey: string; model: string; baseUrl: string },
  input: { system: string; turns: ChatTurn[]; signal?: AbortSignal; timeoutMs?: number },
): Promise<ExternalReply> {
  const timeoutMs = input.timeoutMs ?? 25_000;
  const system = `${DEFAULT_SYSTEM_PROMPT}\n\n${input.system}`.trim();

  if (provider === "gemini") {
    const url = `${config.baseUrl.replace(/\/$/, "")}/models/${encodeURIComponent(config.model)}:generateContent?key=${encodeURIComponent(config.apiKey)}`;
    const response = await fetchWithTimeout(
      url,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: system }] },
          contents: input.turns.map((turn) => ({ role: turn.role === "assistant" ? "model" : "user", parts: [{ text: turn.content }] })),
          generationConfig: { temperature: 0.4, maxOutputTokens: 1200 },
        }),
      },
      timeoutMs,
      input.signal,
    );
    if (!response.ok) throw await errorFromResponse(response);
    const data = (await response.json()) as {
      candidates?: { content?: { parts?: { text?: string }[] }; finishReason?: string }[];
      usageMetadata?: { totalTokenCount?: number };
      promptFeedback?: { blockReason?: string };
    };
    const text = (data.candidates?.[0]?.content?.parts ?? []).map((part) => part.text ?? "").join("").trim();
    if (!text) {
      throw new ProviderRequestError(
        data.promptFeedback?.blockReason
          ? `Resposta bloqueada pelo provedor (${data.promptFeedback.blockReason}).`
          : "O provedor não retornou texto.",
      );
    }
    return { text, model: config.model, totalTokens: data.usageMetadata?.totalTokenCount };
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
  const response = await fetchWithTimeout(
    `${config.baseUrl.replace(/\/$/, "")}/chat/completions`,
    {
      method: "POST",
      headers,
      body: JSON.stringify({
        model: config.model,
        messages: [{ role: "system", content: system }, ...input.turns.map((turn) => ({ role: turn.role, content: turn.content }))],
        temperature: 0.4,
        max_tokens: 1200,
      }),
    },
    timeoutMs,
    input.signal,
  );
  if (!response.ok) throw await errorFromResponse(response);
  const data = (await response.json()) as {
    choices?: { message?: { content?: string | null } }[];
    usage?: { total_tokens?: number };
  };
  const text = (data.choices?.[0]?.message?.content ?? "").trim();
  if (!text) throw new ProviderRequestError("O provedor não retornou texto.");
  return { text, model: config.model, totalTokens: data.usage?.total_tokens };
}

export async function testExternalProviderConnection(
  provider: ExternalProviderId,
  config: { apiKey: string; model: string; baseUrl: string },
  timeoutMs = 12_000,
): Promise<{ ok: boolean; message: string; latencyMs: number; availableModels?: string[] }> {
  const started = Date.now();
  try {
    let url: string;
    const headers: Record<string, string> = {};
    if (provider === "gemini") {
      url = `${config.baseUrl.replace(/\/$/, "")}/models?key=${encodeURIComponent(config.apiKey)}`;
    } else {
      url = `${config.baseUrl.replace(/\/$/, "")}/models`;
      headers.Authorization = `Bearer ${config.apiKey}`;
      if (provider === "openrouter") headers["X-Title"] = "ORVYX";
    }
    const response = await fetchWithTimeout(url, { method: "GET", headers }, timeoutMs);
    if (!response.ok) {
      const error = await errorFromResponse(response);
      return { ok: false, message: error.message, latencyMs: Date.now() - started };
    }
    let models: string[] = [];
    try {
      const data = (await response.json()) as { data?: { id?: string; name?: string }[]; models?: { id?: string; name?: string }[] };
      const rawModels = data.data ?? data.models ?? [];
      models = rawModels
        .map((item) => String(item.id ?? item.name ?? "").replace(/^models\//, ""))
        .filter(Boolean)
        .slice(0, 12);
    } catch {
      models = [];
    }
    return {
      ok: true,
      message: `Conexão bem-sucedida (HTTP ${response.status}).${models.length ? ` Exemplos de modelos: ${models.slice(0, 5).join(", ")}.` : ""}`,
      latencyMs: Date.now() - started,
      availableModels: models,
    };
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : "Falha ao testar o provedor.", latencyMs: Date.now() - started };
  }
}
