import { Capacitor, registerPlugin, type PluginListenerHandle } from "@capacitor/core";

import { getVoicePreset, pickInstalledVoice } from "@/lib/edenVoicePresets";
export type InstalledEdenVoice = { name: string; lang: string };
export type EdenVoiceChoice = { style: string; voiceName: string; rate: number; volume: number };
const VOICE_SETTINGS = "eden-female-voice-settings";
export function readVoiceChoice(): EdenVoiceChoice {
  try {
    const stored = JSON.parse(localStorage.getItem(VOICE_SETTINGS) || "{}");
    return {
      style: typeof stored.style === "string" ? stored.style : "woman-aria",
      voiceName: typeof stored.voiceName === "string" ? stored.voiceName : "",
      rate: Number.isFinite(stored.rate) ? stored.rate : 1,
      volume: Number.isFinite(stored.volume) ? stored.volume : 0.85,
    };
  } catch { return { style: "woman-aria", voiceName: "", rate: 1, volume: 0.85 }; }
}
export function saveVoiceChoice(choice: EdenVoiceChoice): void {
  localStorage.setItem(VOICE_SETTINGS, JSON.stringify(choice));
}
export async function applyVoiceChoice(choice = readVoiceChoice()): Promise<void> {
  if (!hasNativeEdenVoice()) return;
  const preset = getVoicePreset(choice.style);
  await EdenVoice.configureVoice({
    voiceName: choice.voiceName,
    pitch: preset.pitch,
    rate: Math.max(0.6, Math.min(1.5, choice.rate * preset.rate)),
    volume: Math.max(0, Math.min(1, choice.volume)),
  });
}
/** Only explicitly installed Android on-device speech is used on phones. */
export type SpeechChunk = { text: string; pitchScale: number; rateScale: number; pauseMs: number };

/** Clean markdown, links and symbols so text reads smoothly out loud. */
export function naturalSpeechText(text: string): string {
  return String(text ?? "")
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/https?:\/\/\S+/g, " ")
    .replace(/[*_#>~|]+/g, " ")
    .replace(/^[ \t]*[-•]+\s+/gm, "")
    .replace(/^[ \t]*\d+[.)]\s+/gm, "")
    .replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/gu, " ")
    .replace(/&/g, " and ")
    .replace(/%/g, " percent ")
    .replace(/\s*[—–]\s*/g, ", ")
    .replace(/\s+\/\s+/g, " or ")
    .replace(/\.{3,}/g, "…")
    .replace(/[ \t]*\n+[ \t]*/g, ". ")
    .replace(/[ \t]{2,}/g, " ")
    .replace(/\s+([,.!?;:])/g, "$1")
    .replace(/([,.!?;:])(?=[A-Za-z])/g, "$1 ")
    .replace(/\.\s*\./g, ".")
    .trim();
}

