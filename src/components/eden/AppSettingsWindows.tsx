import { useEffect, useMemo, useState } from "react";
import { MemoryPanel } from "@/components/eden/MemoryPanel";
import { SettingsPanel } from "@/components/eden/SettingsPanel";
import { VoiceInputSettings } from "@/components/eden/VoiceInputSettings";
import { connectAssistantMemory } from "@/lib/assistantMemory";
import {
  EdenVoice, applyVoiceChoice, hasNativeEdenVoice, readVoiceChoice, saveVoiceChoice,
  type EdenVoiceChoice, type InstalledEdenVoice,
} from "@/lib/edenVoice";
import { VOICE_PRESETS, isExplicitlyMaleVoice } from "@/lib/edenVoicePresets";
import {
  COMPANION_DEFAULTS, loadCompanionSettings, saveCompanionSettings, subscribeCompanionSettings,
  type CompanionSettings,
} from "@/lib/companionSettings";
import type { EdeNMode } from "@/components/eden/EdenStage";

export type SettingsWindowName = "ai" | "voice" | "voiceinput" | "radius" | "brightness" | "chat" | "colors" | "memory" | "about";

export const SETTINGS_TITLES: Record<SettingsWindowName, string> = {
  ai: "AI, camera & permissions",
  voice: "Voice settings",
  voiceinput: "Voice input (Wispr Flow)",
  radius: "Movement radius",
  brightness: "Character brightness",
  chat: "Chat settings",
  colors: "Color options",
  memory: "Memory & storage",
  about: "About",
};

function useCompanionSettings() {
  const [settings, setSettings] = useState<CompanionSettings>(loadCompanionSettings);
  useEffect(() => subscribeCompanionSettings(setSettings), []);
  return [settings, saveCompanionSettings] as const;
}

function Field({ label, value, children }: { label: string; value?: string; children: React.ReactNode }) {
  return (
    <label className="mb-3 block text-xs text-amber-100">
      <span className="mb-1 block font-medium text-amber-200">{label}{value ? ` — ${value}` : ""}</span>
      {children}
    </label>
  );
}

function BrightnessWindow() {
  const [settings, save] = useCompanionSettings();
  return (
    <div className="space-y-3 text-sm">
      <p className="text-xs text-amber-200">Raises or lowers the light on the character and environment. Default is {Math.round(COMPANION_DEFAULTS.brightness * 100)}%.</p>
      <Field label="Brightness" value={`${Math.round(settings.brightness * 100)}%`}>
        <input type="range" min="0.6" max="2.2" step="0.05" value={settings.brightness} aria-label="Character brightness"
          className="w-full accent-amber-500" onChange={event => save({ brightness: Number(event.target.value) })} />
      </Field>
      <div className="flex flex-wrap gap-2">
        <button type="button" className="rounded border border-amber-600 px-3 py-2 text-xs" onClick={() => save({ brightness: COMPANION_DEFAULTS.brightness })}>Reset brightness</button>
        <button type="button" className="rounded border border-amber-700 px-3 py-2 text-xs" onClick={() => save({ brightness: 1.8 })}>Brighter</button>
      </div>
    </div>
  );
}

function ChatWindow() {
  const [settings, save] = useCompanionSettings();
  return (
    <div className="space-y-3 text-sm">
      <Field label="Chat text size" value={`${settings.chatFont}px`}>
        <input type="range" min="13" max="24" step="1" value={settings.chatFont} aria-label="Chat text size"
          className="w-full accent-amber-500" onChange={event => save({ chatFont: Number(event.target.value) })} />
      </Field>
      <Field label="Recent chat bubbles shown on the stage" value={String(settings.recentMessages)}>
        <input type="range" min="1" max="8" step="1" value={settings.recentMessages} aria-label="Recent chat bubbles shown"
          className="w-full accent-amber-500" onChange={event => save({ recentMessages: Number(event.target.value) })} />
      </Field>
      <Field label="Bubble stay time per 20 words or 50 characters" value={`${settings.bubbleSeconds} seconds`}>
        <input type="range" min="10" max="120" step="5" value={settings.bubbleSeconds} aria-label="Chat bubble stay time"
          className="w-full accent-amber-500" onChange={event => save({ bubbleSeconds: Number(event.target.value) })} />
      </Field>
      <label className="flex items-center gap-2 text-xs text-amber-100">
        <input type="checkbox" checked={settings.spokenReplies} onChange={event => save({ spokenReplies: event.target.checked })} />
        Speak replies out loud
      </label>
      <p className="text-xs text-amber-300">Each on-screen bubble stays for 30 seconds per 20 words or 50 characters, then fades out. Longer messages stay longer. The full conversation stays in Conversation history.</p>
    </div>
  );
}

