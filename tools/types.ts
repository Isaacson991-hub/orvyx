export const TOOL_CATEGORIES = ["math", "files", "data", "code", "projects", "memory", "planning", "integrations"] as const;
export type ToolCategory = (typeof TOOL_CATEGORIES)[number];

export const TOOL_CATEGORY_LABELS: Record<ToolCategory, string> = {
  math: "Matemática",
  files: "Arquivos",
  data: "Dados",
  code: "Código",
  projects: "Projetos",
  memory: "Memória",
  planning: "Planejamento",
  integrations: "Integrações",
};

export type ToolRisk = "low" | "moderate" | "high";
export type ToolFieldType = "string" | "integer" | "number" | "boolean" | "object" | "array" | "enum";

export interface ToolField {
  name: string;
  type: ToolFieldType;
  description: string;
  required?: boolean;
  enumValues?: readonly string[];
  minLength?: number;
  maxLength?: number;
  min?: number;
  max?: number;
  default?: unknown;
}

export interface ToolContext {
  userId: string;
  agentId?: string;
  threadId?: string;
  stepId?: string;
  /** True only when a human approved this specific execution in a thread. */
  approved?: boolean;
  source?: "chat" | "thread" | "api";
  ip?: string;
}

export interface ToolResult {
  summary: string;
  data: unknown;
  limitations?: string[];
}

export interface ToolDefinition {
  id: string;
  name: string;
  category: ToolCategory;
  description: string;
  inputSchema: ToolField[];
  risk: ToolRisk;
  /** Sensitive operations inside Fios de Intenção stop and wait for approval. */
  requiresApprovalInThread?: boolean;
  allowedAgents?: string[];
  execute(input: Record<string, unknown>, ctx: ToolContext): Promise<ToolResult>;
}

export class ApprovalRequiredError extends Error {
  readonly toolId: string;
  readonly code = "APPROVAL_REQUIRED";
  constructor(toolId: string) {
    super(`A ferramenta "${toolId}" exige aprovação humana neste fio de intenção.`);
    this.name = "ApprovalRequiredError";
    this.toolId = toolId;
  }
}
