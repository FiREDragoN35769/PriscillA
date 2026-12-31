/** Settings shared by all companion apps. Kept in the same format in each app. */
export type CompanionSettings = {
  brightness: number;
  chatFont: number;
  recentMessages: number;
  bubbleSeconds: number;
  spokenReplies: boolean;
  accent: string;
  text: string;
};

export const COMPANION_DEFAULTS: CompanionSettings = {
  brightness: 1.45,
  chatFont: 16,
  recentMessages: 3,
  bubbleSeconds: 30,
  spokenReplies: true,
  accent: "#dfbd75",
  text: "#fff1d1",
};

const STORAGE_KEY = "companion-settings-v1";
const HEX = /^#[0-9a-f]{6}$/i;

function clampNumber(value: unknown, fallback: number, min: number, max: number) {
  const number = typeof value === "string" ? Number(value) : typeof value === "number" ? value : NaN;
  if (!Number.isFinite(number)) return fallback;
  return Math.max(min, Math.min(max, number));
}

export function loadCompanionSettings(): CompanionSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const parsed = (raw ? JSON.parse(raw) : {}) as Partial<CompanionSettings>;
    const value = (key: keyof CompanionSettings) => (parsed && typeof parsed === "object" ? parsed[key] : undefined);
    return {
      brightness: clampNumber(value("brightness"), COMPANION_DEFAULTS.brightness, 0.6, 2.2),
      chatFont: clampNumber(value("chatFont"), COMPANION_DEFAULTS.chatFont, 13, 24),
      recentMessages: Math.round(clampNumber(value("recentMessages"), COMPANION_DEFAULTS.recentMessages, 1, 8)),
      bubbleSeconds: clampNumber(value("bubbleSeconds"), COMPANION_DEFAULTS.bubbleSeconds, 10, 120),
      spokenReplies: typeof value("spokenReplies") === "boolean" ? Boolean(value("spokenReplies")) : COMPANION_DEFAULTS.spokenReplies,
      accent: typeof value("accent") === "string" && HEX.test(value("accent") as string) ? String(value("accent")) : COMPANION_DEFAULTS.accent,
      text: typeof value("text") === "string" && HEX.test(value("text") as string) ? String(value("text")) : COMPANION_DEFAULTS.text,
    };
  } catch {
    return { ...COMPANION_DEFAULTS };
  }
}

export function applyCompanionSettings(settings: CompanionSettings = loadCompanionSettings()) {
  const root = document.documentElement;
  root.style.setProperty("--companion-brightness", String(settings.brightness));
  root.style.setProperty("--companion-chat-font", `${settings.chatFont}px`);
  root.style.setProperty("--companion-accent", settings.accent);
  root.style.setProperty("--companion-text", settings.text);
}

export function saveCompanionSettings(patch: Partial<CompanionSettings>): CompanionSettings {
  const next = { ...loadCompanionSettings(), ...patch };
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(next)); } catch { /* storage unavailable */ }
  applyCompanionSettings(next);
  window.dispatchEvent(new CustomEvent("companion-settings-changed", { detail: next }));
  return next;
}

export function subscribeCompanionSettings(listener: (settings: CompanionSettings) => void): () => void {
  const handler = (event: Event) => listener((event as CustomEvent<CompanionSettings>).detail || loadCompanionSettings());
  window.addEventListener("companion-settings-changed", handler);
  return () => window.removeEventListener("companion-settings-changed", handler);
}

/**
 * On-screen chat bubbles stay for about 30 seconds per 20 words or per 50 characters,
 * whichever is longer. Longer messages stay on screen longer.
 */
export function bubbleLifetimeMs(text: string, secondsPerUnit = COMPANION_DEFAULTS.bubbleSeconds): number {
  const clean = (text || "").trim();
  const words = clean ? clean.split(/\s+/).length : 0;
  const characters = clean.length;
  const units = Math.max(1, Math.ceil(words / 20), Math.ceil(characters / 50));
  const seconds = Number.isFinite(secondsPerUnit) && secondsPerUnit > 0 ? secondsPerUnit : COMPANION_DEFAULTS.bubbleSeconds;
  return units * seconds * 1000;
}
