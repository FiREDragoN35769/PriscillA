// ---- API / Health ----
export type ApiStatus = "checking" | "connected" | "error";

export interface HealthResponse {
  ok: boolean;
  app?: string;
  version?: string;
}

// ---- Chat ----
export interface ChatMessage {
  role: "user" | "assistant" | "system";
  content: string;
}

export interface ChatRequest {
  messages: ChatMessage[];
  provider: string;
  model?: string;
  system_prompt?: string;
  max_tokens?: number;
  temperature?: number;
}

export interface ChatResponse {
  message?: ChatMessage;
  error?: string;
  provider?: string;
  model?: string;
}

// ---- Providers ----
export interface ProviderInfo {
  id: string;
  base_url: string;
  model: string;
  has_key: boolean;
}

export interface ProviderConfig {
  provider: string;
  base_url?: string;
  api_key?: string;
  model?: string;
}

// ---- World Building ----
export type WorldCategory = "terrain" | "map" | "region" | "settlement" | "scene" | "character" | "creature" | "asset3d";

export interface WorldItem {
  name: string;
  description: string;
  data?: Record<string, unknown>;
  created?: number;
}

export interface WorldListResponse {
  category: string;
  items: WorldItem[];
}

// ---- Diagnostics ----
export interface DiagnosticResult {
  providers: Record<string, { status: string; base_url?: string; code?: number; error?: string }>;
  world_items: Record<string, number>;
  memory_count: number;
}

// ---- SIN ----
export interface SinStatus {
  status: string;
  message: string;
  sin3d_repo?: string;
  key_preview?: string;
}

// ---- Sidebar ----
export type SidebarPanel =
  | "chat"
  | "terrain"
  | "map"
  | "region"
  | "settlement"
  | "scene"
  | "character"
  | "creature"
  | "asset3d"
  | "memory"
  | "diagnostics"
  | "settings"
  | "eden"
  | "terminal"
  | "sin"
  | "graphics"
  | "code"
  | "files";
