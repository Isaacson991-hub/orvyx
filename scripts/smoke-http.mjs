/**
 * Teste de fumaça HTTP ponta a ponta contra uma instância ORVYX em execução.
 * Uso: BASE_URL=http://127.0.0.1:3000 node scripts/smoke-http.mjs
 * Cria duas contas temporárias e verifica auth, CSRF, chat local, memória, fios com aprovação,
 * projetos, arquivos, agentes, ferramentas, provedores e isolamento entre usuários.
 */
const BASE = (process.env.BASE_URL || "http://127.0.0.1:3000").replace(/\/$/, "");
const ORIGIN = BASE;
let failures = 0;

function check(name, cond, extra = "") {
  if (cond) console.log(`PASS ${name}`);
  else {
    failures++;
    console.log(`FAIL ${name} ${extra}`);
  }
}

function client() {
  let cookie = "";
  return async function req(path, { method = "GET", body, origin = ORIGIN } = {}) {
    const headers = {};
    if (cookie) headers.Cookie = cookie;
    if (body !== undefined) headers["Content-Type"] = "application/json";
    if (origin) headers.Origin = origin;
    const res = await fetch(BASE + path, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined, redirect: "manual" });
    const set = res.headers.getSetCookie?.() ?? [];
    for (const c of set) {
      if (c.startsWith("orvyx_session=")) {
        const v = c.split(";")[0];
        cookie = v.endsWith("=") ? "" : v;
      }
    }
    const text = await res.text();
    let json;
    try {
      json = JSON.parse(text);
    } catch {
      json = { raw: text.slice(0, 200) };
    }
    return { status: res.status, json, text, cookie, headers: res.headers };
  };
}

const a = client();
const b = client();
const stamp = Date.now();
const emailA = `smoke-a-${stamp}@example.com`;
const emailB = `smoke-b-${stamp}@example.com`;

let r = await a("/api/dashboard");
check("sem sessão /api/dashboard retorna 401", r.status === 401, r.status + " " + r.text.slice(0, 120));

r = await a("/api/auth/register", { method: "POST", body: { email: emailA, name: "Smoke A", password: "SmokeOrvyx123" } });
check("cadastro usuário A retorna 201 e código de recuperação", r.status === 201 && /^[A-Z0-9]{4}(-[A-Z0-9]{4}){3}$/.test(r.json?.data?.recoveryCode ?? ""), r.status + " " + r.text.slice(0, 200));
check("cookie de sessão HttpOnly definido", /HttpOnly/i.test(r.headers.getSetCookie?.().join(";") ?? ""), r.headers.getSetCookie?.().join(";"));

r = await a("/api/settings");
check("sessão válida carrega configurações", r.status === 200 && r.json?.data?.user?.email === emailA, r.status + " " + r.text.slice(0, 150));

r = await a("/api/memory", { method: "POST", body: { content: "teste csrf", layer: "long_term" }, origin: "http://evil.example" });
check("origem cruzada é bloqueada (CSRF)", r.status === 403, r.status + " " + r.text.slice(0, 150));

r = await a("/api/chat", { method: "POST", body: { message: "calcule 12 * (3 + 4)" } });
check("chat matemática local sem API", r.status === 200 && r.json?.data?.assistantMessage?.content?.includes("84") && r.json?.data?.result?.toolsUsed?.includes("math.evaluate"), r.status + " " + r.text.slice(0, 220));
const firstConversationId = r.json?.data?.conversation?.id;
check("roteamento adaptativo registra motivo e provedor no chat", r.status === 200 && r.json?.data?.result?.routing?.strategy === "adaptive" && r.json?.data?.result?.routing?.selectedProvider === "local" && r.json?.data?.result?.routing?.attemptsCount === 1 && typeof r.json?.data?.result?.routing?.reason === "string", r.status + " " + r.text.slice(0, 260));

r = await a(`/api/conversations/${firstConversationId}`);
const persistedAssistant = r.json?.data?.messages?.find((m) => m.role === "assistant");
check("histórico persistido mantém metadados de roteamento", r.status === 200 && r.json?.data?.messages?.length >= 2 && persistedAssistant?.metadata?.routing?.selectedProvider === "local", r.status + " " + r.text.slice(0, 220));

