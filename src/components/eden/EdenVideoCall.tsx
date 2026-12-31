import { useEffect, useRef, useState } from "react";
import { registerPlugin, Capacitor } from "@capacitor/core";
import { Mic, MicOff, Video, VideoOff, PhoneOff } from "lucide-react";
import { EdenVoice, applyVoiceChoice, hasNativeEdenVoice, isEdenAndroid, speakWebReply, type EdenVoiceEvent } from "@/lib/edenVoice";
import { buildEdenSystemPrompt } from "@/lib/edenPersonality";
import { edenMemoryPrompt } from "@/lib/edenMemory";
import { readEdenReply } from "@/lib/sin-chat-controls";
import { generateEdenChat } from "@/lib/edenInference";
import type { EdeNAction } from "@/lib/edenMotion";

interface CameraPlugin { requestCamera(): Promise<{ granted: boolean }> }
const EdenCamera = registerPlugin<CameraPlugin>("EdenCamera");
const NativeInference = registerPlugin<{
  visionStatus(): Promise<{ available: boolean; message: string }>;
  describeImage(options: { base64: string; prompt: string }): Promise<{ description: string }>;
}>("EdenInference");
type Inference = {
  isAvailable?: () => boolean; status?: () => string; prepare?: () => string;
  generateChat?: (json: string) => string; visionAvailable?: () => boolean;
  describeImage?: (base64: string, prompt: string) => string;
};
const inference = () => (window as Window & { SINLocalInference?: Inference }).SINLocalInference;

