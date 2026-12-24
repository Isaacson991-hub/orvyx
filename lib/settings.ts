import { ensureMigrated } from "@/database";
import { nowIso } from "@/database/types";
import { badRequest, booleanValue, oneOf, optionalString } from "./validation";

export type ThemeName = "obsidian" | "ivory";
export type AccentName = "violet" | "ice" | "aurora";
export const PROVIDER_IDS = ["local", "gemini", "groq", "openrouter"] as const;
export type ProviderId = (typeof PROVIDER_IDS)[number];
export const DEFAULT_PROVIDER_CHOICES = ["auto", ...PROVIDER_IDS] as const;
export type DefaultProviderChoice = (typeof DEFAULT_PROVIDER_CHOICES)[number];
export const ROUTING_STRATEGIES = ["adaptive", "local_first", "single"] as const;
export type RoutingStrategyChoice = (typeof ROUTING_STRATEGIES)[number];

export interface UserSettings {
  theme: ThemeName;
  accent: AccentName;
  reducedMotion: boolean;
  defaultProvider: DefaultProviderChoice;
  routingStrategy: RoutingStrategyChoice;
  memoryEnabled: boolean;
  bio: string;
  updatedAt: string;
}

interface SettingsRow {
  theme: string;
  accent: string;
  reduced_motion: number;
  default_provider: string;
  routing_strategy: string;
  memory_enabled: number;
  bio: string;
  updated_at: string;
}

function mapRow(row: SettingsRow): UserSettings {
  return {
    theme: (row.theme === "ivory" ? "ivory" : "obsidian") as ThemeName,
    accent: (["violet", "ice", "aurora"].includes(row.accent) ? row.accent : "violet") as AccentName,
    reducedMotion: Boolean(row.reduced_motion),
    defaultProvider: (DEFAULT_PROVIDER_CHOICES.includes(row.default_provider as DefaultProviderChoice)
      ? row.default_provider
      : "auto") as DefaultProviderChoice,
    routingStrategy: (ROUTING_STRATEGIES.includes(row.routing_strategy as RoutingStrategyChoice)
      ? row.routing_strategy
      : "adaptive") as RoutingStrategyChoice,
    memoryEnabled: Boolean(row.memory_enabled),
    bio: row.bio || "",
    updatedAt: row.updated_at,
  };
}

export async function getUserSettings(userId: string): Promise<UserSettings> {
  const db = await ensureMigrated();
  let row = await db.get<SettingsRow>(
    "SELECT theme, accent, reduced_motion, default_provider, routing_strategy, memory_enabled, bio, updated_at FROM user_settings WHERE user_id = ?",
    [userId],
  );
  if (!row) {
    const now = nowIso();
    await db.run(
      "INSERT OR IGNORE INTO user_settings (user_id, updated_at) VALUES (?, ?)",
      [userId, now],
    );
    row = await db.get<SettingsRow>(
      "SELECT theme, accent, reduced_motion, default_provider, routing_strategy, memory_enabled, bio, updated_at FROM user_settings WHERE user_id = ?",
      [userId],
    );
  }
  if (!row) throw new Error("Não foi possível carregar as configurações.");
  return mapRow(row);
}

export async function updateUserSettings(userId: string, input: Record<string, unknown>): Promise<UserSettings> {
  const db = await ensureMigrated();
  const current = await getUserSettings(userId);
  const next: UserSettings = { ...current };
  if (input.theme !== undefined) next.theme = oneOf(input.theme, ["obsidian", "ivory"] as const, "appearance.theme");
  if (input.accent !== undefined) next.accent = oneOf(input.accent, ["violet", "ice", "aurora"] as const, "appearance.accent");
  if (input.reducedMotion !== undefined) next.reducedMotion = booleanValue(input.reducedMotion, "appearance.reducedMotion");
  if (input.defaultProvider !== undefined) {
    next.defaultProvider = oneOf(input.defaultProvider, DEFAULT_PROVIDER_CHOICES, "preferences.defaultProvider");
  }
  if (input.routingStrategy !== undefined) {
    next.routingStrategy = oneOf(input.routingStrategy, ROUTING_STRATEGIES, "preferences.routingStrategy");
  }
  if (input.memoryEnabled !== undefined) next.memoryEnabled = booleanValue(input.memoryEnabled, "privacy.memoryEnabled");
  if (input.bio !== undefined) next.bio = optionalString(input.bio, "profile.bio", { max: 400 });
  if (input.theme === "ivory" && input.accent === "violet") {
    // Permitido: a paleta clara tem contraste próprio.
  }
  if (typeof input.bio === "number") throw badRequest("Biografia inválida.");
  const now = nowIso();
  await db.run(
    `UPDATE user_settings SET theme = ?, accent = ?, reduced_motion = ?, default_provider = ?, routing_strategy = ?, memory_enabled = ?, bio = ?, updated_at = ? WHERE user_id = ?`,
    [next.theme, next.accent, next.reducedMotion, next.defaultProvider, next.routingStrategy, next.memoryEnabled, next.bio, now, userId],
  );
  return { ...next, updatedAt: now };
}