r = await a("/api/chat", { method: "POST", body: { message: "lembre que meu relatório preferido usa barras comparativas" } });
check("chat salva memória de longo prazo", r.status === 200 && r.json?.data?.result?.intent === "memory_save", r.status + " " + r.text.slice(0, 200));

r = await a("/api/memory?layer=long_term");
check("memória persiste e é listada", r.status === 200 && r.json?.data?.memories?.some((m) => m.content.includes("barras comparativas")), r.status + " " + r.text.slice(0, 200));

r = await a("/api/chat", { method: "POST", body: { message: "o que você lembra sobre relatório?" } });
check("chat recupera memória relevante", r.status === 200 && r.json?.data?.assistantMessage?.content?.includes("barras comparativas"), r.status + " " + r.text.slice(0, 200));

r = await a("/api/conversations");
const convCount = r.json?.data?.conversations?.length ?? 0;
check("histórico de conversas persistido", r.status === 200 && convCount >= 1, `${r.status} count=${convCount}`);

r = await a("/api/threads", { method: "POST", body: { objective: "criar um projeto de controle financeiro pessoal" } });
const thread = r.json?.data?.thread;
check("fio de projeto para em aguardando aprovação", r.status === 201 && thread?.status === "awaiting_approval" && thread?.completedSteps === 1 && thread?.totalSteps === 5, r.status + " " + r.text.slice(0, 250));

r = await a("/api/projects");
check("projeto não é criado antes da aprovação", r.status === 200 && (r.json?.data?.projects?.length ?? -1) === 0, r.status + " " + r.text.slice(0, 200));

r = await a(`/api/threads/${thread.id}/approve`, { method: "POST", body: {} });
const approvedThread = r.json?.data?.thread;
check("aprovação humana registrada e execução retomada", r.status === 200 && approvedThread?.status === "completed" && approvedThread?.steps?.some((s) => s.toolId === "project.create" && s.approvedAt), r.status + " " + r.text.slice(0, 200));
check("fio conclui com resultados comprovados em todas as etapas", approvedThread?.progress === 100 && approvedThread?.steps?.every((s) => s.status === "completed" && s.result?.summary && s.result?.agentExecutionId), JSON.stringify(approvedThread?.steps?.map((s) => s.status)));

r = await a(`/api/threads/${thread.id}/resume`, { method: "POST", body: {} });
check("retomar fio já concluído é idempotente", r.status === 200 && r.json?.data?.thread?.status === "completed", r.status + " " + r.text.slice(0, 160));

r = await a("/api/projects");
const project = r.json?.data?.projects?.[0];
check("projeto criado após aprovação", r.status === 200 && r.json?.data?.projects?.length === 1 && project?.name?.toLowerCase().includes("controle financeiro"), r.status + " " + r.text.slice(0, 200));

r = await a(`/api/projects/${project.id}`);
check("detalhe do projeto acessível ao dono", r.status === 200 && r.json?.data?.project?.id === project.id, r.status);

r = await a(`/api/projects/${project.id}/files`, { method: "POST", body: { name: "notas.md", content: "# Notas\n\nConteúdo de teste." } });
check("arquivo de projeto salvo", r.status === 201 && r.json?.data?.file?.name === "notas.md", r.status + " " + r.text.slice(0, 200));

r = await a("/api/agents");
check("nove agentes listados pela API", r.status === 200 && r.json?.data?.agents?.length === 9, r.status + " " + r.text.slice(0, 150));

r = await a("/api/tools");
check("17 ferramentas listadas pela API", r.status === 200 && r.json?.data?.tools?.length === 17, r.status + " " + r.text.slice(0, 150));

const providerKey = "AIzaSySMOKEKEY-0123456789abcdef";
r = await a("/api/providers/gemini", { method: "PUT", body: { apiKey: providerKey, enabled: true, model: "gemini-2.5-flash" } });
check("provedor salvo com chave sem devolvê-la", r.status === 200 && r.json?.data?.provider?.hasKey === true && !r.text.includes(providerKey), r.status + " " + r.text.slice(0, 200));

