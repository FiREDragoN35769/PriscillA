import { connectAssistantMemory } from "@/lib/assistantMemory";
import { useEffect, useRef, useState } from "react";
import { Capacitor, registerPlugin } from "@capacitor/core";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Settings } from "lucide-react";
import { EdenVoice, hasNativeEdenVoice, isEdenAndroid } from "@/lib/edenVoice";

type NativeBridge = {
  isAvailable?: () => boolean;
  isNativeLoaded?: () => boolean;
  status?: () => string;
  modelName?: () => string;
  prepare?: () => string;
};
const EdenInference = registerPlugin<{
  visionStatus(): Promise<{ available: boolean; message: string }>;
}>("EdenInference");

export function SettingsPanel() {
  const [status, setStatus] = useState("Checking native engine…");
  const [memoryStatus, setMemoryStatus] = useState("");
  const [model, setModel] = useState("");
  const [voiceStatus, setVoiceStatus] = useState("Checking offline speech...");
  const [microphoneStatus, setMicrophoneStatus] = useState("Checking on-device recognition...");
  const [visionStatus, setVisionStatus] = useState("Camera vision not checked yet.");
  const [checkingVision, setCheckingVision] = useState(false);
  const lastModelName = useRef("");
  // Local status refreshes as the GGUF loads, without another installation.
  const readModelStatus = () => {
    const bridge = (window as Window & { SINLocalInference?: NativeBridge }).SINLocalInference;
    try {
      if (!bridge) {
        setStatus(isEdenAndroid() ? "Native Android engine was not registered." : "Local AI status is available in the Android APK.");
        setModel("");
      } else {
        setStatus(bridge.status?.() || (bridge.isAvailable?.() ? "Native engine available" : "Native engine unavailable"));
        // Public Downloads can contain very large asset trees. Resolve the
        // filename once after the model is actually ready, not every poll.
        if (bridge.isAvailable?.() && !lastModelName.current) {
          lastModelName.current = bridge.modelName?.() || "";
          setModel(lastModelName.current);
        }
      }
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Native engine error");
    }
  };
  const readVoiceStatus = async () => {
    if (!isEdenAndroid()) {
      setVoiceStatus("Android offline voice is available only in the APK.");
      setMicrophoneStatus("Android microphone status unavailable in web preview.");
      return;
    }
    if (!hasNativeEdenVoice()) {
      setVoiceStatus("Voice plugin is missing from this APK.");
      setMicrophoneStatus("Microphone plugin is missing from this APK.");
      return;
    }
    try {
      const result = await EdenVoice.getStatus();
      setVoiceStatus(result.speechStatus);
      setMicrophoneStatus(result.onDeviceRecognition
        ? "On-device recognizer available; microphone permission required."
        : "No on-device recognizer installed. Cloud transcription is not used.");
    } catch (error) {
      setVoiceStatus(String(error));
      setMicrophoneStatus("Could not check microphone.");
    }
  };
  useEffect(() => {
    readModelStatus();
    void readVoiceStatus();
    const timer = window.setInterval(readModelStatus, 3000);
    return () => window.clearInterval(timer);
  }, []);
  const retryNative = () => {
    const bridge = (window as Window & { SINLocalInference?: NativeBridge }).SINLocalInference;
    try { if (bridge?.prepare) setStatus(bridge.prepare()); }
    catch (error) { setStatus(String(error)); }
    readModelStatus();
    void readVoiceStatus();
  };
  const checkCameraVision = async () => {
    if (Capacitor.getPlatform() !== "android" || !Capacitor.isPluginAvailable("EdenInference")) {
      setVisionStatus("Offline camera vision requires the Android APK.");
      return;
    }
    setCheckingVision(true);
    try {
      const result = await EdenInference.visionStatus();
      setVisionStatus(result.available ? "Offline camera vision ready." : result.message);
    } catch (error) { setVisionStatus("Vision check failed: " + String(error)); }
    finally { setCheckingVision(false); }
  };
  return (
    <div className="flex flex-col h-full p-4 gap-4">
      <div className="flex items-center gap-2"><Settings className="h-5 w-5 text-primary" /><h2 className="font-semibold">PriscillA Native AI Settings</h2></div>
      <Card>
        <CardHeader><CardTitle className="text-sm">Offline inference</CardTitle></CardHeader>
        <CardContent className="space-y-2 text-sm">
          <p>{status}</p>
          <p>Model: {model || "No GGUF detected"}</p>
          <p className="text-xs text-muted-foreground">Uses your dedicated GGUF first, then EdeN's shared chat model. Android file access is required for models in Downloads.</p>
          <button type="button" onClick={retryNative} className="rounded border border-amber-700 px-3 py-2 text-xs text-amber-200">Retry model / refresh voice status</button>
          <p className="text-muted-foreground">PriscillA does not use Gemini, Ollama, LM Studio, or cloud chat providers.</p>
        </CardContent>
      </Card>
      {isEdenAndroid() && <Card>
        <CardHeader><CardTitle className="text-sm">Persistent memory</CardTitle></CardHeader>
        <CardContent className="space-y-2 text-sm">
          <p>Link Download/PriscillA to save remembered facts in shared device storage.</p>
          <button type="button" onClick={() => {
            void connectAssistantMemory().then(() => setMemoryStatus("Memory folder connected."), error => setMemoryStatus(String(error)));
          }} className="rounded border border-amber-700 px-3 py-2 text-xs">Connect memory folder</button>
          {memoryStatus && <p role="status">{memoryStatus}</p>}
        </CardContent>
      </Card>}
      <Card>
        <CardHeader><CardTitle className="text-sm">Voice and microphone (offline only)</CardTitle></CardHeader>
        <CardContent className="space-y-2 text-sm">
          <p>Speaker: {voiceStatus}</p>
          <p>Microphone: {microphoneStatus}</p>
          <p className="text-muted-foreground">If an offline voice or recognizer is missing, PriscillA stays in text mode rather than sending speech to a cloud provider.</p>
        </CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle className="text-sm">Offline camera vision</CardTitle></CardHeader>
        <CardContent className="space-y-2 text-sm">
          <p>{visionStatus}</p>
          <button type="button" disabled={checkingVision} onClick={() => void checkCameraVision()}
            className="rounded border border-amber-700 px-3 py-2 text-xs text-amber-200 disabled:opacity-50">{checkingVision ? "Checking local vision…" : "Check camera vision"}</button>
          <p className="text-xs text-muted-foreground">Requires the matching local Qwen3.5 2B vision projector; camera permission is requested separately in Flyby or Video Chat.</p>
        </CardContent>
      </Card>
    </div>
  );
}
