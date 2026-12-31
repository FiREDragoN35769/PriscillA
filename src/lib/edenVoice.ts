import { Capacitor, registerPlugin, type PluginListenerHandle } from "@capacitor/core";

import { getVoicePreset } from "@/lib/edenVoicePresets";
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
