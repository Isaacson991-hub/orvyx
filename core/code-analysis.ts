/** Heuristic static analysis. Real, deterministic checks — not a compiler or a semantic parser. */

export interface CodeFinding {
  severity: "high" | "medium" | "low" | "info";
  line: number;
  rule: string;
  message: string;
}

export interface CodeAnalysis {
  language: string;
  lines: number;
  nonEmptyLines: number;
  functions: number;
  classes: number;
  imports: number;
  maxLineLength: number;
  score: number;
  verdict: "atenção" | "revisar" | "sem achados relevantes";
  findings: CodeFinding[];
  limits: string[];
}

export function guessLanguage(code: string, hint?: string): string {
  const h = (hint || "").toLowerCase();
  if (h.includes("python") || h === "py") return "python";
  if (h.includes("typescript") || h === "ts" || h === "tsx") return "typescript";
  if (h.includes("javascript") || h === "js" || h === "jsx") return "javascript";
  if (h.includes("sql")) return "sql";
  if (h.includes("html")) return "html";
  if (h.includes("css")) return "css";
  if (/^\s*(def |from \w+ import|import \w+\s*$)/m.test(code)) return "python";
  if (/(interface |type \w+ =|:\s*(string|number|boolean)\b)/.test(code)) return "typescript";
  if (/(=>|function |const |let |console\.)/.test(code)) return "javascript";
  if (/<\/?[a-z][\s\S]*>/i.test(code) && /<html|<div|<body/i.test(code)) return "html";
  return hint || "texto";
}

function stripStringsAndComments(code: string): string {
  return code
    .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, " "))
    .replace(/\/\/[^\n]*/g, "")
    .replace(/#[^\n]*/g, "")
    .replace(/'(?:\\.|[^'\\\n])*'|"(?:\\.|[^"\\\n])*"|`(?:\\.|[^`\\])*`/g, "''");
}