function ColorWindow() {
  const [settings, save] = useCompanionSettings();
  return (
    <div className="space-y-3 text-sm">
      <Field label="Accent color">
        <input type="color" value={settings.accent} aria-label="Accent color" className="h-10 w-full rounded border border-amber-700 bg-transparent"
          onChange={event => save({ accent: event.target.value })} />
      </Field>
      <Field label="Text color">
        <input type="color" value={settings.text} aria-label="Text color" className="h-10 w-full rounded border border-amber-700 bg-transparent"
          onChange={event => save({ text: event.target.value })} />
      </Field>
      <button type="button" className="rounded border border-amber-600 px-3 py-2 text-xs"
        onClick={() => save({ accent: COMPANION_DEFAULTS.accent, text: COMPANION_DEFAULTS.text })}>Use default colors</button>
    </div>
  );
}

function RadiusWindow({ radiusFeet, onRadiusChange, activeMode, onChooseMode }: { radiusFeet: number; onRadiusChange: (feet: number) => void; activeMode: EdeNMode; onChooseMode: (mode: EdeNMode) => void }) {
  const modes: { id: EdeNMode; label: string }[] = useMemo(() => [
    { id: "radius", label: "Radius" }, { id: "flyby", label: "Flyby" }, { id: "video", label: "Video Chat" }, { id: "everywhere", label: "Floating bubble" },
  ], []);
  return (
    <div className="space-y-3 text-sm">
      <Field label="Radius limit" value={`${radiusFeet} ft`}>
        <input type="range" min="3" max="100" step="1" value={radiusFeet} aria-label="Radius limit"
          className="w-full accent-amber-500" onChange={event => onRadiusChange(Number(event.target.value))} />
      </Field>
      <p className="text-xs text-amber-300">Approximate 3D-world distance only, not real-world GPS tracking.</p>
      <div className="space-y-1">
        <p className="text-xs font-medium text-amber-200">Operating mode</p>
        {modes.map(mode => (
          <button key={mode.id} type="button" aria-pressed={activeMode === mode.id}
            className={`block w-full rounded border px-3 py-2 text-left text-xs ${activeMode === mode.id ? "border-amber-300 bg-amber-900/50" : "border-amber-900"}`}
            onClick={() => onChooseMode(mode.id)}>{mode.label}</button>
        ))}
      </div>
    </div>
  );
}

function VoiceWindow({ appName }: { appName: string }) {
  const [choice, setChoice] = useState<EdenVoiceChoice>(readVoiceChoice);
  const [voices, setVoices] = useState<InstalledEdenVoice[]>([]);
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const refresh = async () => {
    if (!hasNativeEdenVoice()) { setStatus(`Offline Android voice requires the native ${appName} APK.`); return; }
    try {
      const result = await EdenVoice.listVoices();
      setVoices((result.voices || []).filter(v => !isExplicitlyMaleVoice(v.name)));
      setStatus(result.status || "");
    } catch (error) { setStatus("Could not list offline voices: " + String(error)); }
  };
  useEffect(() => {
    void refresh();
    const retry = window.setTimeout(() => void refresh(), 1800);
    return () => window.clearTimeout(retry);
  }, []);
  const select = (change: Partial<EdenVoiceChoice>) => {
    const next = { ...choice, ...change };
    setChoice(next);
    try { saveVoiceChoice(next); } catch (error) { setStatus("Could not save voice choice: " + String(error)); }
    void applyVoiceChoice(next).catch(error => setStatus("Voice selection failed: " + String(error)));
  };
  const preview = async () => {
    setBusy(true); setStatus("");
    try {
      if (!hasNativeEdenVoice()) throw new Error("Install the Android APK to preview offline voice.");
      await applyVoiceChoice(choice);
      await EdenVoice.speak({ text: `Hello. I'm ${appName}, and this is how my voice sounds.` });
      setStatus("Voice preview started.");
    } catch (error) { setStatus("Voice preview: " + String(error)); }
    finally { setBusy(false); }
  };
  return (
    <div className="space-y-3 text-xs text-amber-100">
      <Field label="Female voice style">
        <select className="w-full rounded border border-amber-700 bg-zinc-950 p-2 text-amber-100" value={choice.style}
          onChange={event => select({ style: event.target.value })}>
          {VOICE_PRESETS.map(v => <option key={v.id} value={v.id}>{v.label}</option>)}
        </select>
      </Field>
      <Field label="Installed offline English voice">
        <select className="w-full rounded border border-amber-700 bg-zinc-950 p-2 text-amber-100" value={choice.voiceName}
          onChange={event => select({ voiceName: event.target.value })}>
          <option value="">Auto-select a local voice</option>
          {voices.map(v => <option key={v.name} value={v.name}>{v.name} ({v.lang})</option>)}
        </select>
      </Field>
      <p className="text-[10px] text-amber-400">These are 20 female-styled pitch and pace presets, not 20 downloaded speech models. Installed voices depend on your phone; entries with male names are hidden, but some voice IDs do not identify gender.</p>
      <Field label="Speaking speed" value={choice.rate.toFixed(2)}>
        <input type="range" min="0.6" max="1.5" step="0.05" className="w-full accent-amber-500" value={choice.rate}
          onChange={event => select({ rate: Number(event.target.value) })} />
      </Field>
      <Field label="Volume" value={`${Math.round(choice.volume * 100)}%`}>
        <input type="range" min="0" max="1" step="0.05" className="w-full accent-amber-500" value={choice.volume}
          onChange={event => select({ volume: Number(event.target.value) })} />
      </Field>
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={busy} onClick={() => void preview()} className="rounded border border-amber-500 px-3 py-2 disabled:opacity-50">Test voice</button>
        <button type="button" disabled={busy} onClick={() => void EdenVoice.stopSpeaking()} className="rounded border border-amber-700 px-3 py-2">Stop</button>
        <button type="button" onClick={() => void refresh()} className="rounded border border-amber-700 px-3 py-2">Refresh voices</button>
      </div>
      {status && <p role="status" className="rounded border border-amber-800 p-2 text-amber-300">{status}</p>}
    </div>
  );
}

