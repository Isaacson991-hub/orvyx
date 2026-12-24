/**
 * Safe arithmetic evaluator. No eval(), no Function(), no dynamic code.
 * Supports + - * / % ^, parentheses, unary signs and a small function set.
 */
type Token =
  | { type: "number"; value: number; pos: number }
  | { type: "ident"; value: string; pos: number }
  | { type: "op"; value: string; pos: number }
  | { type: "lparen"; pos: number }
  | { type: "rparen"; pos: number }
  | { type: "comma"; pos: number };

const FUNCTIONS: Record<string, { arity: number | "variadic"; fn: (...args: number[]) => number }> = {
  sqrt: { arity: 1, fn: Math.sqrt },
  cbrt: { arity: 1, fn: Math.cbrt },
  abs: { arity: 1, fn: Math.abs },
  sin: { arity: 1, fn: Math.sin },
  cos: { arity: 1, fn: Math.cos },
  tan: { arity: 1, fn: Math.tan },
  log: { arity: 1, fn: Math.log10 },
  log10: { arity: 1, fn: Math.log10 },
  log2: { arity: 1, fn: Math.log2 },
  ln: { arity: 1, fn: Math.log },
  exp: { arity: 1, fn: Math.exp },
  floor: { arity: 1, fn: Math.floor },
  ceil: { arity: 1, fn: Math.ceil },
  round: { arity: 1, fn: Math.round },
  pow: { arity: 2, fn: Math.pow },
  min: { arity: "variadic", fn: Math.min },
  max: { arity: "variadic", fn: Math.max },
};

const CONSTANTS: Record<string, number> = { pi: Math.PI, e: Math.E, tau: Math.PI * 2 };

export class MathEvaluationError extends Error {}

function tokenize(input: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  while (i < input.length) {
    const ch = input[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    if (/[0-9.]/.test(ch)) {
      const start = i;
      let dots = 0;
      while (i < input.length && /[0-9.]/.test(input[i])) {
        if (input[i] === ".") dots++;
        i++;
      }
      const raw = input.slice(start, i);
      if (dots > 1 || raw === ".") throw new MathEvaluationError(`Número inválido em "${raw}".`);
      const value = Number(raw);
      if (!Number.isFinite(value)) throw new MathEvaluationError(`Número inválido em "${raw}".`);
      tokens.push({ type: "number", value, pos: start });
      continue;
    }
    if (/[a-zA-Z_]/.test(ch)) {
      const start = i;
      while (i < input.length && /[a-zA-Z0-9_]/.test(input[i])) i++;
      tokens.push({ type: "ident", value: input.slice(start, i).toLowerCase(), pos: start });
      continue;
    }
    if (ch === "*" && input[i + 1] === "*") {
      // Aceita a notação comum ** como sinônimo de ^ (ex.: 2 ** 10).
      tokens.push({ type: "op", value: "^", pos: i });
      i += 2;
      continue;
    }
    if ("+-*/%^".includes(ch)) {
      tokens.push({ type: "op", value: ch, pos: i++ });
      continue;
    }
    if (ch === "(") {
      tokens.push({ type: "lparen", pos: i++ });
      continue;
    }
    if (ch === ")") {
      tokens.push({ type: "rparen", pos: i++ });
      continue;
    }
    if (ch === ",") {
      tokens.push({ type: "comma", pos: i++ });
      continue;
    }
    throw new MathEvaluationError(`Caractere não permitido: "${ch}". Use apenas números, operadores e funções suportadas.`);
  }
  return tokens;
}

class Parser {
  private index = 0;
  constructor(private readonly tokens: Token[]) {}

  private peek(): Token | undefined {
    return this.tokens[this.index];
  }

  private take(): Token {
    const token = this.tokens[this.index++];
    if (!token) throw new MathEvaluationError("Expressão incompleta.");
    return token;
  }

  parse(): number {
    if (!this.tokens.length) throw new MathEvaluationError("Informe uma expressão matemática.");
    const value = this.expression();
    if (this.index < this.tokens.length) {
      const token = this.peek()!;
      throw new MathEvaluationError(`Trecho inesperado na posição ${token.pos + 1}.`);
    }
    return value;
  }

  private expression(): number {
    let value = this.term();
    for (;;) {
      const token = this.peek();
      if (token?.type === "op" && (token.value === "+" || token.value === "-")) {
        this.index++;
        const right = this.term();
        value = token.value === "+" ? value + right : value - right;
      } else break;
    }
    return value;
  }

  private term(): number {
    let value = this.unary();
    for (;;) {
      const token = this.peek();
      if (token?.type === "op" && ["*", "/", "%"].includes(token.value)) {
        this.index++;
        const right = this.unary();
        if ((token.value === "/" || token.value === "%") && right === 0) {
          throw new MathEvaluationError("Divisão por zero não é permitida.");
        }
        value = token.value === "*" ? value * right : token.value === "/" ? value / right : value % right;
      } else break;
    }
    return value;
  }

  private unary(): number {
    const token = this.peek();
    if (token?.type === "op" && (token.value === "+" || token.value === "-")) {
      this.index++;
      const value = this.unary();
      return token.value === "-" ? -value : value;
    }
    return this.power();
  }

  private power(): number {
    const base = this.primary();
    const token = this.peek();
    if (token?.type === "op" && token.value === "^") {
      this.index++;
      const exponent = this.unary();
      return Math.pow(base, exponent);
    }
    return base;
  }

  private primary(): number {
    const token = this.take();
    if (token.type === "number") return token.value;
    if (token.type === "lparen") {
      const value = this.expression();
      const close = this.take();
      if (close.type !== "rparen") throw new MathEvaluationError("Parêntese não fechado.");
      return value;
    }
    if (token.type === "ident") {
      if (token.value in CONSTANTS) return CONSTANTS[token.value];
      const fn = FUNCTIONS[token.value];
      if (!fn) throw new MathEvaluationError(`Função ou constante desconhecida: "${token.value}".`);
      const open = this.take();
      if (open.type !== "lparen") throw new MathEvaluationError(`Use parênteses após "${token.value}", por exemplo ${token.value}(9).`);
      const args: number[] = [];
      if (this.peek()?.type === "rparen") {
        this.index++;
      } else {
        for (;;) {
          args.push(this.expression());
          const next = this.take();
          if (next.type === "rparen") break;
          if (next.type !== "comma") throw new MathEvaluationError("Argumentos devem ser separados por vírgula.");
        }
      }
      if (fn.arity === "variadic") {
        if (!args.length) throw new MathEvaluationError(`${token.value} precisa de pelo menos um argumento.`);
      } else if (args.length !== fn.arity) {
        throw new MathEvaluationError(`${token.value} espera ${fn.arity} argumento(s), recebeu ${args.length}.`);
      }
      return fn.fn(...args);
    }
    throw new MathEvaluationError(`Token inesperado na posição ${token.pos + 1}.`);
  }
}

export function evaluateExpression(expression: string): number {
  const clean = expression.trim();
  if (clean.length > 300) throw new MathEvaluationError("Expressão longa demais (máximo de 300 caracteres).");
  const result = new Parser(tokenize(clean)).parse();
  if (typeof result !== "number" || Number.isNaN(result)) throw new MathEvaluationError("O resultado não é um número válido.");
  if (!Number.isFinite(result)) throw new MathEvaluationError("O resultado é infinito ou grande demais.");
  return Object.is(result, -0) ? 0 : result;
}

export function formatNumber(value: number): string {
  if (Number.isInteger(value) && Math.abs(value) < 1e15) return String(value);
  return Number(value.toPrecision(12)).toString();
}
