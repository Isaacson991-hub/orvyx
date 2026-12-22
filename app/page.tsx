import Link from "next/link";
import { redirect } from "next/navigation";
import {
  ArrowRight,
  Bot,
  BrainCircuit,
  Check,
  Cpu,
  GitBranch,
  Plug,
  ShieldCheck,
  Sparkles,
  Workflow,
  Wrench,
} from "lucide-react";
import { Logo } from "@/components/logo";
import { getCurrentUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "ORVYX — Autonomous Intelligence Platform",
  description:
    "Plataforma de inteligência autônoma, local-first e modular. Motor determinístico, nove agentes, memória persistente e Fios de Intenção. Funciona sem chaves de API.",
};

const capabilities = [
  {
    icon: Cpu,
    title: "Motor local determinístico",
    text: "Matemática segura, CSV, JSON, análise estática de código e documentos. Operações reais, sem eval e sem depender de APIs externas.",
  },
  {
    icon: Bot,
    title: "Nove agentes funcionais",
    text: "NÚCLEO, ESTRATEGISTA, CONSTRUTOR, CRÍTICO, CRIADOR, PESQUISADOR, ANALISTA, EXECUTOR e CURADOR. Cada um com ferramentas e limites próprios.",
  },
  {
    icon: BrainCircuit,
    title: "Memória em três camadas",
    text: "Curto prazo para a conversa, longo prazo para o que importa e operacional para execuções. Persistente e isolada por conta.",
  },
  {
    icon: Workflow,
    title: "Fios de Intenção",
    text: "Objetivo vira etapas com dependências, estado, resultados e retomada. Operações sensíveis param e esperam sua aprovação.",
  },
  {
    icon: Wrench,
    title: "Ferramentas com permissão",
    text: "17 ferramentas registradas com esquema de entrada, validação, risco e registro de execução. Sem shell e sem acesso irrestrito ao sistema.",
  },
  {
    icon: Plug,
    title: "Provedores opcionais",
    text: "Gemini, Groq e OpenRouter para conversa aberta, com chave criptografada, timeout e fallback para o motor local. Nenhum é obrigatório.",
  },
];

const flow = [
  { step: "01", label: "Objetivo", text: "Você descreve o que precisa, com dados ou código se houver." },
  { step: "02", label: "Planejamento", text: "O ESTRATEGISTA decompõe em etapas e dependências." },
  { step: "03", label: "Distribuição", text: "O NÚCLEO escolhe os agentes e ferramentas autorizados." },
  { step: "04", label: "Execução", text: "Cada etapa roda de verdade e registra resultado." },
  { step: "05", label: "Revisão", text: "O CRÍTICO aponta lacunas antes de concluir." },
  { step: "06", label: "Resultado", text: "Você acompanha histórico, aprova e retoma quando quiser." },
];