export function analyzeCode(code: string, languageHint?: string): CodeAnalysis {
  const text = code.replace(/\r\n/g, "\n");
  if (!text.trim()) throw new Error("Nenhum código para analisar.");
  if (text.length > 200_000) throw new Error("O código excede o limite de 200 mil caracteres.");
  const language = guessLanguage(text, languageHint);
  const lines = text.split("\n");
  const findings: CodeFinding[] = [];
  const jsLike = ["javascript", "typescript"].includes(language);

  const push = (severity: CodeFinding["severity"], line: number, rule: string, message: string) => {
    findings.push({ severity, line, rule, message });
  };

  const secretRegex = /\b(api[_-]?key|secret|password|passwd|token|access[_-]?key)\b\s*[:=]\s*['"`][^'"`\s]{8,}['"`]/i;
  const assignmentRegex = /\b\w+\s*=\s*['"`][^'"`\s]{8,}['"`]/;

  lines.forEach((raw, idx) => {
    const lineNo = idx + 1;
    const line = raw;
    const trimmed = line.trim();
    if (!trimmed) return;

    if (secretRegex.test(line)) push("high", lineNo, "hardcoded-secret", "Possível segredo escrito diretamente no código. Use variáveis de ambiente.");
    else if (/\b(password|passwd|secret|token|api[_-]?key)\b/i.test(line) && assignmentRegex.test(line)) {
      push("high", lineNo, "hardcoded-secret", "Possível credencial atribuída como texto literal. Use variáveis de ambiente.");
    }
    if (/\beval\s*\(|new\s+Function\s*\(/.test(line)) push("high", lineNo, "dynamic-execution", "Uso de eval/Function permite execução arbitrária de código.");
    if (/(innerHTML|outerHTML|document\.write)\s*=/.test(line)) push("medium", lineNo, "unsafe-dom", "Inserção direta de HTML pode abrir caminho para XSS. Prefira textContent ou sanitização.");
    if (/\b(SELECT|INSERT|UPDATE|DELETE)\b[^\n]*(\+\s*\w+|\$\{)/i.test(line)) push("high", lineNo, "sql-concatenation", "Possível concatenação de valores em SQL. Use consultas parametrizadas.");
    if (/\bexec\s*\(\s*[^'"]/.test(line) && language === "python") push("high", lineNo, "dynamic-execution", "exec() com entrada dinâmica pode executar código arbitrário.");
    if (/\b(shell\s*=\s*True|os\.system\s*\(|subprocess\.(call|run|Popen)\s*\()/.test(line)) push("medium", lineNo, "shell-execution", "Execução de shell detectada. Valide e isole qualquer entrada externa.");
    if (jsLike && /(^|[^=!])==([^=]|$)|!=[^=]/.test(trimmed) && !trimmed.startsWith("//")) push("low", lineNo, "loose-equality", "Comparação com ==/!= pode converter tipos. Prefira ===/!==.");
    if (jsLike && /\bvar\s+\w+/.test(line)) push("low", lineNo, "var-declaration", "Prefira const ou let a var.");
    if (/\b(TODO|FIXME|HACK)\b/.test(line)) push("info", lineNo, "todo", `Marcador ${trimmed.match(/\b(TODO|FIXME|HACK)\b/)?.[1]} encontrado.`);
    if (/\bconsole\.(log|debug)\s*\(/.test(line) || /\bprint\s*\(/.test(line)) push("info", lineNo, "debug-output", "Saída de depuração encontrada. Remova antes da produção.");
    if (line.length > 160) push("info", lineNo, "long-line", `Linha com ${line.length} caracteres. Divida para melhorar a leitura.`);
  });

  // Empty catch / except blocks (simple heuristic).
  const joined = text.replace(/\r/g, "");
  const emptyCatch = /\bcatch\s*(\([^)]*\))?\s*\{\s*\}/g;
  let match: RegExpExecArray | null;
  while ((match = emptyCatch.exec(joined))) {
    const line = joined.slice(0, match.index).split("\n").length;
    push("medium", line, "empty-catch", "Bloco catch vazio esconde erros. Registre ou trate a falha.");
  }
  const emptyExcept = /\bexcept[^\n]*:\s*\n\s*pass\b/g;
  while ((match = emptyExcept.exec(joined))) {
    const line = joined.slice(0, match.index).split("\n").length;
    push("medium", line, "empty-except", "except seguido de pass esconde erros. Registre ou trate a falha.");
  }

  // Bracket balance after removing strings and comments.
  const stripped = stripStringsAndComments(text);
  const pairs: Record<string, string> = { ")": "(", "]": "[", "}": "{" };
  const stack: { ch: string; pos: number }[] = [];
  let imbalance: { line: number; message: string } | null = null;
  for (let i = 0; i < stripped.length && !imbalance; i++) {
    const ch = stripped[i];
    if ("([{".includes(ch)) stack.push({ ch, pos: i });
    else if (")]}".includes(ch)) {
      const top = stack.pop();
      if (!top || top.ch !== pairs[ch]) {
        imbalance = { line: stripped.slice(0, i).split("\n").length, message: `Delimitador "${ch}" sem par correspondente.` };
      }
    }
  }
  if (!imbalance && stack.length) {
    const top = stack[stack.length - 1];
    imbalance = { line: stripped.slice(0, top.pos).split("\n").length, message: `Delimitador "${top.ch}" aberto sem fechamento.` };
  }
  if (imbalance) push("high", imbalance.line, "unbalanced-delimiters", imbalance.message);

  const nonEmptyLines = lines.filter((line) => line.trim()).length;
  const functions = (text.match(/\b(function\s+\w+|\bdef\s+\w+|=>\s*[{(]|^\s*(public|private|protected)?\s*(async\s+)?\w+\s*\([^)]*\)\s*\{)/gm) || []).length;
  const classes = (text.match(/\bclass\s+\w+/g) || []).length;
  const imports = (text.match(/^\s*(import\s|from\s+\w+\s+import|#include\s|const\s+\w+\s*=\s*require\()/gm) || []).length;
  const maxLineLength = lines.reduce((max, line) => Math.max(max, line.length), 0);
  const weights: Record<CodeFinding["severity"], number> = { high: 10, medium: 4, low: 1, info: 0 };
  const score = findings.reduce((acc, finding) => acc + weights[finding.severity], 0);
  const highCount = findings.filter((f) => f.severity === "high").length;
  const mediumCount = findings.filter((f) => f.severity === "medium").length;
  const verdict: CodeAnalysis["verdict"] = highCount > 0 ? "atenção" : score > 0 ? "revisar" : "sem achados relevantes";

  return {
    language,
    lines: lines.length,
    nonEmptyLines,
    functions,
    classes,
    imports,
    maxLineLength,
    score,
    verdict,
    findings: findings.sort((a, b) => a.line - b.line),
    limits: [
      "Análise estática por heurísticas e expressões regulares; não substitui compilador, linter ou testes.",
      "Não há análise de fluxo de dados nem execução do código.",
    ],
  };
}