/** Offline personal video conversation, not a network/WebRTC call. */
export function EdenVideoCall({ onClose }: { onClose: () => void }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const cameraStream = useRef<MediaStream | null>(null);
  const active = useRef(true);
  const processing = useRef(false);
  const mutedRef = useRef(false);
  const listeningRef = useRef(false);
  const transcriptHistory = useRef<{ role: "user" | "assistant"; content: string }[]>([]);
  const [cameraOn, setCameraOn] = useState(false);
  const [visionReady, setVisionReady] = useState(false);
  const [muted, setMuted] = useState(false);
  const [listening, setListening] = useState(false);
  const [notice, setNotice] = useState("");
  const [cameraAttempt, setCameraAttempt] = useState(0);

  useEffect(() => {
    active.current = true;
    let cancelled = false;
    async function openCamera() {
      try {
        if (isEdenAndroid() && Capacitor.isPluginAvailable("EdenCamera")) {
          const grant = await EdenCamera.requestCamera();
          if (!grant.granted) throw new Error("Camera permission denied");
        }
        if (!navigator.mediaDevices?.getUserMedia) throw new Error("Camera preview is unavailable in this APK");
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: false, video: { facingMode: "user", width: { ideal: 720 }, height: { ideal: 960 } },
        });
        if (cancelled) { stream.getTracks().forEach(track => track.stop()); return; }
        cameraStream.current = stream;
        const video = videoRef.current;
        if (video) { video.srcObject = stream; void video.play().catch(() => {}); }
        setCameraOn(true);
        if (isEdenAndroid() && Capacitor.isPluginAvailable("EdenInference")) {
          void NativeInference.visionStatus().then(result => {
            if (!cancelled) setVisionReady(result.available);
          }).catch(() => { if (!cancelled) setVisionReady(false); });
        } else setVisionReady(Boolean(inference()?.visionAvailable?.()));
      } catch (error) {
        if (!cancelled) { setCameraOn(false); setVisionReady(false); setNotice("Camera: " + String(error)); }
      }
    }
    void openCamera();
    return () => {
      cancelled = true;
      cameraStream.current?.getTracks().forEach(track => track.stop());
      cameraStream.current = null;
    };
  }, [cameraAttempt]);

  useEffect(() => {
    if (!cameraOn || !isEdenAndroid() || !Capacitor.isPluginAvailable("EdenInference")) return;
    let cancelled = false;
    const check = async () => {
      try {
        const result = await NativeInference.visionStatus();
        if (!cancelled) setVisionReady(result.available);
      } catch { if (!cancelled) setVisionReady(false); }
    };
    void check();
    const interval = window.setInterval(() => void check(), 4000);
    return () => { cancelled = true; window.clearInterval(interval); };
  }, [cameraOn]);

  const captureFrame = async (): Promise<string | null> => {
    const video = videoRef.current;
    if (!video || !cameraStream.current || !video.videoWidth) return null;
    const canvas = document.createElement("canvas");
    const scale = Math.min(1, 640 / video.videoWidth);
    canvas.width = Math.max(1, Math.round(video.videoWidth * scale));
    canvas.height = Math.max(1, Math.round(video.videoHeight * scale));
    canvas.getContext("2d")?.drawImage(video, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/jpeg", 0.68).split(",")[1] || null;
  };

  const restartListening = () => {
    if (!active.current || processing.current || mutedRef.current || !hasNativeEdenVoice() || listeningRef.current) return;
    void EdenVoice.startListening().then(() => {
      if (active.current) { listeningRef.current = true; setListening(true); }
    }).catch(error => {
      if (!active.current) return;
      const detail = String(error);
      setNotice(detail.toLowerCase().includes("permission")
        ? "Microphone blocked. Android Settings > Apps > PriscillA > Permissions > Microphone > Allow, then tap the microphone here."
        : "Microphone: " + detail);
    });
  };

  const onTranscript = async (spoken: string) => {
    const text = spoken.trim();
    if (!text || !active.current || processing.current) return;
    processing.current = true;
    let speaking = false;
    listeningRef.current = false;
    setListening(false);
    try {
      const bridge = inference();
      const hasNativePlugin = isEdenAndroid() && Capacitor.isPluginAvailable("EdenInference");
      if (!hasNativePlugin && (!bridge?.generateChat || !bridge.isAvailable?.())) {
        bridge?.prepare?.();
        throw new Error(bridge?.status?.() || "Native inference plugin unavailable in this build.");
      }
      // Only say PriscillA can see something after the installed local vision model
      // has actually returned an observation from the camera frame.
      let observation = "";
      const frame = await captureFrame();
      if (frame && hasNativePlugin) {
        const status = await NativeInference.visionStatus();
        if (active.current) setVisionReady(status.available);
        if (status.available) {
          const result = await NativeInference.describeImage({
            base64: frame,
            prompt: "Describe only what is visible in this current camera frame. Be concise."
          });
          observation = result.description || "";
        }
      } else if (frame && bridge?.visionAvailable?.() && bridge.describeImage) {
        observation = bridge.describeImage(frame, "Describe only what is visible in this camera frame.");
      }
      const humanInput = observation ? text + "\n[Current camera observation: " + observation.slice(0, 500) + "]" : text;
      const history = [...transcriptHistory.current, { role: "user" as const, content: humanInput }].slice(-7);
      const payload = JSON.stringify([
        { role: "system", content: buildEdenSystemPrompt() + edenMemoryPrompt() +
          "\nThis is a voice-only phone call. Talk like a real person on the phone: warm, relaxed, short flowing sentences, contractions, small natural reactions, no lists, no headings and no stiff phrases. Reply conversationally and briefly. Do not claim camera sight without a supplied observation." },
        ...history,
      ]);
      const answer = readEdenReply(await generateEdenChat(payload, () => {
        if (!bridge?.generateChat) throw new Error("Native AI bridge unavailable.");
        return bridge.generateChat(payload);
      }));
      for (const action of answer.actions) {
        const mapped: EdeNAction = action === "reach" ? "wave" : action === "tail" ? "look" : action === "crawl" ? "walk" : action;
        window.dispatchEvent(new CustomEvent("eden:motion-request", { detail: { action: mapped } }));
      }
      transcriptHistory.current = [...history, { role: "assistant" as const, content: answer.text }].slice(-12);
      if (active.current && answer.text) {
        if (hasNativeEdenVoice()) {
          window.dispatchEvent(new CustomEvent("eden:motion-request", { detail: { action: "talk" } }));
          await applyVoiceChoice();
          await EdenVoice.speak({ text: answer.text });
          speaking = true;
        }
        else if (!isEdenAndroid() && "speechSynthesis" in window) {
          speakWebReply(answer.text, {
            onStart: () => window.dispatchEvent(new CustomEvent("eden:motion-request", { detail: { action: "talk" } })),
            onEnd: () => {
              window.dispatchEvent(new CustomEvent("eden:motion-request", { detail: { action: "idle" } }));
              if (active.current) restartListening();
            },
            onError: () => window.dispatchEvent(new CustomEvent("eden:motion-request", { detail: { action: "idle" } })),
          });
          speaking = true;
        }
      }
      if (active.current) setNotice("");
    } catch (error) {
      window.dispatchEvent(new CustomEvent("eden:motion-request", { detail: { action: "idle" } }));
      if (active.current) setNotice("PriscillA: " + String(error));
    } finally {
      processing.current = false;
      if (!speaking) restartListening();
      // Native TTS sends 'speechComplete' when audio actually finishes.
    }
  };

  useEffect(() => {
    if (!hasNativeEdenVoice()) {
      setNotice(isEdenAndroid() ? "Offline voice is unavailable in this APK." : "This browser needs a speech recognition engine.");
      return;
    }
    let cancelled = false;
    let remove: (() => Promise<void>) | undefined;
    void EdenVoice.addListener("voiceEvent", (event: EdenVoiceEvent) => {
      if (cancelled) return;
      if (event.state === "idle") { listeningRef.current = false; setListening(false); }
      if (event.state === "listening" || event.state === "hearing") { listeningRef.current = true; setListening(true); }
      if (event.transcript) void onTranscript(event.transcript);
      if (event.speechComplete) {
        window.dispatchEvent(new CustomEvent("eden:motion-request", { detail: { action: "idle" } }));
        if (!processing.current) restartListening();
      }
      if (event.noMatch) {
        setNotice("I didn't catch any words. Please speak again.");
        window.setTimeout(() => { if (active.current && !mutedRef.current) restartListening(); }, 400);
      }
      if (event.error) setNotice(event.error);
    }).then(handle => {
      if (cancelled) { void handle.remove(); return; }
      remove = () => handle.remove();
      inference()?.prepare?.();
      restartListening();
    }).catch(error => { if (!cancelled) setNotice(String(error)); });
    return () => {
      cancelled = true;
      active.current = false;
      listeningRef.current = false;
      void remove?.();
      void EdenVoice.stopListening().catch(() => {});
      void EdenVoice.stopSpeaking().catch(() => {});
    };
  }, []);

  const toggleMicrophone = () => {
    // If Android denied the initial permission request, a tap must retry it,
    // rather than silently switching the microphone into the muted state.
    if (!listeningRef.current && !mutedRef.current) { restartListening(); return; }
    mutedRef.current = !mutedRef.current;
    setMuted(mutedRef.current);
    if (mutedRef.current) {
      listeningRef.current = false;
      setListening(false);
      void EdenVoice.stopListening().catch(() => {});
    } else restartListening();
  };
  const leave = () => {
    window.dispatchEvent(new CustomEvent("eden:motion-request", { detail: { action: "idle" } }));
    active.current = false;
    cameraStream.current?.getTracks().forEach(track => track.stop());
    void EdenVoice.stopListening().catch(() => {});
    void EdenVoice.stopSpeaking().catch(() => {});
    onClose();
  };
  return <div className="pointer-events-none absolute inset-0 z-30">
    <video ref={videoRef} className="pointer-events-none absolute -left-[9999px] top-0 h-px w-px opacity-0"
      aria-hidden="true" playsInline muted autoPlay />
    <div className="absolute left-3 right-3 top-3 rounded-lg border border-[#7db8a4] bg-black/80 px-3 py-2 text-center text-xs text-[#c5e6ce]"
      role="status">
      {cameraOn
        ? visionReady ? "Camera connected · PriscillA's local vision is ready to assess a frame."
          : "Camera connected · PriscillA's local vision is not ready yet."
        : "Camera is off · PriscillA cannot see through it."}
    </div>
    <div className="pointer-events-auto absolute bottom-5 left-1/2 flex -translate-x-1/2 items-center gap-4 rounded-full border border-amber-500 bg-black/85 px-5 py-3">
      <button type="button" aria-label={muted ? "Unmute microphone" : listening ? "Mute microphone" : "Enable microphone"} title={listening ? "Listening" : "Tap to enable microphone"} onClick={toggleMicrophone} className="text-amber-200">
        {muted ? <MicOff /> : <Mic />}
      </button>
      <button type="button" aria-label={cameraOn ? "Turn off camera" : "Turn on camera"} onClick={() => {
        if (cameraOn) { cameraStream.current?.getTracks().forEach(t => t.stop()); cameraStream.current = null; setCameraOn(false); setVisionReady(false); }
        else setCameraAttempt(attempt => attempt + 1);
      }} className="text-amber-200">{cameraOn ? <Video /> : <VideoOff />}</button>
      <button type="button" aria-label="End video chat" title="End video chat" onClick={leave} className="rounded-full bg-red-800 p-3 text-white"><PhoneOff /></button>
    </div>
    {notice && <div role="alert" className="pointer-events-auto absolute bottom-24 left-3 right-3 rounded border border-amber-700 bg-black/90 p-2 text-center text-xs text-amber-200">{notice}</div>}
    <span className="sr-only">{listening ? "Microphone listening" : "Microphone not listening"}</span>
  </div>;
}
