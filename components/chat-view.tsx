"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type ChangeEvent, type KeyboardEvent } from "react";
import {
  ArrowUpRight,
  BrainCircuit,
  Calculator,
  ChevronDown,
  Code2,
  Database,
  FolderPlus,
  Paperclip,
  PanelLeft,
  Plus,
  SquarePen,
  StopCircle,
  Trash2,
  TriangleAlert,
  Workflow,
  X,
} from "lucide-react";
import { LogoMark } from "@/components/logo";
import { Modal, Spinner } from "@/components/ui";
import { layerLabel, layerTone, providerStatusLabel, providerTone, severityLabel, severityTone, stepLabel, stepTone, threadLabel, threadTone, type UiTone } from "@/components/status";
import { api, errorMessage, formatRelative, isAbortError } from "@/lib/client";

interface ConversationItem {
  id: string;
  title: string;
  provider: string;
  updatedAt: string;
  messageCount?: number;
  lastMessage?: string | null;
}

interface AgentTrace {
  id: string;
  name: string;
  role: string;
  status: string;
  summary: string;
  executionId?: string;
}

interface Structured {
  kind: string;
  data: unknown;
}

interface RoutingAttempt {
  provider: string;
  providerName: string;
  model?: string | null;
  status: string;
  durationMs: number;
  quality?: number;
  error?: string | null;
  reason?: string | null;
  estimatedCostUsd?: number | null;
  tokens?: number | null;
}

interface RoutingCandidate {
  provider: string;
  name: string;
  score: number;
  available: boolean;
  coolingDown?: boolean;
  selected?: boolean;
  reason: string;
}

interface RoutingInfo {
  strategy: string;
  requested: string;
  selectedProvider: string;
  selectedName: string;
  engine: string;
  reason: string;
  status: string;
  durationMs: number;
  attempts: RoutingAttempt[];
  attemptsCount: number;
  estimatedCostUsd: number | null;
  category: string;
  categoryLabel: string;
  complexity: string;
  taskIntent?: string;
  requiredCapabilities?: string[];
  requestedFormat?: string;
  evaluation?: { ok: boolean; score: number; issues: string[] };
  candidates?: RoutingCandidate[];
  context?: { historyTurns: number; memoryItems: number; estimatedTokens: number; redactions: number; truncatedHistory: number };
  decisionId?: string;
}

interface ChatMeta {
  provider?: string;
  model?: string;
  intent?: string;
  structured?: Structured | null;
  agents?: AgentTrace[];
  toolsUsed?: string[];
  threadId?: string | null;
  limitations?: string[];
  notice?: string | null;
  fallbackFrom?: string | null;
  routing?: RoutingInfo | null;
}

interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  metadata: ChatMeta;
  createdAt: string;
  local?: boolean;
}

interface ProviderInfo {
  id: string;
  name: string;
  tagline: string;
  available: boolean;
  enabled: boolean;
  hasKey: boolean;
  model: string;
  status: string;
}

const SUGGESTIONS = [
  { icon: Calculator, label: "Calcular", prompt: "calcule (12 + 8) * 3 / 4" },
  { icon: FolderPlus, label: "Criar projeto", prompt: "criar projeto Controle Financeiro" },
  { icon: Workflow, label: "Fio de Intenção", prompt: "crie um plano para criar um projeto de agenda pessoal" },
  { icon: BrainCircuit, label: "Memória", prompt: "lembre que prefiro respostas curtas e objetivas" },
  { icon: Database, label: "Analisar CSV", prompt: "Analise este CSV:\n\n```csv\nproduto,categoria,preco,quantidade\nTeclado,Periféricos,180,12\nMouse,Periféricos,90,25\nMonitor,Video,950,5\nHeadset,Áudio,240,9\n```" },
  { icon: Code2, label: "Revisar código", prompt: "Analise este código:\n\n```ts\nconst apiKey = \"sk-teste-nao-use-em-producao\";\nexport function busca(nome) {\n  if (nome == null) return;\n  console.log(eval(nome));\n}\n```" },
];

const MAX_ATTACH_BYTES = 100_000;

function agentTone(status: string): UiTone {
  if (status === "completed") return "green";
  if (status === "failed") return "red";
  if (status === "running") return "blue";
  if (status === "awaiting_approval") return "amber";
  return "gray";
}

function providerLabel(id: string): string {
  return { local: "Motor local", gemini: "Gemini", groq: "Groq", openrouter: "OpenRouter", auto: "Automático", local_first: "Local First" }[id] ?? id;
}

function formatRoutingCost(cost: number | null | undefined): string {
  if (cost === null || cost === undefined || !Number.isFinite(cost)) return "não disponível";
  if (cost === 0) return "US$ 0";
  if (cost < 0.01) return `US$ ${cost.toFixed(6).replace(/0+$/, "").replace(/\.$/, "")}`;
  return `US$ ${cost.toFixed(4)}`;
}

const ROUTING_STRATEGY_LABELS: Record<string, string> = {
  adaptive: "Automático (adaptativo)",
  local_first: "Local First",
  single: "Provedor único",
};

const ROUTING_STATUS_LABELS: Record<string, string> = {
  completed: "Concluído",
  completed_with_fallback: "Concluído com fallback",
  completed_with_limitations: "Concluído com limitações",
  failed: "Falhou",
};

const ATTEMPT_STATUS_LABELS: Record<string, string> = {
  success: "sucesso",
  failed: "falhou",
  inadequate: "resultado inadequado",
  skipped: "ignorado",
};