/** Split a reply into natural sentence groups. */
export function speechSentences(text: string): string[] {
  const clean = naturalSpeechText(text);
  if (!clean) return [];
  const raw = clean.match(/[^.!?…]+[.!?…]+["')\]]*|[^.!?…]+$/g) || [clean];
  const merged: string[] = [];
  let carry = "";
  for (const piece of raw.map((item) => item.trim()).filter(Boolean)) {
    const value = carry ? carry + " " + piece : piece;
    carry = "";
    if (value.replace(/[^A-Za-z0-9]/g, "").length < 14 && value.length < 28) carry = value;
    else merged.push(value);
  }
  if (carry) {
    if (merged.length) merged[merged.length - 1] += " " + carry;
    else merged.push(carry);
  }
  if (merged.length > 14) {
    const grouped: string[] = [];
    for (let i = 0; i < merged.length; i += 2) grouped.push(merged.slice(i, i + 2).join(" "));
    return grouped;
  }
  return merged;
}

/** Give each sentence a small, human-like change of pitch, speed and pause. */
export function buildSpeechPlan(text: string): SpeechChunk[] {
  return speechSentences(text).map((sentence, index) => {
    const question = /\?["')\]]*$/.test(sentence);
    const exclaim = /!["')\]]*$/.test(sentence);
    const trailingPause = /[,;:]["')\]]*$/.test(sentence);
    const long = sentence.length > 130;
    let pitchScale = index % 2 === 0 ? 1.012 : 0.992;
    let rateScale = 1;
    let pauseMs = 190;
    if (question) { pitchScale = 1.045; rateScale = 1.015; pauseMs = 310; }
    else if (exclaim) { pitchScale = 1.025; rateScale = 1.03; pauseMs = 290; }
    else if (trailingPause) { pitchScale = 0.998; rateScale = 0.97; pauseMs = 140; }
    if (long) { rateScale *= 0.97; pauseMs += 70; }
    if (/…["')\]]*$/.test(sentence)) pauseMs = 380;
    return { text: sentence, pitchScale, rateScale, pauseMs };
  });
}

export type EdenVoiceEvent = { state?: "listening" | "hearing" | "processing" | "idle"; transcript?: string; error?: string; noMatch?: string; speechComplete?: string };
export type EdenVoiceStatus = { speechReady: boolean; speechStatus: string; onDeviceRecognition: boolean };

interface VoicePlugin {
  getStatus(): Promise<EdenVoiceStatus>;
  speak(options: { text: string }): Promise<void>;
  stopSpeaking(): Promise<void>;
  startListening(): Promise<void>;
  stopListening(): Promise<void>;
  listVoices(): Promise<{ voices: InstalledEdenVoice[]; status: string }>;
  configureVoice(options: { voiceName: string; pitch: number; rate: number; volume: number }): Promise<void>;
  addListener(eventName: "voiceEvent", listener: (event: EdenVoiceEvent) => void): Promise<PluginListenerHandle>;
}

export const EdenVoice = registerPlugin<VoicePlugin>("EdenVoice");
export function hasNativeEdenVoice(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.isPluginAvailable("EdenVoice");
}
export function isEdenAndroid(): boolean {
  return Capacitor.getPlatform() === "android";
}

/** Speak with the chosen voice preset, sentence pauses and a gentle pitch change per sentence. */
export function speakWebReply(text: string, handlers: { onStart?: () => void; onEnd?: () => void; onError?: () => void } = {}): boolean {
  if (typeof window === "undefined" || !("speechSynthesis" in window) || typeof SpeechSynthesisUtterance === "undefined") return false;
  const synth = window.speechSynthesis;
  const plan = buildSpeechPlan(text);
  if (!plan.length) { handlers.onEnd?.(); return true; }
  const choice = readVoiceChoice();
  const preset = getVoicePreset(choice.style);
  const voice = pickInstalledVoice(preset, synth.getVoices());
  const basePitch = Math.max(0.5, Math.min(1.6, preset.pitch * 0.98));
  const baseRate = Math.max(0.6, Math.min(1.5, choice.rate * preset.rate));
  const volume = Math.max(0, Math.min(1, choice.volume));
  synth.cancel();
  let index = 0;
  let started = false;
  const speakNext = () => {
    if (index >= plan.length) return;
    const chunk = plan[index++];
    const last = index >= plan.length;
    const utterance = new SpeechSynthesisUtterance(chunk.text);
    if (voice) utterance.voice = voice;
    utterance.pitch = Math.max(0.5, Math.min(1.6, basePitch * chunk.pitchScale));
    utterance.rate = Math.max(0.6, Math.min(1.5, baseRate * chunk.rateScale));
    utterance.volume = volume;
    utterance.onstart = () => { if (!started) { started = true; handlers.onStart?.(); } };
    utterance.onend = () => {
      if (last) handlers.onEnd?.();
      else window.setTimeout(speakNext, chunk.pauseMs);
    };
    utterance.onerror = () => { if (last) handlers.onError?.(); };
    try { synth.speak(utterance); } catch { handlers.onError?.(); }
  };
  speakNext();
  return true;
}
