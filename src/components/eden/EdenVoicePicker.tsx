import { useEffect, useState } from "react";
import { Volume2, VolumeX, RefreshCw, X } from "lucide-react";
import { VOICE_PRESETS, isExplicitlyMaleVoice } from "@/lib/edenVoicePresets";
import { EdenVoice, applyVoiceChoice, hasNativeEdenVoice, readVoiceChoice, saveVoiceChoice, type EdenVoiceChoice, type InstalledEdenVoice } from "@/lib/edenVoice";

/** PriscillA voice selection is independent from the character, camera, and stage. */
export function EdenVoicePicker({ onClose }: { onClose: () => void }) {
  const [choice, setChoice] = useState<EdenVoiceChoice>(readVoiceChoice);
  const [voices, setVoices] = useState<InstalledEdenVoice[]>([]);
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const refresh = async () => {
    if (!hasNativeEdenVoice()) { setStatus("Offline Android voice requires the native PriscillA APK."); return; }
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
    try { saveVoiceChoice(next); }
    catch (error) { setStatus("Could not save voice choice: " + String(error)); }
    void applyVoiceChoice(next).catch(error => setStatus("Voice selection failed: " + String(error)));
  };
  const preview = async () => {
    setBusy(true);
    setStatus("");
    try {
      if (!hasNativeEdenVoice()) throw new Error("Install the Android APK to preview offline voice.");
      await applyVoiceChoice(choice);
      await EdenVoice.speak({ text: "Hello. I'm PriscillA, and this is how my voice sounds." });
      setStatus("Voice preview started.");
    } catch (error) { setStatus("Voice preview: " + String(error)); }
    finally { setBusy(false); }
  };
  return <section aria-label="PriscillA female voice selection" className="absolute left-2 right-2 top-2 z-40 max-h-[75%] overflow-y-auto rounded border border-amber-600 bg-black/95 p-3 text-xs text-amber-100 shadow-xl">
    <div className="mb-2 flex items-center justify-between">
      <h2 className="text-sm font-semibold text-amber-300">PriscillA's Voice</h2>
      <button type="button" onClick={onClose} className="rounded border border-amber-800 px-2 py-1 text-amber-200"><X size={14} className="inline" /> Close</button>
    </div>
    <label className="mb-3 block">Female voice style
      <select className="mt-1 w-full rounded border border-amber-700 bg-zinc-950 p-2 text-amber-100"
        value={choice.style} onChange={event => select({ style: event.target.value })}>
        {VOICE_PRESETS.map(v => <option key={v.id} value={v.id}>{v.label}</option>)}
      </select>
    </label>
    <label className="mb-3 block">Installed offline English voice
      <select className="mt-1 w-full rounded border border-amber-700 bg-zinc-950 p-2 text-amber-100"
        value={choice.voiceName} onChange={event => select({ voiceName: event.target.value })}>
        <option value="">Auto-select a local voice</option>
        {voices.map(v => <option key={v.name} value={v.name}>{v.name} ({v.lang})</option>)}
      </select>
    </label>
    <p className="mb-3 text-[10px] text-amber-400">These are 20 female-styled pitch/pace presets, not 20 downloaded speech models. Installed voices depend on your phone; entries with male names are hidden, but some voice IDs do not identify gender.</p>
    <label className="mb-2 flex items-center gap-2">Speaking speed
      <input type="range" min="0.6" max="1.5" step="0.05" className="min-w-0 flex-1 accent-amber-500"
        value={choice.rate} onChange={event => select({ rate: Number(event.target.value) })} />
      <span className="w-8 text-right">{choice.rate.toFixed(2)}</span>
    </label>
    <label className="mb-3 flex items-center gap-2">Volume
      <input type="range" min="0" max="1" step="0.05" className="min-w-0 flex-1 accent-amber-500"
        value={choice.volume} onChange={event => select({ volume: Number(event.target.value) })} />
      <span className="w-8 text-right">{Math.round(choice.volume * 100)}%</span>
    </label>
    <div className="flex flex-wrap gap-2">
      <button type="button" disabled={busy} onClick={() => void preview()} className="rounded border border-amber-500 px-3 py-2 disabled:opacity-50"><Volume2 size={14} className="mr-1 inline" />Test voice</button>
      <button type="button" disabled={busy} onClick={() => void EdenVoice.stopSpeaking()} className="rounded border border-amber-700 px-3 py-2"><VolumeX size={14} className="mr-1 inline" />Stop</button>
      <button type="button" onClick={() => void refresh()} className="rounded border border-amber-700 px-3 py-2"><RefreshCw size={14} className="mr-1 inline" />Refresh voices</button>
    </div>
    {status && <p role="status" className="mt-2 rounded border border-amber-800 p-2 text-amber-300">{status}</p>}
  </section>;
}