function MemoryWindow() {
  const [memoryStatus, setMemoryStatus] = useState("");
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2 text-xs text-amber-100">
        <button type="button" className="rounded border border-amber-700 px-3 py-2"
          onClick={() => { void connectAssistantMemory().then(() => setMemoryStatus("Memory folder connected."), error => setMemoryStatus(String(error))); }}>
          Connect memory folder
        </button>
        {memoryStatus && <span role="status">{memoryStatus}</span>}
      </div>
      <div className="h-[58dvh] min-h-[320px] overflow-hidden rounded border border-amber-800"><MemoryPanel /></div>
    </div>
  );
}

function AboutWindow({ appName }: { appName: string }) {
  return (
    <div className="space-y-3 text-sm text-amber-100">
      <div className="rounded border border-amber-700 p-4">
        <div className="text-lg font-semibold text-amber-300">{appName}</div>
        <div className="mt-2">Author / Creator: <b>Nadios M. Shirley</b></div>
        <div>Owner: <b>Nadios M. Shirley</b></div>
      </div>
      <p className="text-xs text-amber-300">Chat, camera, voice and memory run on this phone. Character and environment stay in the {appName} app.</p>
    </div>
  );
}

export function AppSettingsWindow({
  name, appName, onClose, radiusFeet, onRadiusChange, activeMode, onChooseMode,
}: {
  name: SettingsWindowName;
  appName: string;
  onClose: () => void;
  radiusFeet: number;
  onRadiusChange: (feet: number) => void;
  activeMode: EdeNMode;
  onChooseMode: (mode: EdeNMode) => void;
}) {
  const title = SETTINGS_TITLES[name];
  return (
    <div role="dialog" aria-label={title} className="absolute inset-0 z-[70] flex flex-col overflow-y-auto bg-black/95 p-3 text-amber-100">
      <div className="mb-2 flex items-center justify-between gap-2 border-b border-amber-700 pb-2">
        <h2 className="text-sm font-semibold text-amber-300">{title}</h2>
        <button type="button" onClick={onClose} className="rounded border border-amber-600 px-3 py-2 text-xs text-amber-100">× Close</button>
      </div>
      <div className="mx-auto w-full max-w-xl flex-1">
        {name === "ai" && <SettingsPanel />}
        {name === "voice" && <VoiceWindow appName={appName} />}
        {name === "voiceinput" && <VoiceInputSettings appName={appName} />}
        {name === "radius" && <RadiusWindow radiusFeet={radiusFeet} onRadiusChange={onRadiusChange} activeMode={activeMode} onChooseMode={onChooseMode} />}
        {name === "brightness" && <BrightnessWindow />}
        {name === "chat" && <ChatWindow />}
        {name === "colors" && <ColorWindow />}
        {name === "memory" && <MemoryWindow />}
        {name === "about" && <AboutWindow appName={appName} />}
      </div>
    </div>
  );
}
