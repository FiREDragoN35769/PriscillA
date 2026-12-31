import { useCallback, useEffect, useState } from "react";
import {
  consumePendingSharedText, emptyVoiceInputStatus, getVoiceInputStatus, hasNativeVoiceInput,
  openAndroidKeyboardPicker, openAndroidKeyboardSettings, openWisprFlowApp, readVoiceInputPreference,
  resolveVoiceInputMode, saveVoiceInputPreference, subscribeVoiceInputPreference,
  type SinVoiceInputStatus, type VoiceInputPreference,
} from "@/lib/sinVoiceInput";

/** Garden voice-input preference. Wispr Flow is preferred; Android voice input is the fallback. */
export function VoiceInputSettings({ appName }: { appName: string }) {
  const [preference, setPreference] = useState<VoiceInputPreference>(readVoiceInputPreference);
  const [status, setStatus] = useState<SinVoiceInputStatus>(() => emptyVoiceInputStatus());
  const [note, setNote] = useState("");

  const refresh = useCallback(async () => {
    setStatus(await getVoiceInputStatus());
  }, []);

  useEffect(() => subscribeVoiceInputPreference(setPreference), []);
  useEffect(() => {
    void refresh();
    void consumePendingSharedText();
    const onVisible = () => { if (document.visibilityState === "visible") void refresh(); };
    window.addEventListener("focus", onVisible);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.removeEventListener("focus", onVisible);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [refresh]);

  const choose = (next: VoiceInputPreference) => {
    setPreference(saveVoiceInputPreference(next));
    setNote(next === "wispr" ? "Wispr Flow is now the preferred voice input." : "Android voice input is now selected.");
    void refresh();
  };

  const resolved = resolveVoiceInputMode(preference, status);
  const native = hasNativeVoiceInput() && status.native;

  return (
    <div className="space-y-3 text-xs text-amber-100">
      <p className="text-amber-200">
        Choose the voice input for {appName}. Wispr Flow is preferred. If Wispr Flow is unavailable or turned off, the microphone button uses the existing Android on-device voice input.
      </p>
      <div className="space-y-1" role="group" aria-label="Voice input method">
        <button type="button" aria-pressed={preference === "wispr"} onClick={() => choose("wispr")}
          className={`block w-full rounded border px-3 py-2 text-left ${preference === "wispr" ? "border-amber-300 bg-amber-900/50" : "border-amber-900"}`}>
          <strong>Wispr Flow</strong><span className="ml-2 text-amber-300">Preferred</span>
        </button>
        <button type="button" aria-pressed={preference === "android"} onClick={() => choose("android")}
          className={`block w-full rounded border px-3 py-2 text-left ${preference === "android" ? "border-amber-300 bg-amber-900/50" : "border-amber-900"}`}>
          <strong>Android voice input</strong><span className="ml-2 text-amber-300">Existing on-device microphone</span>
        </button>
      </div>

      <div className="rounded border border-amber-800 bg-black/70 p-3" role="status" aria-live="polite">
        <p className="font-semibold text-amber-300">
          {resolved.mode === "wispr" ? "Active route: Wispr Flow" : (resolved.fallback ? "Active route: Android voice input (fallback)" : "Active route: Android voice input")}
        </p>
        <p className="mt-1 text-amber-200">{resolved.reason}</p>
        {native ? (
          <ul className="mt-2 space-y-1">
            <li>Wispr Flow installed: <b>{status.wisprInstalled ? "Yes" : "No"}</b></li>
            <li>Wispr Flow enabled as keyboard: <b>{status.wisprEnabled ? "Yes" : "No"}</b></li>
            <li>Wispr Flow is the active keyboard: <b>{status.wisprActive ? "Yes" : "No"}</b></li>
            <li>Active keyboard: <b className="break-all">{status.activeKeyboard || "Not reported"}</b></li>
          </ul>
        ) : (
          <p className="mt-2">Keyboard checks run in the Android app. This screen keeps the existing voice input as the fallback.</p>
        )}
      </div>

      <div className="flex flex-wrap gap-2">
        <button type="button" className="rounded border border-amber-500 px-3 py-2"
          onClick={() => void openAndroidKeyboardPicker().then(ok => setNote(ok ? "Android keyboard picker opened. Choose Wispr Flow." : "The keyboard picker is available in the Android app."))}>
          Show keyboard picker
        </button>
        <button type="button" className="rounded border border-amber-600 px-3 py-2"
          onClick={() => void openAndroidKeyboardSettings().then(ok => setNote(ok ? "Android keyboard settings opened. Turn on Wispr Flow." : "Keyboard settings open in the Android app."))}>
          Open keyboard settings
        </button>
        <button type="button" className="rounded border border-amber-600 px-3 py-2"
          onClick={() => void openWisprFlowApp().then(result => {
            setNote(result.opened ? "Wispr Flow opened." : "Wispr Flow was not found on this phone.");
            void refresh();
          })}>
          Open Wispr Flow
        </button>
        <button type="button" className="rounded border border-amber-700 px-3 py-2" onClick={() => void refresh()}>Refresh status</button>
      </div>
      {note && <p role="status" className="rounded border border-amber-800 p-2 text-amber-300">{note}</p>}

      <div className="rounded border border-amber-900 bg-black/60 p-3">
        <p className="font-semibold text-amber-200">How to dictate with Wispr Flow</p>
        <ol className="mt-1 list-decimal space-y-1 pl-4 text-amber-200">
          <li>Install Wispr Flow and turn it on as an Android keyboard.</li>
          <li>Tap <b>Show keyboard picker</b> and choose Wispr Flow. Android always asks you to choose the keyboard.</li>
          <li>Tap the {appName} chat box and dictate with Wispr Flow. The words go straight into the chat box.</li>
          <li>To send text to {appName} from another app, share it to {appName} with Android's share sheet.</li>
        </ol>
        <p className="mt-2 text-amber-400">
          {appName} does not use a Wispr Flow API, does not replace your keyboard or microphone, and does not send your speech anywhere. Your wording, punctuation and regional expressions stay as Wispr Flow sends them. Nothing is added to the cloud.
        </p>
      </div>
    </div>
  );
}
