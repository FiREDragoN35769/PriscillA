/**
 * SIN_CORE shared voice-input module — Garden universal voice input.
 * Canonical source: SIN_CORE/modules/sin-voice-input/sinVoiceInput.ts
 * Copy this file unchanged into each Garden app at src/lib/sinVoiceInput.ts.
 *
 * How Wispr Flow (WISPR AI, Inc.) is received:
 * - No public Wispr Flow Android API is assumed or called.
 * - Wispr Flow sends dictation through the normal Android text-input path (its
 *   keyboard/IME or its dictate control) into the focused chat box. The committed
 *   text arrives in the app's existing input unchanged.
 * - A user-triggered Android share (ACTION_SEND text/plain) is a second
 *   legitimate path. The share target keeps the text on this phone.
 * - This module never reads the clipboard in the background, never uses an
 *   accessibility service, never replaces the keyboard or microphone, and sends
 *   no data to any cloud service.
 * - When Wispr Flow is missing, disabled, or not the active keyboard, the
 *   existing Android on-device microphone stays available as the fallback.
 */
import { Capacitor, registerPlugin } from "@capacitor/core";

export type VoiceInputPreference = "wispr" | "android";
export type ResolvedVoiceInputMode = {
  mode: "wispr" | "android";
  fallback: boolean;
  reason: string;
  usesAndroidMicrophone: boolean;
};

export type SinVoiceInputStatus = {
  platform: string;
  native: boolean;
  wisprInstalled: boolean;
  wisprEnabled: boolean;
  wisprActive: boolean;
  keyboardInstalled: boolean;
  wisprPackage: string;
  activeKeyboard: string;
};

export const VOICE_INPUT_PREFERENCE_KEY = "sin-voice-input-preference-v1";
export const CHAT_INPUT_EVENT = "sin-voice-input-text";
export const VOICE_INPUT_CHANGED_EVENT = "sin-voice-input-changed";
export const VOICE_INPUT_DEFAULTS: { preference: VoiceInputPreference } = { preference: "wispr" };

interface SinVoiceInputPlugin {
  getStatus(): Promise<Partial<SinVoiceInputStatus>>;
  openKeyboardSettings(): Promise<void>;
  openKeyboardPicker(): Promise<void>;
  openWisprFlow(): Promise<{ opened?: boolean; packageName?: string }>;
  consumeSharedText(): Promise<{ text?: string }>;
}

export const SinVoiceInput = registerPlugin<SinVoiceInputPlugin>("SinVoiceInput");

function safePlatform(): string {
  try { return Capacitor.getPlatform() || "web"; } catch { return "web"; }
}

export function hasNativeVoiceInput(): boolean {
  try {
    return Capacitor.isNativePlatform() && Capacitor.isPluginAvailable("SinVoiceInput");
  } catch {
    return false;
  }
}

export function readVoiceInputPreference(): VoiceInputPreference {
  try {
    const raw = localStorage.getItem(VOICE_INPUT_PREFERENCE_KEY);
    if (raw === "android" || raw === "wispr") return raw;
  } catch { /* storage unavailable */ }
  return VOICE_INPUT_DEFAULTS.preference;
}

export function saveVoiceInputPreference(preference: VoiceInputPreference): VoiceInputPreference {
  const next: VoiceInputPreference = preference === "android" ? "android" : "wispr";
  try { localStorage.setItem(VOICE_INPUT_PREFERENCE_KEY, next); } catch { /* storage unavailable */ }
  if (typeof window !== "undefined" && typeof CustomEvent !== "undefined") {
    window.dispatchEvent(new CustomEvent(VOICE_INPUT_CHANGED_EVENT, { detail: { preference: next } }));
  }
  return next;
}

export function subscribeVoiceInputPreference(listener: (preference: VoiceInputPreference) => void): () => void {
  if (typeof window === "undefined") return () => {};
  const handler = (event: Event) => {
    const detail = (event as CustomEvent<{ preference?: VoiceInputPreference }>).detail;
    listener(detail?.preference === "android" ? "android" : readVoiceInputPreference());
  };
  window.addEventListener(VOICE_INPUT_CHANGED_EVENT, handler);
  return () => window.removeEventListener(VOICE_INPUT_CHANGED_EVENT, handler);
}

export function emptyVoiceInputStatus(platform = "web"): SinVoiceInputStatus {
  return {
    platform,
    native: false,
    wisprInstalled: false,
    wisprEnabled: false,
    wisprActive: false,
    keyboardInstalled: false,
    wisprPackage: "",
    activeKeyboard: "",
  };
}

