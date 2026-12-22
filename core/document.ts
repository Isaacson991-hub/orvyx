/** Deterministic document organization: real structural extraction, never generative prose. */

export interface OrganizedDocument {
  title: string;
  wordCount: number;
  characterCount: number;
  paragraphs: number;
  readingMinutes: number;
  headings: string[];
  keySentences: string[];
  outline: { heading: string; points: string[] }[];
  note: string;
}

const STOP_WORDS = new Set(
  "a o e é de da do das dos em no na nos nas um uma uns umas para por com sem que se não mais como ao aos à às foi ser são está estão seu sua seus suas pelo pela pelos pelas entre também já muito quando onde qual quais isso isto este esta esse essa".split(
    " ",
  ),
);

function splitSentences(text: string): string[] {
  return text
    .replace(/\s+/g, " ")
    .split(/(?<=[.!?])\s+(?=[A-ZÁÀÂÃÉÊÍÓÔÕÚÇ0-9"'])/)
    .map((s) => s.trim())
    .filter((s) => s.split(/\s+/).length >= 4 && s.length <= 320);
}

function keywords(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s-]/gu, " ")
    .split(/\s+/)
    .filter((word) => word.length >= 4 && !STOP_WORDS.has(word));
}

export function organizeDocument(text: string, titleHint?: string): OrganizedDocument {
  const clean = text.replace(/\r\n/g, "\n").trim();
  if (!clean) throw new Error("Informe o texto do documento.");
  if (clean.length > 120_000) throw new Error("O documento excede o limite de 120 mil caracteres.");
  const lines = clean.split("\n");
  const explicitHeadings = lines
    .map((line) => line.trim())
    .filter((line) => /^#{1,6}\s+\S/.test(line) || /^[A-ZÁÀÂÃÉÊÍÓÔÕÚÇ][A-ZÁÀÂÃÉÊÍÓÔÕÚÇ\s\d:-]{6,80}$/.test(line))
    .map((line) => line.replace(/^#{1,6}\s+/, "").trim());
  const paragraphs = clean
    .split(/\n\s*\n/)
    .map((p) => p.replace(/\s+/g, " ").trim())
    .filter(Boolean);
  const sentences = splitSentences(clean.replace(/^#{1,6}\s+.*$/gm, ""));
  const freq = new Map<string, number>();
  for (const word of keywords(clean)) freq.set(word, (freq.get(word) ?? 0) + 1);
  const scored = sentences
    .map((sentence, index) => {
      const words = keywords(sentence);
      const score = words.reduce((acc, word) => acc + (freq.get(word) ?? 0), 0) / Math.sqrt(words.length || 1);
      return { sentence, index, score };
    })
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .slice(0, 5)
    .sort((a, b) => a.index - b.index)
    .map((item) => item.sentence);
  const wordCount = clean.split(/\s+/).filter(Boolean).length;
  const fallbackTitle = paragraphs[0]?.split(/\s+/).slice(0, 7).join(" ") || "Documento";
  const title = (titleHint || explicitHeadings[0] || fallbackTitle).slice(0, 120);
  const sourceParagraphs = paragraphs.filter((p) => !/^#{1,6}\s+/.test(p)).slice(0, 30);
  const outline = sourceParagraphs.slice(0, 12).map((paragraph, index) => {
    const sentencesInParagraph = splitSentences(paragraph);
    const first = sentencesInParagraph[0] || paragraph;
    const heading = first.split(/\s+/).slice(0, 8).join(" ").replace(/[.,;:!?]$/, "") + (first.split(/\s+/).length > 8 ? "…" : "");
    return {
      heading: heading || `Seção ${index + 1}`,
      points: sentencesInParagraph.slice(1, 3),
    };
  });
  return {
    title,
    wordCount,
    characterCount: clean.length,
    paragraphs: paragraphs.length,
    readingMinutes: Math.max(1, Math.ceil(wordCount / 200)),
    headings: explicitHeadings.slice(0, 20),
    keySentences: scored,
    outline,
    note: "Organização estrutural extraída do próprio texto (títulos, tópicos e frases mais recorrentes). Não é um resumo generativo.",
  };
}