r = await a("/api/providers");
check("listagem de provedores não expõe a chave", r.status === 200 && r.json?.data?.providers?.length === 4 && !r.text.includes(providerKey) && r.json?.data?.providers?.find((p) => p.id === "gemini")?.hasKey === true, r.status + " " + r.text.slice(0, 200));

r = await a("/api/providers/gemini", { method: "PUT", body: { enabled: false } });
check("provedor desativado mantém chave armazenada", r.status === 200 && r.json?.data?.provider?.enabled === false && r.json?.data?.provider?.hasKey === true, r.status + " " + r.text.slice(0, 160));

r = await a("/api/routing");
check("analytics de roteamento disponível com métricas observadas", r.status === 200 && Array.isArray(r.json?.data?.providers) && r.json?.data?.recentDecisions?.length >= 1 && r.json?.data?.providers?.find((p) => p.provider === "local")?.attempts >= 1, r.status + " " + r.text.slice(0, 220));

r = await a("/api/settings", { method: "PUT", body: { routingStrategy: "local_first" } });
check("estratégia de roteamento persiste ao salvar", r.status === 200 && r.json?.data?.settings?.routingStrategy === "local_first", r.status + " " + r.text.slice(0, 180));
r = await a("/api/settings");
check("configurações recarregadas mantêm a estratégia", r.status === 200 && r.json?.data?.settings?.routingStrategy === "local_first", r.status + " " + r.text.slice(0, 180));
r = await a("/api/chat", { method: "POST", body: { message: "Qual a capital da França?", provider: "local_first" } });
check("Local First tenta o motor local e registra a estratégia", r.status === 200 && r.json?.data?.result?.routing?.strategy === "local_first" && r.json?.data?.result?.routing?.selectedProvider === "local" && r.json?.data?.result?.routing?.status === "completed_with_limitations", r.status + " " + r.text.slice(0, 220));
r = await a("/api/settings", { method: "PUT", body: { routingStrategy: "adaptive" } });
check("estratégia automática restaurada", r.status === 200 && r.json?.data?.settings?.routingStrategy === "adaptive", r.status + " " + r.text.slice(0, 160));

// Usuário B: isolamento total
r = await b("/api/auth/register", { method: "POST", body: { email: emailB, name: "Smoke B", password: "SmokeOrvyx123" } });
check("cadastro usuário B", r.status === 201, r.status + " " + r.text.slice(0, 160));
r = await b(`/api/threads/${thread.id}`);
check("usuário B não acessa fio de A (404)", r.status === 404, r.status + " " + r.text.slice(0, 160));
r = await b(`/api/projects/${project.id}`);
check("usuário B não acessa projeto de A (404)", r.status === 404, r.status + " " + r.text.slice(0, 160));
r = await b("/api/projects");
check("usuário B não vê projetos de A", r.status === 200 && r.json?.data?.projects?.length === 0, r.status + " " + r.text.slice(0, 160));
r = await b("/api/memory");
check("usuário B não vê memórias de A", r.status === 200 && r.json?.data?.memories?.length === 0, r.status + " " + r.text.slice(0, 160));
r = await b("/api/conversations");
check("usuário B não vê conversas de A", r.status === 200 && r.json?.data?.conversations?.length === 0, r.status + " " + r.text.slice(0, 160));
r = await b(`/api/threads/${thread.id}/approve`, { method: "POST", body: {} });
check("usuário B não aprova fio de A", r.status === 404, r.status);

r = await b("/api/auth/logout", { method: "POST", body: {} });
r = await b("/api/settings");
check("logout invalida a sessão", r.status === 401, r.status + " " + r.text.slice(0, 120));

r = await a("/api/auth/logout", { method: "POST", body: {} });
r = await a("/api/auth/login", { method: "POST", body: { email: emailA, password: "SmokeOrvyx123" } });
check("login funciona após logout", r.status === 200 && r.json?.data?.user?.email === emailA, r.status + " " + r.text.slice(0, 160));

r = await a("/api/core-math-does-not-exist");
check("rota inexistente retorna 404", r.status === 404, r.status + " " + r.text.slice(0, 120));

console.log(failures ? `RESULTADO: ${failures} FALHA(S)` : "RESULTADO: TODOS OS TESTES DE FUMAÇA PASSARAM");
process.exit(failures ? 1 : 0);
