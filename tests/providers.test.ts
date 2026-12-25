import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { decryptSecret, encryptSecret } from "@/lib/crypto";
import { getUserSettings, updateUserSettings } from "@/lib/settings";
import { listProviderStatuses, resolveProvider, testProvider, updateProvider, PROVIDER_META } from "@/providers/service";
import { processWithEngine } from "@/core/engine";
import { ensureMigrated } from "@/database";
import { makeUser, resetDb } from "./helpers";

const GEMINI_KEY = "AIzaSyTESTKEY-0123456789abcdef";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

describe("provedores externos opcionais e criptografia", () => {
  let user: { id: string };

  beforeAll(async () => {
    await resetDb();
    user = await makeUser("prov");
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("criptografa e descriptografa com AES-256-GCM e usa IV aleatório", async () => {
    const a = await encryptSecret("segredo-123");
    const b = await encryptSecret("segredo-123");
    expect(a).toMatch(/^v1\./);
    expect(a).not.toBe(b);
    expect(a).not.toContain("segredo-123");
    expect(await decryptSecret(a)).toBe("segredo-123");
    expect(await decryptSecret(b)).toBe("segredo-123");
    await expect(decryptSecret("v1.invalido.invalido")).rejects.toBeTruthy();
    const tampered = `${a.slice(0, -2)}${a.endsWith("AA") ? "BB" : "AA"}`;
    await expect(decryptSecret(tampered)).rejects.toBeTruthy();
  });

  it("salva chave criptografada, nunca a devolve e mantém o motor local como padrão automático", async () => {
    const initial = await listProviderStatuses(user.id);
    expect(initial.defaultProvider).toBe("auto");
    expect(initial.providers).toHaveLength(4);
    expect(initial.providers.find((p) => p.id === "local")).toMatchObject({ enabled: true, available: true, status: "ready" });
    expect(initial.providers.find((p) => p.id === "gemini")).toMatchObject({ enabled: false, hasKey: false, status: "not_configured" });
    expect(await resolveProvider(user.id, "auto")).toMatchObject({ provider: "local" });
    expect(await resolveProvider(user.id, "gemini")).toMatchObject({ provider: "local" });

    const status = await updateProvider(user.id, "gemini", { apiKey: GEMINI_KEY, enabled: true, model: "gemini-2.5-flash" });
    expect(status).toMatchObject({ id: "gemini", enabled: true, available: true, hasKey: true, model: "gemini-2.5-flash", status: "configured" });
    expect(JSON.stringify(await listProviderStatuses(user.id))).not.toContain(GEMINI_KEY);
    const row = await (await ensureMigrated()).get<{ api_key_encrypted: string }>("SELECT api_key_encrypted FROM providers WHERE user_id = ? AND provider = 'gemini'", [user.id]);
    expect(row?.api_key_encrypted).toMatch(/^v1\./);
    expect(row?.api_key_encrypted).not.toContain(GEMINI_KEY);
    expect(await decryptSecret(row!.api_key_encrypted)).toBe(GEMINI_KEY);

    // Provedor ativo não vira padrão sozinho; "automático" continua no motor local.
    expect(await resolveProvider(user.id, "auto")).toMatchObject({ provider: "local" });
    expect(await resolveProvider(user.id, "gemini")).toMatchObject({ provider: "gemini" });
    // URL base é fixa por segurança.
    await expect(updateProvider(user.id, "gemini", { baseUrl: "https://evil.example.com" })).rejects.toMatchObject({ status: 400 });
    // Desativar com chave presente não apaga a chave.
    const disabled = await updateProvider(user.id, "gemini", { enabled: false });
    expect(disabled).toMatchObject({ enabled: false, available: false, hasKey: true, status: "disabled" });
    await expect(updateProvider(user.id, "gemini", { isDefault: true })).rejects.toMatchObject({ status: 400 });
    // Chave curta é recusada.
    await expect(updateProvider(user.id, "gemini", { apiKey: "curta" })).rejects.toMatchObject({ status: 400 });
    await expect(updateProvider(user.id, "local", { enabled: true })).rejects.toMatchObject({ status: 400 });
    await updateProvider(user.id, "gemini", { enabled: true });
  });

  it("testa conexão com fetch simulado e persiste o resultado", async () => {
    const fetchMock = vi.fn(async () => jsonResponse({ models: [{ name: "models/gemini-2.5-flash" }, { name: "models/gemini-2.5-pro" }] }));
    vi.stubGlobal("fetch", fetchMock);
    const result = await testProvider(user.id, "gemini");
    expect(result.ok).toBe(true);
    expect(result.message).toContain("Conexão bem-sucedida");
    expect(result.message).toContain("gemini-2.5-flash");
    expect(result.latencyMs).toBeGreaterThanOrEqual(0);
    const calledUrl = String((fetchMock.mock.calls[0] as unknown as [string])[0]);
    expect(calledUrl).toContain("generativelanguage.googleapis.com");
    expect(calledUrl).toContain("key=");
    const status = await listProviderStatuses(user.id);
    expect(status.providers.find((p) => p.id === "gemini")).toMatchObject({ lastStatus: "ok", lastError: null });
    expect(JSON.stringify(status)).not.toContain(GEMINI_KEY);

    vi.stubGlobal("fetch", vi.fn(async () => jsonResponse({ error: { message: "API key not valid: AIzaSyTESTKEY-0123456789abcdef" } }, 401)));
    const failed = await testProvider(user.id, "gemini");
    expect(failed.ok).toBe(false);
    expect(failed.message).toContain("HTTP 401");
    const afterFail = await listProviderStatuses(user.id);
    const gemini = afterFail.providers.find((p) => p.id === "gemini")!;
    expect(gemini.lastStatus).toBe("error");
    expect(gemini.lastError).not.toContain(GEMINI_KEY);
  });

  it("usa provedor externo para conversa aberta e faz fallback honesto em falha", async () => {
    const fetchMock = vi.fn(async () =>
      jsonResponse({
        candidates: [{ content: { parts: [{ text: "Resposta externa de teste sobre astronomia." }] } }],
        usageMetadata: { totalTokenCount: 42 },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const external = await processWithEngine({ userId: user.id, message: "conte algo interessante sobre astronomia", provider: "gemini" });
    expect(external.provider).toBe("gemini");
    expect(external.intent).toBe("conversation");
    expect(external.reply).toBe("Resposta externa de teste sobre astronomia.");
    expect(external.totalTokens).toBe(42);
    expect(external.model).toBe("gemini-2.5-flash");

    // Liberdade universal: a seleção manual envia qualquer categoria ao provedor escolhido.
    // A resposta simulada não contém valor numérico; a avaliação rejeita e o motor local resolve no fallback.
    const callCount = fetchMock.mock.calls.length;
    const manualMath = await processWithEngine({ userId: user.id, message: "calcule 6 * 7", provider: "gemini" });
    expect(fetchMock.mock.calls.length).toBe(callCount + 1);
    expect(manualMath.provider).toBe("local");
    expect(manualMath.reply).toContain("42");
    expect(manualMath.fallbackFrom).toBe("gemini");
    expect(manualMath.notice).toContain("falhou");
    expect(manualMath.routing?.status).toBe("completed_with_fallback");
    expect(manualMath.routing?.attempts.map((attempt) => attempt.provider)).toEqual(["gemini", "local"]);
    // No modo automático, a tarefa determinística é resolvida pelo motor local sem chamar provedor externo.
    const autoMath = await processWithEngine({ userId: user.id, message: "calcule 6 * 7", provider: "auto" });
    expect(autoMath.provider).toBe("local");
    expect(autoMath.reply).toContain("42");
    expect(fetchMock.mock.calls.length).toBe(callCount + 1);
    expect(autoMath.routing?.attemptsCount).toBe(1);

    // Falha do provedor: fallback local com aviso explícito, sem simular a resposta externa.
    vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new Error("network down"))));
    const fallback = await processWithEngine({ userId: user.id, message: "escreva uma reflexão livre sobre o tempo", provider: "gemini" });
    expect(fallback.provider).toBe("local");
    expect(fallback.intent).toBe("limitation");
    expect(fallback.fallbackFrom).toBe("gemini");
    expect(fallback.notice).toContain("falhou");
    expect(fallback.reply).toContain("[Fallback local]");
    expect(fallback.limitations?.join(" ")).toContain("falhou");
  });

  it("usa um modelo Groq disponível como padrão quando nenhum é informado", async () => {
    expect(PROVIDER_META.groq.defaultModel).toBe("openai/gpt-oss-120b");
    const other = await makeUser("prov-groq");
    const status = await updateProvider(other.id, "groq", { apiKey: "gsk_testkey_0123456789abcdef", enabled: true });
    expect(status.model).toBe("openai/gpt-oss-120b");
  });

  it("define provedor padrão, volta ao automático ao desativar e isola configurações", async () => {
    const other = await makeUser("prov-other");
    await updateProvider(user.id, "groq", { apiKey: "gsk_testkey_0123456789abcdef", enabled: true, isDefault: true });
    expect((await getUserSettings(user.id)).defaultProvider).toBe("groq");
    expect(await resolveProvider(user.id, "auto")).toMatchObject({ provider: "groq", requested: "auto" });
    expect((await getUserSettings(other.id)).defaultProvider).toBe("auto");
    expect(await resolveProvider(other.id, "auto")).toMatchObject({ provider: "local" });

    const disabled = await updateProvider(user.id, "groq", { enabled: false });
    expect(disabled.available).toBe(false);
    expect((await getUserSettings(user.id)).defaultProvider).toBe("auto");
    expect(await resolveProvider(user.id, "auto")).toMatchObject({ provider: "local" });

    await updateUserSettings(user.id, { defaultProvider: "local" });
    expect(await resolveProvider(user.id, "auto")).toMatchObject({ provider: "local" });
    await updateUserSettings(other.id, { memoryEnabled: false });
    expect((await getUserSettings(other.id)).memoryEnabled).toBe(false);
    expect((await getUserSettings(user.id)).memoryEnabled).toBe(true);
  });
});