export async function getVoiceInputStatus(): Promise<SinVoiceInputStatus> {
  const fallback = emptyVoiceInputStatus(safePlatform());
  if (!hasNativeVoiceInput()) return fallback;
  try {
    const status = await SinVoiceInput.getStatus();
    return {
      ...fallback,
      ...status,
      native: true,
      wisprInstalled: Boolean(status?.wisprInstalled),
      wisprEnabled: Boolean(status?.wisprEnabled),
      wisprActive: Boolean(status?.wisprActive),
      keyboardInstalled: Boolean(status?.keyboardInstalled),
      wisprPackage: typeof status?.wisprPackage === "string" ? status.wisprPackage : "",
      activeKeyboard: typeof status?.activeKeyboard === "string" ? status.activeKeyboard : "",
    };
  } catch {
    return fallback;
  }
}

/** Wispr Flow is preferred. Android voice input is used only when Wispr Flow is not ready or is turned off. */
export function resolveVoiceInputMode(
  preference: VoiceInputPreference,
  status: SinVoiceInputStatus,
): ResolvedVoiceInputMode {
  if (preference === "android") {
    return {
      mode: "android",
      fallback: false,
      reason: "Android voice input is selected.",
      usesAndroidMicrophone: true,
    };
  }
  if (!status.native) {
    return {
      mode: "android",
      fallback: true,
      reason: "Wispr Flow status is not available here. The existing Android voice input stays ready.",
      usesAndroidMicrophone: true,
    };
  }
  if (!status.wisprInstalled) {
    return {
      mode: "android",
      fallback: true,
      reason: "Wispr Flow is not installed on this phone. Using Android voice input.",
      usesAndroidMicrophone: true,
    };
  }
  if (!status.wisprEnabled) {
    return {
      mode: "android",
      fallback: true,
      reason: "Wispr Flow is installed but not enabled as a keyboard. Using Android voice input.",
      usesAndroidMicrophone: true,
    };
  }
  if (!status.wisprActive) {
    return {
      mode: "android",
      fallback: true,
      reason: "Wispr Flow is enabled but another keyboard is active. Using Android voice input.",
      usesAndroidMicrophone: true,
    };
  }
  return {
    mode: "wispr",
    fallback: false,
    reason: "Wispr Flow is ready. Tap the chat box and dictate. Your words go straight into the chat box.",
    usesAndroidMicrophone: false,
  };
}

/**
 * Keeps the user's exact wording, punctuation, Southern expressions and
 * conversational speech. Only line endings and outer whitespace change.
 */
export function normalizeWisprTranscript(raw: string): string {
  if (typeof raw !== "string") return "";
  return raw.replace(/\r\n?/g, "\n").trim();
}

/** Adds dictated text to the existing draft without rewriting either text. */
export function appendTranscript(existing: string, transcript: string): string {
  const clean = normalizeWisprTranscript(transcript);
  const base = typeof existing === "string" ? existing : "";
  if (!clean) return base;
  if (!base) return clean;
  if (/\s$/.test(base) || /^[,.;:!?)]/.test(clean)) return base + clean;
  return base + " " + clean;
}

/** Splits long dictation into UI-safe pieces. Joining the pieces restores every character. */
export function transcriptChunks(transcript: string, max = 4000): string[] {
  const clean = normalizeWisprTranscript(transcript);
  if (!clean) return [];
  const size = Number.isFinite(max) && max >= 1 ? Math.floor(max) : 4000;
  const chunks: string[] = [];
  for (let index = 0; index < clean.length; index += size) chunks.push(clean.slice(index, index + size));
  return chunks;
}

/** Sends dictated or shared text to the active app's chat input. */
export function requestChatInputText(text: string): string {
  const clean = normalizeWisprTranscript(text);
  if (!clean) return "";
  if (typeof window !== "undefined" && typeof CustomEvent !== "undefined") {
    window.dispatchEvent(new CustomEvent(CHAT_INPUT_EVENT, { detail: { text: clean } }));
  }
  return clean;
}

/** Reads a user-triggered share (ACTION_SEND text/plain) once and puts it in the chat input. */
export async function consumePendingSharedText(): Promise<string> {
  if (!hasNativeVoiceInput()) return "";
  try {
    const result = await SinVoiceInput.consumeSharedText();
    const text = normalizeWisprTranscript(result?.text || "");
    if (!text) return "";
    requestChatInputText(text);
    return text;
  } catch {
    return "";
  }
}

export async function openAndroidKeyboardSettings(): Promise<boolean> {
  if (!hasNativeVoiceInput()) return false;
  try { await SinVoiceInput.openKeyboardSettings(); return true; } catch { return false; }
}

export async function openAndroidKeyboardPicker(): Promise<boolean> {
  if (!hasNativeVoiceInput()) return false;
  try { await SinVoiceInput.openKeyboardPicker(); return true; } catch { return false; }
}

export async function openWisprFlowApp(): Promise<{ opened: boolean; packageName: string }> {
  if (!hasNativeVoiceInput()) return { opened: false, packageName: "" };
  try {
    const result = await SinVoiceInput.openWisprFlow();
    return { opened: Boolean(result?.opened), packageName: String(result?.packageName || "") };
  } catch {
    return { opened: false, packageName: "" };
  }
}