export default async function LandingPage() {
  let user = null;
  try {
    user = await getCurrentUser();
  } catch {
    user = null;
  }
  if (user) redirect("/dashboard");

  return (
    <div className="lp-wrap">
      <div className="lp-grid-bg" aria-hidden="true" />

      <nav className="lp-nav" aria-label="Navegação principal">
        <Logo href="/" subtitle="Autonomous Intelligence Platform" />
        <div className="hidden items-center gap-7 text-[13.5px] font-semibold text-[var(--muted)] md:flex">
          <a href="#capacidades" className="transition-colors hover:text-[var(--text)]">
            Capabilidades
          </a>
          <a href="#fios" className="transition-colors hover:text-[var(--text)]">
            Fios de Intenção
          </a>
          <a href="#transparencia" className="transition-colors hover:text-[var(--text)]">
            Transparência
          </a>
        </div>
        <div className="flex items-center gap-2">
          <Link href="/login" className="btn btn-ghost btn-sm px-3">
            Entrar
          </Link>
          <Link href="/register" className="btn btn-primary btn-sm">
            Criar conta
            <ArrowRight size={15} />
          </Link>
        </div>
      </nav>

      <main>
        <section className="lp-hero">
          <div>
            <span className="badge badge-violet">
              <span className="live-dot" />
              Local-first · funciona sem chaves de API
            </span>
            <h1 className="lp-h1">
              Inteligência que <span className="text-gradient">executa</span>, não apenas conversa.
            </h1>
            <p className="lp-lead">
              ORVYX é uma plataforma de inteligência autônoma e modular. Ela interpreta solicitações, planeja objetivos, aciona nove agentes especializados, executa ferramentas reais e mantém contexto persistente — com um motor local determinístico no centro.
            </p>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
              <Link href="/register" className="btn btn-primary btn-lg">
                Começar agora
                <ArrowRight size={18} />
              </Link>
              <Link href="/login" className="btn btn-secondary btn-lg">
                Já tenho conta
              </Link>
            </div>
            <div className="lp-trust">
              <span>
                <Check size={14} className="text-[var(--success)]" /> Nenhuma chave obrigatória
              </span>
              <span>
                <ShieldCheck size={14} className="text-[var(--success)]" /> Dados isolados por conta
              </span>
              <span>
                <Sparkles size={14} className="text-[var(--accent-strong)]" /> PWA instalável
              </span>
            </div>
          </div>

          <div className="relative">
            <div className="lp-console" aria-label="Ilustração de um Fio de Intenção">
              <div className="lp-console-glow" aria-hidden="true" />
              <div className="lp-console-bar">
                <span className="lp-console-dot" />
                <span className="lp-console-dot" />
                <span className="lp-console-dot" />
                <span className="lp-console-title">fio-de-intenção · execução real</span>
              </div>

              <div className="rounded-2xl border border-[var(--border)] bg-[var(--bg-elevated)] p-3.5">
                <div className="text-[11px] font-bold uppercase tracking-[0.14em] text-[var(--muted)]">Objetivo</div>
                <div className="mt-1.5 text-[14px] font-semibold leading-snug text-[var(--text)]">
                  “Criar um projeto de controle financeiro para uso pessoal.”
                </div>
              </div>

              <div className="mt-3">
                <div className="lp-step">
                  <span className="lp-step-index" data-tone="done">
                    <Check size={13} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[13px] font-semibold">Definir escopo e entregas</span>
                      <span className="badge badge-green">Concluída</span>
                    </div>
                    <p className="mt-1 font-mono text-[11.5px] leading-relaxed text-[var(--muted)]">ESTRATEGISTA · plano com critérios de aceite</p>
                  </div>
                </div>
                <div className="lp-step">
                  <span className="lp-step-index" data-tone="run">
                    02
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[13px] font-semibold">Criar o projeto no workspace</span>
                      <span className="badge badge-amber">Aguardando aprovação</span>
                    </div>
                    <p className="mt-1 font-mono text-[11.5px] leading-relaxed text-[var(--muted)]">CONSTRUTOR · operação sensível · exige sua decisão</p>
                  </div>
                </div>
                <div className="lp-step opacity-70">
                  <span className="lp-step-index">03</span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[13px] font-semibold">Revisar plano e blueprint técnico</span>
                      <span className="badge badge-gray">Pendente</span>
                    </div>
                    <p className="mt-1 font-mono text-[11.5px] leading-relaxed text-[var(--muted)]">CRÍTICO · depende das etapas anteriores</p>
                  </div>
                </div>
              </div>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border)] px-1 pt-3 text-[11px] text-[var(--muted)]">
                <span className="font-mono">motor local · orvyx-local-v1</span>
                <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--success)]">
                  <span className="live-dot" /> online sem API externa
                </span>
              </div>
            </div>
            <div className="pointer-events-none absolute -bottom-5 -left-2 hidden rounded-2xl border border-[var(--border-strong)] bg-[var(--surface)] px-3.5 py-2.5 text-[12px] font-semibold shadow-[var(--shadow-pop)] sm:flex sm:items-center sm:gap-2">
              <ShieldCheck size={15} className="text-[var(--success)]" />
              Nenhuma etapa conclui sem resultado comprovado
            </div>
          </div>
        </section>

        <section className="border-y border-[var(--border)] bg-[color-mix(in_srgb,var(--bg-elevated)_55%,transparent)]">
          <div className="mx-auto grid max-w-[1200px] grid-cols-2 gap-x-4 gap-y-7 px-5 py-9 md:grid-cols-4 md:px-8 md:py-10">
            {[
              ["9", "agentes funcionais"],
              ["3", "camadas de memória"],
              ["17", "ferramentas registradas"],
              ["0", "chaves de API obrigatórias"],
            ].map(([value, label]) => (
              <div key={label} className="text-center md:text-left">
                <div className="stat-value">{value}</div>
                <div className="stat-label">{label}</div>
              </div>
            ))}
          </div>
        </section>

        <section id="capacidades" className="lp-section">
          <div className="max-w-[680px]">
            <div className="eyebrow">Capacidades</div>
            <h2 className="mt-3 text-[clamp(28px,4.5vw,42px)] font-extrabold leading-[1.08] tracking-[-0.04em]">
              Um produto real, não uma vitrine de botões.
            </h2>
            <p className="mt-4 text-[15px] leading-relaxed text-[var(--muted)]">
              Cada capacidade abaixo tem implementação no servidor, persistência e teste. O que o motor local não faz, ele diz com clareza.
            </p>
          </div>
          <div className="mt-10 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {capabilities.map((item) => (
              <article key={item.title} className="lp-feature">
                <span className="lp-feature-icon">
                  <item.icon size={19} />
                </span>
                <h3 className="text-[15.5px] font-bold tracking-[-0.015em] text-[var(--text)]">{item.title}</h3>
                <p className="mt-2 text-[13.5px] leading-relaxed text-[var(--muted)]">{item.text}</p>
              </article>
            ))}
          </div>
        </section>

        <section id="fios" className="lp-section !pt-0">
          <div className="card overflow-hidden">
            <div className="grid gap-0 lg:grid-cols-[0.9fr_1.1fr]">
              <div className="border-b border-[var(--border)] p-6 md:p-9 lg:border-b-0 lg:border-r">
                <div className="eyebrow">Fios de Intenção</div>
                <h2 className="mt-3 text-[clamp(26px,3.6vw,36px)] font-extrabold leading-[1.1] tracking-[-0.04em]">
                  Do objetivo ao resultado, com prova em cada etapa.
                </h2>
                <p className="mt-4 text-[14px] leading-relaxed text-[var(--muted)]">
                  Cada solicitação complexa vira um fluxo estruturado com identificador, etapas, dependências, estado, resultados e histórico. Você pode aprovar, cancelar e retomar.
                </p>
                <div className="mt-6 flex flex-wrap gap-2">
                  {["Pendente", "Planejando", "Em execução", "Aguardando aprovação", "Concluído", "Falhou", "Cancelado"].map((status) => (
                    <span key={status} className="badge badge-gray">
                      {status}
                    </span>
                  ))}
                </div>
                <div className="mt-7 flex items-start gap-3 rounded-2xl border border-[var(--border)] bg-[var(--bg-elevated)] p-4">
                  <GitBranch size={18} className="mt-0.5 flex-none text-[var(--accent-strong)]" />
                  <p className="text-[13px] leading-relaxed text-[var(--text-soft)]">
                    Se a execução for interrompida, o fio é recuperado e retomado da etapa pendente. Etapas já concluídas não são repetidas.
                  </p>
                </div>
              </div>
              <div className="p-6 md:p-9">
                <ol className="relative space-y-5">
                  {flow.map((item, index) => (
                    <li key={item.step} className="relative flex gap-4">
                      <div className="flex flex-col items-center">
                        <span className="grid h-8 w-8 flex-none place-items-center rounded-xl border border-[color-mix(in_srgb,var(--accent)_30%,transparent)] bg-[var(--accent-soft)] font-mono text-[11px] font-bold text-[var(--accent-strong)]">
                          {item.step}
                        </span>
                        {index < flow.length - 1 ? <span className="mt-1 w-px flex-1 bg-[var(--border)]" /> : null}
                      </div>
                      <div className="pb-1">
                        <h3 className="text-[14.5px] font-bold text-[var(--text)]">{item.label}</h3>
                        <p className="mt-0.5 text-[13px] leading-relaxed text-[var(--muted)]">{item.text}</p>
                      </div>
                    </li>
                  ))}
                </ol>
              </div>
            </div>
          </div>
        </section>

        <section id="transparencia" className="lp-section !pt-0">
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="card card-pad md:p-8">
              <div className="eyebrow">Transparência desde o início</div>
              <h2 className="mt-3 text-[24px] font-extrabold tracking-[-0.035em] md:text-[28px]">
                Sem fingir raciocínio que não existe.
              </h2>
              <p className="mt-3 text-[14px] leading-relaxed text-[var(--text-muted)] text-[var(--muted)]">
                O motor local é determinístico: ele reconhece intenções, executa operações permitidas e explica quando uma tarefa ultrapassa suas capacidades. Ele não apresenta regras como se fossem respostas de um grande modelo de linguagem.
              </p>
              <ul className="mt-6 space-y-3">
                {[
                  "Não gera texto livre nem conversa aberta sozinho.",
                  "Não navega na internet sem um provedor ou ferramenta autorizada.",
                  "Não executa comandos de shell nem acessa arquivos do sistema.",
                  "Não inventa resultados de ferramentas: cada etapa guarda o resultado real.",
                ].map((item) => (
                  <li key={item} className="flex items-start gap-2.5 text-[13.5px] leading-relaxed text-[var(--text-soft)]">
                    <span className="mt-1.5 h-1.5 w-1.5 flex-none rounded-full bg-[var(--accent-strong)]" />
                    {item}
                  </li>
                ))}
              </ul>
            </div>
            <div className="card card-pad flex flex-col justify-between gap-8 md:p-8">
              <div>
                <div className="eyebrow">Arquitetura em camadas</div>
                <h2 className="mt-3 text-[24px] font-extrabold tracking-[-0.035em] md:text-[28px]">
                  Modular para trocar peças sem refazer o produto.
                </h2>
                <p className="mt-3 text-[14px] leading-relaxed text-[var(--muted)]">
                  Interface, API, núcleo, agentes, memória, ferramentas, provedores e persistência são separados. SQLite local e D1 em produção implementam o mesmo contrato de banco.
                </p>
              </div>
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                {["Interface", "API REST", "Motor local", "9 agentes", "Memória", "Fios", "Ferramentas", "Provedores", "SQLite / D1"].map((layer) => (
                  <div key={layer} className="rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)] px-3 py-2.5 text-center font-mono text-[11.5px] text-[var(--text-soft)]">
                    {layer}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>

        <section className="lp-section !pt-0">
          <div className="relative overflow-hidden rounded-[26px] border border-[color-mix(in_srgb,var(--accent)_28%,var(--border))] bg-[linear-gradient(135deg,color-mix(in_srgb,var(--accent)_16%,var(--surface)),var(--surface)_58%)] p-7 md:p-12">
            <div className="pointer-events-none absolute -right-20 -top-24 h-72 w-72 rounded-full bg-[var(--accent)] opacity-20 blur-[90px]" aria-hidden="true" />
            <div className="relative max-w-[620px]">
              <h2 className="text-[clamp(26px,4vw,38px)] font-extrabold leading-[1.08] tracking-[-0.04em]">
                Comece pelo motor local. Adicione provedores só se quiser.
              </h2>
              <p className="mt-4 text-[14.5px] leading-relaxed text-[var(--text-soft)]">
                Crie sua conta, execute tarefas reais e instale o ORVYX como aplicativo no celular. Nenhuma chave de API é necessária para começar.
              </p>
              <div className="mt-7 flex flex-col gap-3 sm:flex-row">
                <Link href="/register" className="btn btn-primary btn-lg">
                  Criar minha conta
                  <ArrowRight size={18} />
                </Link>
                <Link href="/login" className="btn btn-secondary btn-lg">
                  Entrar
                </Link>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="lp-footer">
        <div className="mx-auto flex max-w-[1200px] flex-col gap-5 md:flex-row md:items-start md:justify-between">
          <div className="max-w-[520px]">
            <Logo size={28} subtitle="Autonomous Intelligence Platform" />
            <p className="mt-3 leading-relaxed">
              Projeto independente, com código, banco e identidade próprios. A disponibilidade comercial do nome e do domínio deve ser verificada antes de qualquer uso comercial.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
            <Link href="/login" className="hover:text-[var(--text)]">
              Entrar
            </Link>
            <Link href="/register" className="hover:text-[var(--text)]">
              Criar conta
            </Link>
            <a href="https://github.com/Isaacson991-hub/orvyx" target="_blank" rel="noreferrer noopener" className="hover:text-[var(--text)]">
              GitHub
            </a>
            <span className="font-mono text-[11.5px]">v1.0.0</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