function RoutingTrace({ routing }: { routing: RoutingInfo }) {
  const candidates = routing.candidates ?? [];
  const attempts = routing.attempts ?? [];
  return (
    <details className="group mt-3 rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)]">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-3 py-2 text-[11.5px] font-semibold text-[var(--muted)]">
        <span className="flex min-w-0 items-center gap-1.5">
          <Workflow size={13} className="flex-none text-[var(--accent-strong)]" />
          <span className="truncate">Roteamento: {routing.selectedName} · {routing.durationMs} ms · {routing.attemptsCount} tentativa(s)</span>
        </span>
        <ChevronDown size={14} className="flex-none transition-transform group-open:rotate-180" />
      </summary>
      <div className="space-y-3 border-t border-[var(--border)] px-3 py-2.5 text-[11.5px] leading-relaxed text-[var(--muted)]">
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <MiniStat label="Provedor" value={routing.selectedName} />
          <MiniStat label="Motor" value={routing.engine} />
          <MiniStat label="Estratégia" value={ROUTING_STRATEGY_LABELS[routing.strategy] ?? routing.strategy} />
          <MiniStat label="Estado" value={ROUTING_STATUS_LABELS[routing.status] ?? routing.status} />
          <MiniStat label="Categoria" value={routing.categoryLabel} />
          <MiniStat label="Complexidade" value={routing.complexity === "high" ? "alta" : routing.complexity === "medium" ? "média" : "baixa"} />
          <MiniStat label="Tentativas" value={routing.attemptsCount} />
          <MiniStat label="Custo estimado" value={formatRoutingCost(routing.estimatedCostUsd)} />
        </div>
        <div>
          <div className="mb-1 text-[10.5px] font-bold uppercase tracking-[0.09em] text-[var(--faint)]">Motivo da seleção</div>
          <p className="text-[12px] text-[var(--text-soft)]">{routing.reason}</p>
        </div>
        {attempts.length ? (
          <div>
            <div className="mb-1 text-[10.5px] font-bold uppercase tracking-[0.09em] text-[var(--faint)]">Tentativas</div>
            <ul className="space-y-1">
              {attempts.map((attempt, index) => (
                <li key={`${attempt.provider}-${index}`} className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                  <span className={`badge badge-${attempt.status === "success" ? "green" : attempt.status === "failed" ? "red" : "amber"} !min-h-[20px] !px-2 !text-[10px]`}>
                    {ATTEMPT_STATUS_LABELS[attempt.status] ?? attempt.status}
                  </span>
                  <span className="font-semibold text-[var(--text-soft)]">{attempt.providerName}</span>
                  {attempt.model ? <span className="font-mono text-[10.5px] text-[var(--faint)]">{attempt.model}</span> : null}
                  <span className="font-mono text-[10.5px] text-[var(--faint)]">{attempt.durationMs} ms</span>
                  {attempt.error || attempt.reason ? <span className="w-full text-[11px] text-[var(--muted)]">{attempt.error || attempt.reason}</span> : null}
                </li>
              ))}
            </ul>
          </div>
        ) : null}
        {candidates.length ? (
          <div>
            <div className="mb-1 text-[10.5px] font-bold uppercase tracking-[0.09em] text-[var(--faint)]">Pontuação dos motores elegíveis</div>
            <ul className="space-y-1">
              {candidates.map((candidate) => (
                <li key={candidate.provider} className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                  <span className={`badge badge-${candidate.selected ? "violet" : candidate.available ? "gray" : "amber"} !min-h-[20px] !px-2 !text-[10px]`}>
                    {candidate.name}
                  </span>
                  <span className="font-mono text-[10.5px] text-[var(--faint)]">adequação {candidate.score.toFixed(2)}</span>
                  {!candidate.available ? <span className="text-[10.5px] text-[var(--warning)]">indisponível</span> : null}
                  {candidate.coolingDown ? <span className="text-[10.5px] text-[var(--warning)]">em espera curta</span> : null}
                  <span className="w-full truncate text-[10.5px] text-[var(--faint)]">{candidate.reason}</span>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
        {routing.evaluation && !routing.evaluation.ok && routing.evaluation.issues?.length ? (
          <div className="notice notice-warn text-[11.5px]">
            <TriangleAlert size={14} className="mt-0.5 flex-none" />
            <span>{routing.evaluation.issues.join(" ")}</span>
          </div>
        ) : null}
        {routing.context ? (
          <p className="font-mono text-[10.5px] text-[var(--faint)]">
            contexto: {routing.context.historyTurns} turno(s) · {routing.context.memoryItems} memória(s) · ~{routing.context.estimatedTokens} tokens
            {routing.context.truncatedHistory ? ` · ${routing.context.truncatedHistory} turno(s) resumido(s)` : ""}
            {routing.context.redactions ? ` · ${routing.context.redactions} segredo(s) redigido(s)` : ""}
          </p>
        ) : null}
      </div>
    </details>
  );
}

function intentLabel(intent?: string): string {
  const map: Record<string, string> = {
    math: "Matemática",
    csv: "Análise CSV",
    json: "Análise JSON",
    code: "Análise de código",
    document: "Documento",
    thread: "Fio de Intenção",
    memory_save: "Memória salva",
    memory_search: "Consulta à memória",
    project_create: "Projeto criado",
    project_list: "Projetos",
    provider_status: "Provedores",
    help: "Ajuda",
    smalltalk: "Saudação",
    conversation: "Conversa",
    limitation: "Fora do escopo local",
  };
  return intent ? map[intent] ?? intent : "Resposta";
}

/* ============================================================
   Resultado estruturado
   ============================================================ */
function MiniStat({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2">
      <div className="text-[10px] font-bold uppercase tracking-[0.09em] text-[var(--muted)]">{label}</div>
      <div className="mt-0.5 text-[13.5px] font-bold text-[var(--text)]">{value}</div>
    </div>
  );
}

function CsvResult({ data }: { data: Record<string, unknown> }) {
  const columns = (data.columns as { name: string; type: string; missing: number; unique: number; stats?: { sum: number; mean: number; min: number; max: number; median: number }; topValues?: { value: string; count: number }[] }[]) ?? [];
  const quality = (data.quality as { missingCells?: number; duplicateRows?: number; completenessPercent?: number }) ?? {};
  const preview = (data.preview as Record<string, string>[]) ?? [];
  const headers = preview.length ? Object.keys(preview[0]) : [];
  return (
    <div className="result-card">
      <div className="result-head">
        <span>Análise CSV</span>
        <span className="font-mono normal-case tracking-normal">{String(data.rowCount)} linhas · {String(data.columnCount)} colunas</span>
      </div>
      <div className="result-body space-y-3">
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <MiniStat label="Preenchimento" value={`${quality.completenessPercent ?? 0}%`} />
          <MiniStat label="Células vazias" value={quality.missingCells ?? 0} />
          <MiniStat label="Linhas duplicadas" value={quality.duplicateRows ?? 0} />
          <MiniStat label="Colunas numéricas" value={columns.filter((c) => c.type === "number").length} />
        </div>
        <div className="space-y-2">
          {columns.map((col) => (
            <div key={col.name} className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[12.5px] font-bold text-[var(--text)]">{col.name}</span>
                <span className="badge badge-gray">{col.type === "number" ? "numérica" : col.type === "date" ? "data" : col.type === "empty" ? "vazia" : "texto"}</span>
                <span className="ml-auto text-[11px] text-[var(--muted)]">{col.unique} únicos · {col.missing} vazios</span>
              </div>
              {col.stats ? (
                <div className="mt-1.5 font-mono text-[11.5px] text-[var(--muted)]">
                  soma {col.stats.sum} · média {col.stats.mean} · mediana {col.stats.median} · mín {col.stats.min} · máx {col.stats.max}
                </div>
              ) : col.topValues?.length ? (
                <div className="mt-1.5 truncate text-[11.5px] text-[var(--muted)]">
                  Mais frequente: {col.topValues[0].value} ({col.topValues[0].count}x)
                </div>
              ) : null}
            </div>
          ))}
        </div>
        {preview.length ? (
          <div className="overflow-x-auto rounded-xl border border-[var(--border)]">
            <table className="data-table">
              <thead>
                <tr>{headers.map((h) => <th key={h}>{h}</th>)}</tr>
              </thead>
              <tbody>
                {preview.map((row, index) => (
                  <tr key={index}>{headers.map((h) => <td key={h}>{row[h] || <span className="text-[var(--faint)]">—</span>}</td>)}</tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
        {data.truncated ? <p className="text-[12px] text-[var(--warning)]">O conjunto foi truncado no limite de linhas analisadas.</p> : null}
      </div>
    </div>
  );
}

function CodeResult({ data }: { data: Record<string, unknown> }) {
  const findings = (data.findings as { severity: string; line: number; rule: string; message: string }[]) ?? [];
  return (
    <div className="result-card">
      <div className="result-head">
        <span>Análise estática · {String(data.language)}</span>
        <span className="font-mono normal-case tracking-normal">{String(data.lines)} linhas · {String(data.functions)} funções</span>
      </div>
      <div className="result-body space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className={`badge badge-${String(data.verdict).includes("atenção") ? "red" : String(data.verdict) === "revisar" ? "amber" : "green"}`}>Veredito: {String(data.verdict)}</span>
          <span className="badge badge-gray">{findings.length} achado(s)</span>
          <span className="badge badge-gray">pontuação {String(data.score)}</span>
        </div>
        {findings.length ? (
          <ul className="space-y-1.5">
            {findings.map((f, index) => (
              <li key={`${f.line}-${f.rule}-${index}`} className="flex items-start gap-2.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5">
                <span className={`badge badge-${severityTone(f.severity)} mt-0.5`}>{severityLabel(f.severity)}</span>
                <div className="min-w-0 flex-1">
                  <div className="text-[12.5px] leading-relaxed text-[var(--text-soft)]">{f.message}</div>
                  <div className="mt-0.5 font-mono text-[11px] text-[var(--faint)]">linha {f.line} · {f.rule}</div>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="rounded-xl border border-[color-mix(in_srgb,var(--success)_25%,transparent)] bg-[color-mix(in_srgb,var(--success)_8%,transparent)] px-3 py-2.5 text-[12.5px] leading-relaxed text-[var(--success)]">
            Nenhum sinal de risco foi encontrado pelas regras estáticas. Ainda assim, execute testes e revisão humana.
          </p>
        )}
      </div>
    </div>
  );
}

function DocumentResult({ data }: { data: Record<string, unknown> }) {
  const headings = (data.headings as string[]) ?? [];
  const keySentences = (data.keySentences as string[]) ?? [];
  const outline = (data.outline as { heading: string; points: string[] }[]) ?? [];
  return (
    <div className="result-card">
      <div className="result-head">
        <span>Documento organizado</span>
        <span className="font-mono normal-case tracking-normal">{String(data.wordCount)} palavras · {String(data.readingMinutes)} min</span>
      </div>
      <div className="result-body space-y-3">
        <div className="text-[14px] font-bold text-[var(--text)]">{String(data.title)}</div>
        <div className="grid grid-cols-3 gap-2">
          <MiniStat label="Parágrafos" value={String(data.paragraphs)} />
          <MiniStat label="Títulos" value={headings.length} />
          <MiniStat label="Caracteres" value={String(data.characterCount)} />
        </div>
        {headings.length ? (
          <div>
            <div className="mb-1 text-[11px] font-bold uppercase tracking-[0.08em] text-[var(--muted)]">Títulos identificados</div>
            <div className="flex flex-wrap gap-1.5">
              {headings.map((h, i) => <span key={i} className="badge badge-gray">{h}</span>)}
            </div>
          </div>
        ) : null}
        {outline.length ? (
          <div className="space-y-1.5">
            {outline.slice(0, 6).map((section, i) => (
              <div key={i} className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2">
                <div className="text-[12.5px] font-semibold text-[var(--text)]">{i + 1}. {section.heading}</div>
                {section.points?.slice(0, 2).map((point, j) => <div key={j} className="mt-1 text-[12px] leading-relaxed text-[var(--muted)]">{point}</div>)}
              </div>
            ))}
          </div>
        ) : null}
        {keySentences.length ? (
          <div>
            <div className="mb-1.5 text-[11px] font-bold uppercase tracking-[0.08em] text-[var(--muted)]">Frases mais recorrentes</div>
            <ul className="space-y-1.5">
              {keySentences.map((sentence, i) => (
                <li key={i} className="flex gap-2 text-[12.5px] leading-relaxed text-[var(--text-soft)]">
                  <span className="font-mono text-[11px] text-[var(--accent-strong)]">{i + 1}.</span>
                  {sentence}
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </div>
    </div>
  );
}

function ThreadResult({ data }: { data: Record<string, unknown> }) {
  const steps = (data.steps as { id: string; title: string; status: string; agentName: string; requiresApproval: boolean }[]) ?? [];
  return (
    <div className="result-card">
      <div className="result-head">
        <span>Fio de Intenção</span>
        <span className={`badge badge-${threadTone(String(data.status))}`}>{threadLabel(String(data.status))}</span>
      </div>
      <div className="result-body space-y-3">
        <div className="text-[13.5px] font-bold text-[var(--text)]">{String(data.title)}</div>
        <div>
          <div className="mb-1.5 flex justify-between text-[11.5px] text-[var(--muted)]">
            <span>{String(data.completedSteps)} de {String(data.totalSteps)} etapa(s) concluída(s)</span>
            <span>{String(data.progress)}%</span>
          </div>
          <div className="h-1.5 overflow-hidden rounded-full bg-[var(--surface-3)]">
            <div className="h-full rounded-full bg-[linear-gradient(90deg,var(--accent),var(--accent-strong))]" style={{ width: `${Number(data.progress) || 0}%` }} />
          </div>
        </div>
        <ol className="space-y-1.5">
          {steps.map((step, index) => (
            <li key={step.id} className="flex items-start gap-2.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2">
              <span className="mt-0.5 font-mono text-[11px] text-[var(--faint)]">{String(index + 1).padStart(2, "0")}</span>
              <div className="min-w-0 flex-1">
                <div className="text-[12.5px] font-semibold text-[var(--text)]">{step.title}</div>
                <div className="mt-0.5 text-[11px] text-[var(--muted)]">{step.agentName}{step.requiresApproval ? " · exige aprovação" : ""}</div>
              </div>
              <span className={`badge badge-${stepTone(step.status)}`}>{stepLabel(step.status)}</span>
            </li>
          ))}
        </ol>
        <Link href={`/threads/${encodeURIComponent(String(data.id))}`} className="btn btn-secondary btn-sm">
          Abrir Fio de Intenção <ArrowUpRight size={14} />
        </Link>
      </div>
    </div>
  );
}

function StructuredResult({ structured }: { structured: Structured }) {
  const { kind, data } = structured;
  if (!data || typeof data !== "object") return null;
  const obj = data as Record<string, unknown>;

  if (kind === "math") {
    return (
      <div className="result-card">
        <div className="result-head"><span>Resultado matemático</span><span className="font-mono normal-case tracking-normal">math.evaluate</span></div>
        <div className="result-body">
          <div className="font-mono text-[12.5px] text-[var(--muted)]">{String(obj.expression)}</div>
          <div className="mt-1 text-[26px] font-extrabold tracking-[-0.03em] text-[var(--text)]">= {String(obj.formatted)}</div>
        </div>
      </div>
    );
  }
  if (kind === "csv") return <CsvResult data={obj} />;
  if (kind === "code") return <CodeResult data={obj} />;
  if (kind === "document") return <DocumentResult data={obj} />;
  if (kind === "thread") return <ThreadResult data={obj} />;

  if (kind === "json") {
    const fields = (obj.fields as { field: string; presence: number; types: string[] }[]) ?? [];
    return (
      <div className="result-card">
        <div className="result-head"><span>Estrutura JSON</span><span className="font-mono normal-case tracking-normal">{String(obj.rootType)}</span></div>
        <div className="result-body space-y-3">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <MiniStat label="Tipo raiz" value={String(obj.rootType)} />
            <MiniStat label="Nós" value={String(obj.nodeCount)} />
            <MiniStat label="Profundidade" value={String(obj.maxDepth)} />
            {obj.length !== undefined ? <MiniStat label="Itens" value={String(obj.length)} /> : null}
          </div>
          {Array.isArray(obj.keys) ? (
            <div className="flex flex-wrap gap-1.5">{(obj.keys as string[]).slice(0, 30).map((k) => <span key={k} className="badge badge-gray font-mono">{k}</span>)}</div>
          ) : null}
          {fields.length ? (
            <div className="overflow-x-auto rounded-xl border border-[var(--border)]">
              <table className="data-table">
                <thead><tr><th>Campo</th><th>Presença</th><th>Tipos</th></tr></thead>
                <tbody>
                  {fields.map((f) => (
                    <tr key={f.field}><td className="font-mono">{f.field}</td><td>{f.presence}%</td><td>{f.types.join(", ")}</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}
        </div>
      </div>
    );
  }

  if (kind === "memory_search") {
    const results = (obj.results as { id: string; layer: string; content: string; importance: number; updatedAt: string; score?: number }[]) ?? [];
    return (
      <div className="result-card">
        <div className="result-head"><span>Memórias recuperadas</span><span className="font-mono normal-case tracking-normal">{results.length} registro(s)</span></div>
        <div className="result-body space-y-2">
          {results.length ? results.map((m) => (
            <div key={m.id} className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5">
              <div className="mb-1 flex flex-wrap items-center gap-2">
                <span className={`badge badge-${layerTone(m.layer)}`}>{layerLabel(m.layer)}</span>
                <span className="text-[11px] text-[var(--muted)]">importância {m.importance}/5{m.score ? ` · relevância ${m.score}` : ""} · {formatRelative(m.updatedAt)}</span>
              </div>
              <p className="whitespace-pre-wrap break-words text-[12.5px] leading-relaxed text-[var(--text-soft)]">{m.content}</p>
            </div>
          )) : <p className="text-[12.5px] text-[var(--muted)]">Nenhum registro correspondente.</p>}
        </div>
      </div>
    );
  }

  if (kind === "memory_saved") {
    return (
      <div className="result-card">
        <div className="result-head"><span>Memória de longo prazo</span><span className="font-mono normal-case tracking-normal">{obj.deduplicated ? "atualizada" : "criada"}</span></div>
        <div className="result-body">
          <p className="whitespace-pre-wrap break-words text-[12.5px] leading-relaxed text-[var(--text-soft)]">{String(obj.content)}</p>
          <p className="mt-2 font-mono text-[10.5px] text-[var(--faint)]">id {String(obj.id)}</p>
        </div>
      </div>
    );
  }

  if (kind === "project") {
    return (
      <div className="result-card">
        <div className="result-head"><span>Projeto criado</span><span className="badge badge-green">ativo</span></div>
        <div className="result-body flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-[13.5px] font-bold text-[var(--text)]">{String(obj.name)}</div>
            <div className="mt-0.5 font-mono text-[10.5px] text-[var(--faint)]">id {String(obj.projectId)}</div>
          </div>
          <Link href={`/projects/${encodeURIComponent(String(obj.projectId))}`} className="btn btn-secondary btn-sm">
            Abrir projeto <ArrowUpRight size={14} />
          </Link>
        </div>
      </div>
    );
  }

  if (kind === "projects") {
    const projects = (obj.projects as { id: string; name: string; status: string; description?: string }[]) ?? [];
    return (
      <div className="result-card">
        <div className="result-head"><span>Projetos do workspace</span><span className="font-mono normal-case tracking-normal">{projects.length}</span></div>
        <div className="result-body grid gap-2 sm:grid-cols-2">
          {projects.map((p) => (
            <Link key={p.id} href={`/projects/${encodeURIComponent(p.id)}`} className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5 transition-colors hover:border-[var(--border-strong)]">
              <div className="flex items-center justify-between gap-2">
                <span className="truncate text-[12.5px] font-semibold text-[var(--text)]">{p.name}</span>
                <span className={`badge badge-${p.status === "archived" ? "gray" : "green"}`}>{p.status === "archived" ? "Arquivado" : "Ativo"}</span>
              </div>
              {p.description ? <p className="mt-1 line-clamp-2 text-[11.5px] leading-relaxed text-[var(--muted)]">{p.description}</p> : null}
            </Link>
          ))}
        </div>
      </div>
    );
  }

  if (kind === "providers") {
    const providers = (obj.providers as ProviderInfo[]) ?? [];
    return (
      <div className="result-card">
        <div className="result-head"><span>Provedores</span><span className="font-mono normal-case tracking-normal">padrão: {String(obj.defaultProvider)}</span></div>
        <div className="result-body grid gap-2 sm:grid-cols-2">
          {providers.map((p) => (
            <div key={p.id} className="flex items-center justify-between gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5">
              <div className="min-w-0">
                <div className="truncate text-[12.5px] font-semibold text-[var(--text)]">{p.name}</div>
                <div className="truncate font-mono text-[10.5px] text-[var(--faint)]">{p.model}</div>
              </div>
              <span className={`badge badge-${providerTone(p.status, p.enabled, p.hasKey)}`}>{providerStatusLabel(p.status, p.enabled, p.hasKey)}</span>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (kind === "capabilities") {
    return null;
  }

  return (
    <details className="result-card">
      <summary className="result-head cursor-pointer list-none"><span>Dados estruturados</span><ChevronDown size={14} /></summary>
      <div className="result-body"><pre className="code-block">{JSON.stringify(data, null, 2)}</pre></div>
    </details>
  );
}

function AssistantMessage({ message }: { message: ChatMessage }) {
  const meta = message.metadata ?? {};
  const agents = (meta.agents ?? []).filter(Boolean);
  const tools = meta.toolsUsed ?? [];
  const limitations = meta.limitations ?? [];
  const structured = meta.structured ?? null;
  const provider = meta.provider ?? "local";
  const routing = meta.routing ?? null;
  return (
    <div className="msg-assistant">
      <div className="flex items-start gap-3">
        <span className="msg-avatar mt-0.5">
          <LogoMark size={22} />
        </span>
        <div className="msg-bubble min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="msg-assistant-name">ORVYX</span>
            <span className="badge badge-gray !min-h-[20px] !px-2 !text-[10.5px]">{provider === "local" ? "motor local" : providerLabel(provider)}</span>
            {meta.intent ? <span className="text-[11px] text-[var(--faint)]">{intentLabel(meta.intent)}</span> : null}
            <span className="ml-auto text-[11px] text-[var(--faint)]">{formatRelative(message.createdAt)}</span>
          </div>
          {meta.notice ? (
            <div className="notice notice-warn mt-2.5 text-[12.5px]">
              <TriangleAlert size={15} className="mt-0.5 flex-none" />
              <span>{meta.notice}</span>
            </div>
          ) : null}
          <div className="prose-chat mt-1.5">{message.content}</div>
          {structured ? (
            <div className="mt-3">
              <StructuredResult structured={structured} />
            </div>
          ) : null}
          {routing ? <RoutingTrace routing={routing} /> : null}
          {limitations.filter((l) => l !== meta.notice).length ? (
            <ul className="mt-2.5 space-y-1 text-[11.5px] leading-relaxed text-[var(--faint)]">
              {limitations.filter((l) => l !== meta.notice).map((limitation, index) => (
                <li key={index}>Limitação: {limitation}</li>
              ))}
            </ul>
          ) : null}
          {agents.length || tools.length ? (
            <details className="group mt-3 rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)]">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-3 py-2 text-[11.5px] font-semibold text-[var(--muted)]">
                <span>Agentes e ferramentas ({agents.length} agente(s){tools.length ? `, ${tools.length} ferramenta(s)` : ""})</span>
                <ChevronDown size={14} className="transition-transform group-open:rotate-180" />
              </summary>
              <div className="space-y-2 border-t border-[var(--border)] px-3 py-2.5">
                <div className="flex flex-wrap gap-1.5">
                  {agents.map((agent, index) => (
                    <span key={`${agent.id}-${index}`} className={`badge badge-${agentTone(agent.status)}`}>{agent.name}</span>
                  ))}
                </div>
                <ul className="space-y-1.5">
                  {agents.map((agent, index) => (
                    <li key={`${agent.id}-row-${index}`} className="text-[11.5px] leading-relaxed text-[var(--muted)]">
                      <span className="font-semibold text-[var(--text-soft)]">{agent.name}</span> · {agent.role}: {agent.summary}
                    </li>
                  ))}
                </ul>
                {tools.length ? (
                  <div className="flex flex-wrap gap-1.5 border-t border-[var(--border)] pt-2">
                    {tools.map((tool) => <span key={tool} className="badge badge-gray font-mono !text-[10.5px]">{tool}</span>)}
                  </div>
                ) : null}
              </div>
            </details>
          ) : null}
        </div>
      </div>
    </div>
  );
}

/* ============================================================
   Chat principal
   ============================================================ */
export function ChatView({ initialConversationId }: { initialConversationId: string | null }) {
  const [conversations, setConversations] = useState<ConversationItem[]>([]);
  const [conversationId, setConversationId] = useState<string | null>(initialConversationId);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [providers, setProviders] = useState<ProviderInfo[]>([]);
  const [provider, setProvider] = useState("auto");
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [loadingMessages, setLoadingMessages] = useState(Boolean(initialConversationId));
  const [error, setError] = useState<string | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<ConversationItem | null>(null);
  const [deleting, setDeleting] = useState(false);

  const abortRef = useRef<AbortController | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const sendingRef = useRef(false);

  const refreshConversations = useCallback(async () => {
    try {
      const data = await api<{ conversations: ConversationItem[] }>("/api/conversations");
      setConversations(data.conversations);
    } catch {
      // A lista lateral não deve bloquear o chat.
    }
  }, []);

  const loadConversation = useCallback(async (id: string) => {
    setLoadingMessages(true);
    setError(null);
    try {
      const data = await api<{ conversation: ConversationItem; messages: ChatMessage[] }>(`/api/conversations/${encodeURIComponent(id)}`);
      setConversationId(data.conversation.id);
      setMessages(data.messages.map((m) => ({ ...m, metadata: m.metadata ?? {} })));
      window.history.replaceState({}, "", `/chat?c=${data.conversation.id}`);
    } catch (err) {
      setError(errorMessage(err));
      setConversationId(null);
      setMessages([]);
      window.history.replaceState({}, "", "/chat");
    } finally {
      setLoadingMessages(false);
    }
  }, []);

  const resetConversation = useCallback(() => {
    setConversationId(null);
    setMessages([]);
    setError(null);
    setInput("");
    window.history.replaceState({}, "", "/chat");
    window.setTimeout(() => textareaRef.current?.focus(), 50);
  }, []);

  useEffect(() => {
    // Carga inicial assíncrona: histórico e provedores.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void refreshConversations();
    api<{ providers: ProviderInfo[] }>("/api/providers")
      .then((data) => setProviders(data.providers))
      .catch(() => undefined);
  }, [refreshConversations]);

  useEffect(() => {
    if (initialConversationId) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      void loadConversation(initialConversationId);
    } else if (!sendingRef.current) {
      resetConversation();
    }
    // Apenas mudanças na conversa pedida pela navegação disparam este efeito.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialConversationId]);

  useEffect(() => {
    const node = scrollRef.current;
    if (!node || (!messages.length && !sending)) return;
    endRef.current?.scrollIntoView({ block: "end", behavior: "smooth" });
  }, [messages, sending]);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 180)}px`;
  }, [input]);

  const currentConversation = conversations.find((c) => c.id === conversationId);

  async function send() {
    const text = input.trim();
    if (!text || sendingRef.current) return;
    setError(null);
    const tempId = `local-${Date.now()}`;
    const tempMessage: ChatMessage = { id: tempId, role: "user", content: text, metadata: {}, createdAt: new Date().toISOString(), local: true };
    setMessages((prev) => [...prev, tempMessage]);
    setInput("");
    setSending(true);
    sendingRef.current = true;
    const controller = new AbortController();
    abortRef.current = controller;
    let timedOut = false;
    const timeoutHandle = window.setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, 75_000);
    try {
      const result = await api<{ conversation: ConversationItem; userMessage: ChatMessage; assistantMessage: ChatMessage }>("/api/chat", {
        method: "POST",
        body: { conversationId: conversationId ?? undefined, message: text, provider },
        signal: controller.signal,
      });
      setConversationId(result.conversation.id);
      window.history.replaceState({}, "", `/chat?c=${result.conversation.id}`);
      setMessages((prev) => [
        ...prev.filter((m) => m.id !== tempId && m.id !== result.userMessage.id),
        { ...result.userMessage, metadata: {} },
        { ...result.assistantMessage, metadata: result.assistantMessage.metadata ?? {} },
      ]);
      void refreshConversations();
    } catch (err) {
      if (timedOut) {
        setError("Tempo limite de espera excedido (75s). Se o servidor já concluiu, reabra a conversa antes de reenviar.");
        setInput(text);
        void refreshConversations();
      } else if (isAbortError(err)) {
        setError("Operação cancelada neste dispositivo. Se o servidor já concluiu, a resposta aparece ao reabrir a conversa.");
        void refreshConversations();
      } else {
        setError(errorMessage(err));
        setMessages((prev) => prev.filter((m) => m.id !== tempId));
        setInput(text);
      }
    } finally {
      window.clearTimeout(timeoutHandle);
      sendingRef.current = false;
      abortRef.current = null;
      setSending(false);
      textareaRef.current?.focus();
    }
  }

  function stop() {
    abortRef.current?.abort();
  }

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      void send();
    }
  }

  function applySuggestion(prompt: string) {
    setInput(prompt);
    window.setTimeout(() => {
      const el = textareaRef.current;
      el?.focus();
      if (el) el.setSelectionRange(prompt.length, prompt.length);
    }, 30);
  }

  async function onFileSelected(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (file.size > MAX_ATTACH_BYTES) {
      setError(`O arquivo "${file.name}" excede 100 KB. Para arquivos maiores, guarde-o em um projeto.`);
      return;
    }
    const text = await file.text();
    const ext = file.name.toLowerCase().split(".").pop() ?? "";
    let block = "";
    if (ext === "csv" || ext === "tsv") block = `Analise este CSV (${file.name}):\n\n\`\`\`csv\n${text.trim()}\n\`\`\``;
    else if (ext === "json") block = `Analise este JSON (${file.name}):\n\n\`\`\`json\n${text.trim()}\n\`\`\``;
    else if (["ts", "tsx", "js", "jsx", "py", "css", "html", "sql"].includes(ext)) block = `Analise este código (${file.name}):\n\n\`\`\`${ext}\n${text.trim()}\n\`\`\``;
    else block = `Organize este documento (${file.name}):\n\n\`\`\`markdown\n${text.trim()}\n\`\`\``;
    setInput((prev) => (prev.trim() ? `${prev.trim()}\n\n${block}` : block));
    setError(null);
    window.setTimeout(() => textareaRef.current?.focus(), 30);
  }

  async function confirmDelete() {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    try {
      await api(`/api/conversations/${encodeURIComponent(deleteTarget.id)}`, { method: "DELETE" });
      if (deleteTarget.id === conversationId) resetConversation();
      setDeleteTarget(null);
      void refreshConversations();
    } catch (err) {
      setError(errorMessage(err));
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  }

  function renderHistory(inDrawer: boolean) {
    return (
      <div className="flex min-h-0 flex-1 flex-col">
        <div className="flex items-center justify-between gap-2 px-2 pb-2">
          <span className="text-[10.5px] font-bold uppercase tracking-[0.14em] text-[var(--faint)]">Conversas</span>
          <button type="button" onClick={() => { resetConversation(); setHistoryOpen(false); }} className="btn btn-ghost btn-sm !h-8 !px-2">
            <SquarePen size={14} /> Nova
          </button>
        </div>
        <div className="min-h-0 flex-1 space-y-1 overflow-y-auto px-1">
          {conversations.length ? (
            conversations.map((conversation) => {
              const active = conversation.id === conversationId;
              return (
                <div key={conversation.id} className={`group flex items-center gap-1 rounded-xl border transition-colors ${active ? "border-[color-mix(in_srgb,var(--accent)_28%,transparent)] bg-[var(--accent-soft)]" : "border-transparent hover:bg-[var(--surface-2)]"}`}>
                  <button
                    type="button"
                    onClick={() => { if (!sendingRef.current) { void loadConversation(conversation.id); setHistoryOpen(false); } }}
                    disabled={sending}
                    className="min-w-0 flex-1 px-3 py-2.5 text-left disabled:opacity-60"
                  >
                    <span className={`block truncate text-[12.5px] font-semibold ${active ? "text-[var(--text)]" : "text-[var(--text-soft)]"}`}>{conversation.title}</span>
                    <span className="mt-0.5 block truncate text-[11px] text-[var(--faint)]">{conversation.messageCount ?? 0} mensagens · {formatRelative(conversation.updatedAt)}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(conversation)}
                    disabled={sending}
                    className="mr-1.5 grid h-7 w-7 flex-none place-items-center rounded-lg text-[var(--faint)] opacity-100 transition-colors hover:bg-[color-mix(in_srgb,var(--danger)_12%,transparent)] hover:text-[var(--danger)] disabled:opacity-40 lg:opacity-0 lg:group-hover:opacity-100"
                    aria-label={`Excluir conversa ${conversation.title}`}
                    title="Excluir conversa"
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              );
            })
          ) : (
            <p className="px-3 py-6 text-center text-[12px] leading-relaxed text-[var(--muted)]">Nenhuma conversa ainda. Envie uma mensagem para começar.</p>
          )}
        </div>
        {inDrawer ? (
          <button type="button" onClick={() => setHistoryOpen(false)} className="btn btn-secondary mt-3 w-full">
            <X size={15} /> Fechar histórico
          </button>
        ) : null}
      </div>
    );
  }

  return (
    <div className="chat-page">
      <div className="chat-layout">
        <aside className="chat-sidebar p-3" aria-label="Histórico de conversas">
          {renderHistory(false)}
        </aside>

        {historyOpen ? (
          <>
            <div className="fixed inset-0 z-[70] bg-black/60 backdrop-blur-sm min-[1180px]:hidden" onClick={() => setHistoryOpen(false)} aria-hidden="true" />
            <aside className="fixed inset-y-0 left-0 z-[71] flex w-[min(320px,88vw)] flex-col border-r border-[var(--border)] bg-[var(--bg-elevated)] p-3 shadow-[var(--shadow-pop)] min-[1180px]:hidden" role="dialog" aria-modal="true" aria-label="Histórico de conversas">
              {renderHistory(true)}
            </aside>
          </>
        ) : null}

        <section className="chat-main" aria-label="Conversa com a ORVYX">
          <header className="chat-head">
            <div className="flex min-w-0 items-center gap-1.5">
              <button type="button" className="btn btn-ghost btn-icon min-[1180px]:hidden" onClick={() => setHistoryOpen(true)} aria-label="Abrir histórico de conversas" title="Histórico">
                <PanelLeft size={18} />
              </button>
              <div className="min-w-0">
                <h1 className="truncate text-[14px] font-bold tracking-[-0.01em] text-[var(--text)] md:text-[15px]">{currentConversation?.title ?? "Nova conversa"}</h1>
                <p className="hidden text-[11.5px] text-[var(--muted)] sm:block">
                  {conversationId ? `${messages.length} mensagem(ns) · histórico persistente` : "Roteamento adaptativo pronto · motor local sempre disponível"}
                </p>
              </div>
            </div>
            <div className="flex flex-none items-center gap-1.5">
              <label htmlFor="engine-select" className="sr-only">
                Motor de resposta
              </label>
              <select
                id="engine-select"
                className="select input-sm !h-9 w-[128px] !rounded-[10px] !py-0 !text-[12px] sm:w-[172px]"
                value={provider}
                onChange={(event) => setProvider(event.target.value)}
                title="Como a ORVYX escolhe o motor nesta conversa. Automático usa roteamento adaptativo; Local First tenta o motor local antes de provedores externos; uma escolha manual prioriza aquele provedor."
              >
                <option value="auto">Automático (adaptativo)</option>
                <option value="local_first">Local First</option>
                <option value="local">Somente motor local</option>
                {providers
                  .filter((p) => p.id !== "local")
                  .map((p) => (
                    <option key={p.id} value={p.id} disabled={!p.available}>
                      {p.name}{p.available ? "" : " — não configurado"}
                    </option>
                  ))}
              </select>
              <button type="button" className="btn btn-secondary btn-icon hidden sm:inline-flex" onClick={() => { if (!sending) resetConversation(); }} disabled={sending} aria-label="Nova conversa" title="Nova conversa">
                <Plus size={17} />
              </button>
            </div>
          </header>

          <div className="chat-scroll" ref={scrollRef}>
            <div className="chat-thread-inner">
              {loadingMessages ? (
                <div className="flex items-center justify-center gap-2 py-16 text-[13px] text-[var(--muted)]">
                  <Spinner /> Carregando conversa...
                </div>
              ) : null}

              {!loadingMessages && !messages.length ? (
                <div className="flex flex-col items-center justify-center py-6 text-center sm:py-10">
                  <span className="grid h-14 w-14 place-items-center rounded-[18px] border border-[var(--border-strong)] bg-[var(--surface)] shadow-[var(--shadow-card)]">
                    <LogoMark size={38} />
                  </span>
                  <h2 className="mt-5 text-[22px] font-extrabold tracking-[-0.035em] sm:text-[26px]">O que vamos executar?</h2>
                  <p className="mt-2 max-w-[520px] text-[13.5px] leading-relaxed text-[var(--muted)]">
                    O motor local executa matemática, análise de CSV e JSON, revisão estática de código, memória, projetos e Fios de Intenção. Para respostas de texto livre, ative um provedor externo em Provedores; o Smart Router escolhe o motor mais adequado a cada tarefa.
                  </p>
                  <div className="mt-6 grid w-full max-w-[680px] grid-cols-1 gap-2 sm:grid-cols-2">
                    {SUGGESTIONS.map((item) => (
                      <button key={item.label} type="button" onClick={() => applySuggestion(item.prompt)} className="inset group flex items-center gap-3 px-3.5 py-3 text-left transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--surface-2)]">
                        <span className="grid h-9 w-9 flex-none place-items-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent-strong)]">
                          <item.icon size={17} />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block text-[12.5px] font-semibold text-[var(--text)]">{item.label}</span>
                          <span className="block truncate font-mono text-[11px] text-[var(--muted)]">{item.prompt.split("\n")[0]}</span>
                        </span>
                      </button>
                    ))}
                  </div>
                  <p className="mt-4 text-[11.5px] text-[var(--faint)]">Dica: anexe um arquivo .csv, .json, .md ou de código pelo clipe. Também funciona colando o conteúdo.</p>
                </div>
              ) : null}

              {messages.map((message) =>
                message.role === "user" ? (
                  <div key={message.id} className="flex justify-end">
                    <div className="msg-user">{message.content}</div>
                  </div>
                ) : (
                  <AssistantMessage key={message.id} message={message} />
                ),
              )}

              {sending ? (
                <div className="msg-assistant animate-in">
                  <div className="flex items-start gap-3">
                    <span className="msg-avatar mt-0.5">
                      <LogoMark size={22} />
                    </span>
                    <div className="pt-1">
                      <div className="flex items-center gap-2 text-[12px] font-semibold text-[var(--muted)]">
                        <span className="typing-dots"><i /><i /><i /></span>
                        ORVYX está processando...
                      </div>
                      <p className="mt-1 text-[11.5px] text-[var(--faint)]">Tarefas determinísticas rodam no motor local. Provedores externos podem levar alguns segundos.</p>
                    </div>
                  </div>
                </div>
              ) : null}
              <div ref={endRef} />
            </div>
          </div>

          <div className="chat-composer-wrap">
            {error ? (
              <div className="form-error mx-auto mb-2 !max-w-[820px]" role="alert">
                <TriangleAlert size={16} className="mt-0.5 flex-none" />
                <span className="min-w-0 flex-1 break-words">{error}</span>
                <button type="button" onClick={() => setError(null)} className="flex-none text-current/70 hover:text-current" aria-label="Fechar aviso">
                  <X size={15} />
                </button>
              </div>
            ) : null}
            <div className="chat-composer">
              <textarea
                ref={textareaRef}
                value={input}
                onChange={(event) => setInput(event.target.value)}
                onKeyDown={onKeyDown}
                placeholder="Descreva a tarefa, cole um CSV ou peça um plano..."
                rows={1}
                aria-label="Mensagem para a ORVYX"
                disabled={sending}
              />
              <div className="chat-toolbar">
                <div className="flex items-center gap-1">
                  <input ref={fileInputRef} type="file" accept=".csv,.tsv,.json,.txt,.md,.ts,.tsx,.js,.jsx,.py,.css,.html,.sql" className="hidden" onChange={onFileSelected} />
                  <button type="button" className="btn btn-ghost btn-icon btn-sm" onClick={() => fileInputRef.current?.click()} disabled={sending} aria-label="Anexar arquivo de texto" title="Anexar CSV, JSON, texto ou código (até 100 KB)">
                    <Paperclip size={16} />
                  </button>
                  <span className="hidden text-[11px] text-[var(--faint)] sm:inline">Enter envia · Shift+Enter quebra linha</span>
                </div>
                {sending ? (
                  <button type="button" onClick={stop} className="btn btn-secondary btn-sm" aria-label="Cancelar operação">
                    <StopCircle size={15} /> Cancelar
                  </button>
                ) : (
                  <button type="button" onClick={() => void send()} disabled={!input.trim()} className="btn btn-primary btn-sm !h-9 !px-3.5" aria-label="Enviar mensagem">
                    Enviar <ArrowUpRight size={15} />
                  </button>
                )}
              </div>
            </div>
            <p className="mx-auto mt-2 max-w-[820px] px-1 text-center text-[10.5px] leading-relaxed text-[var(--faint)]">
              No modo automático, a ORVYX escolhe entre o motor local e provedores externos ativos pela adequação à tarefa. O motor local é determinístico e não inventa execução. Provedores externos recebem apenas o contexto necessário e não recebem segredos evidentes.
            </p>
          </div>
        </section>
      </div>

      <Modal open={Boolean(deleteTarget)} onClose={() => { if (!deleting) setDeleteTarget(null); }} title="Excluir conversa" subtitle="As mensagens e a memória de curto prazo desta conversa serão removidas. Fios de Intenção criados continuam preservados.">
        <p className="text-[13.5px] leading-relaxed text-[var(--text-soft)]">
          Tem certeza de que deseja excluir <strong className="text-[var(--text)]">{deleteTarget?.title}</strong>? Esta ação não pode ser desfeita.
        </p>
        <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button type="button" className="btn btn-secondary" onClick={() => setDeleteTarget(null)} disabled={deleting}>
            Cancelar
          </button>
          <button type="button" className="btn btn-danger" onClick={() => void confirmDelete()} disabled={deleting}>
            {deleting ? <Spinner size={15} /> : <Trash2 size={15} />} Excluir conversa
          </button>
        </div>
      </Modal>
    </div>
  );
}
