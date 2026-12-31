import { useState, useRef, useEffect, useCallback } from "react";
import { Capacitor } from "@capacitor/core";
import type { ChatMessage } from "@/types";
import { edenPersonality, buildEdenSystemPrompt } from "@/lib/edenPersonality";
import { FadingBubble } from "@/components/eden/FadingBubble";
import { loadCompanionSettings, saveCompanionSettings, subscribeCompanionSettings } from "@/lib/companionSettings";
import { dismissEdenKeyboard } from "@/lib/edenKeyboard";
import { generateEdenChat } from "@/lib/edenInference";
import type { EdeNAction } from "@/lib/edenMotion";
import { commandFromChat, requestsApproach } from "@/lib/edenCommands";
import { clipFromChat, edenClipLabel } from "@/lib/edenClipLibrary";
import { readEdenReply } from "@/lib/sin-chat-controls";
import { edenMemoryPrompt, rememberEdenFact } from "@/lib/edenMemory";
import { relevantDomainKnowledge } from "@/lib/domainKnowledge";
import { EdenVoice, applyVoiceChoice, hasNativeEdenVoice, isEdenAndroid } from "@/lib/edenVoice";
import { CHAT_INPUT_EVENT, appendTranscript, consumePendingSharedText, getVoiceInputStatus, readVoiceInputPreference, resolveVoiceInputMode } from "@/lib/sinVoiceInput";
import { poseLibraryPrompt, poseRequestFromChat, type GardenPoseRequest } from "@/lib/gardenPoseLibrary";
import { furnitureKnowledgePrompt } from "@/lib/gardenFurniture";
import { attachmentKind, describeEdenAttachment, type NativeVision } from "@/lib/edenAttachment";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Trash2, MessageSquare, Mic, X, Paperclip } from "lucide-react";

export function ChatPanel() {
  const [messages, setMessages] = useState<ChatMessage[]>(() => { try { const saved = JSON.parse(localStorage.getItem("eden-chat-history-v1") || "[]"); return Array.isArray(saved) ? saved.filter((m): m is ChatMessage => (m?.role === "user" || m?.role === "assistant") && typeof m?.content === "string" && m.content !== edenPersonality.greeting).slice(-100) : []; } catch { return []; } });
  const [input, setInput] = useState("");
  const [streaming, setStreaming] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [inputFocused, setInputFocused] = useState(false);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const compose = (event: Event) => {
      const action = (event as CustomEvent<string>).detail;
      if (action==="attach") { fileRef.current?.click(); return; }
      setHistoryOpen(false);
      if(action!=="chat") setInput(previous => previous ? action+"\n"+previous : action);
      inputRef.current?.focus();
    };
    window.addEventListener("companion:compose", compose);
    return () => window.removeEventListener("companion:compose", compose);
  }, []);
  const [attachment, setAttachment] = useState<File | null>(null);
  const [listening, setListening] = useState(false);
  const [voiceMode, setVoiceMode] = useState(false);
  const [voiceInputNote, setVoiceInputNote] = useState("");
  const recognitionRef = useRef<{ stop: () => void } | null>(null);
  const [companion, setCompanion] = useState(loadCompanionSettings);
  useEffect(() => subscribeCompanionSettings(setCompanion), []);
  const speechEnabled = companion.spokenReplies;
  const voiceModeRef = useRef(false);
  const streamingRef = useRef(false);
  const turnRef = useRef(0);
  const pendingVoiceRef = useRef("");
  const spokenGuardRef = useRef({ text: "", until: 0 });
  const resumeTimerRef = useRef<number | undefined>(undefined);
  const startListeningRef = useRef<() => void>(() => {});
  const latestSendRef = useRef<(override?: string) => void>(() => {});
  const systemPrompt = buildEdenSystemPrompt() + edenMemoryPrompt();
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const preparedRef = useRef(false);

  const scrollToBottom = useCallback(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, []);

  useEffect(() => {
    scrollToBottom();
  }, [messages, scrollToBottom]);

  useEffect(() => {
    const bridge = (window as Window & { SINLocalInference?: { prepare?: () => string; isNativeLoaded?: () => boolean; isAvailable?: () => boolean; status?: () => string; modelLoadProgress?: () => number } }).SINLocalInference;
    if (bridge?.prepare && !preparedRef.current) {
      preparedRef.current = true;
      bridge.prepare();
    }
    if (!bridge) return;
    const report = (active: boolean, percent: number | null, text: string) =>
      window.dispatchEvent(new CustomEvent("eden:model-load", { detail: { active, percent, text } }));
    let wasReady = false;
    const tick = () => {
      let ready = false;
      let nativeLoaded = false;
      let progress = 0;
      let statusText = "";
      try { ready = Boolean(bridge.isAvailable?.()); } catch { ready = false; }
      try { nativeLoaded = Boolean(bridge.isNativeLoaded?.()); } catch { nativeLoaded = false; }
      try { const value = Number(bridge.modelLoadProgress?.()); if (Number.isFinite(value)) progress = Math.min(100, Math.max(0, Math.round(value))); } catch { /* bridge pending */ }
      try { statusText = String(bridge.status?.() || ""); } catch { statusText = ""; }
      if (ready) {
        if (!wasReady) { wasReady = true; report(false, 100, statusText); }
        return;
      }
      wasReady = false;
      const waiting = nativeLoaded && !/unavailable|not found|needs Files|Allow .* file access/i.test(statusText);
      report(waiting, progress > 0 ? progress : null, statusText);
    };
    tick();
    const timer = window.setInterval(tick, 400);
    return () => { window.clearInterval(timer); report(false, 100, ""); };
  }, []);

  const speakReply = useCallback((reply: string) => {
    window.dispatchEvent(new CustomEvent("eden:vr-reply", { detail: { text: reply } }));
    if (!speechEnabled) return;
    spokenGuardRef.current = { text: reply.toLowerCase(), until: Date.now() + Math.min(90000, 2500 + reply.length * 90) };
    const animate = (action: EdeNAction) =>
      window.dispatchEvent(new CustomEvent("eden:motion-request", { detail: { action } }));
    if (hasNativeEdenVoice()) {
      animate("talk");
      void applyVoiceChoice().then(() => EdenVoice.speak({ text: reply })).catch(error => {
        animate("idle");
        setMessages(prev => [...prev, { role: "assistant", content: "Offline voice: " + String(error) }]);
      });
      return;
    }
    // Never substitute a web or cloud speech service on Android.
    if (isEdenAndroid() || !("speechSynthesis" in window)) return;
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(reply);
    utterance.rate = 1;
    utterance.onstart = () => animate("talk");
    utterance.onend = () => animate("idle");
    utterance.onerror = () => animate("idle");
    window.speechSynthesis.speak(utterance);
  }, [speechEnabled]);

  const sendMessage = useCallback(async (override?: string) => {
    const trimmed = (override ?? input).trim();
    if ((!trimmed && !attachment) || streamingRef.current) return;
    const display = attachment ? (trimmed ? trimmed + "\n" : "") + "📎 " + attachment.name : trimmed;
    const userMsg: ChatMessage = { role: "user", content: display };
    const newMessages = [...messages, userMsg];
    setMessages(newMessages);
    setInput("");
    inputRef.current?.blur();
    setInputFocused(false);
    dismissEdenKeyboard();
    streamingRef.current = true;
    setStreaming(true);
    const turn = ++turnRef.current;

    try {
      const memoryRequest = attachment ? null : trimmed.match(/^(?:please\s+)?remember(?:\s+that)?[\s:,]+([\s\S]+)$/i);
      if (memoryRequest) {
        const saved = rememberEdenFact(memoryRequest[1]);
        const reply = saved ? "I saved that to my local memory." : "I could not save that to device memory.";
        setMessages(prev => [...prev, { role: "assistant", content: reply }]);
        speakReply(reply);
        return;
      }
      const requestedClip = attachment ? null : clipFromChat(trimmed);
      if (requestedClip) {
        const detail: { name: string; accepted?: boolean; reason?: string } = { name: requestedClip };
        window.dispatchEvent(new CustomEvent("eden:clip-request", { detail }));
        const reply = detail.accepted
          ? `Playing "${edenClipLabel(requestedClip)}" now on my 3D body.`
          : (detail.reason || "That animation is not ready yet.");
        setMessages(prev => [...prev, { role: "assistant", content: reply }]);
        speakReply(reply);
        return;
      }
      const requestedPose = attachment ? null : poseRequestFromChat(trimmed);
      if (requestedPose) {
        const detail: GardenPoseRequest & { accepted?: boolean; reason?: string; message?: string } = { ...requestedPose };
        window.dispatchEvent(new CustomEvent("eden:pose-request", { detail }));
        const reply = detail.accepted
          ? (detail.message || "Okay.")
          : (detail.reason || "My 3D body isn't ready for that pose yet.");
        setMessages(prev => [...prev, { role: "assistant", content: reply }]);
        speakReply(reply);
        return;
      }
      const directAction = attachment ? null : commandFromChat(trimmed);
      if (directAction) {
        const detail: { action: EdeNAction; accepted?: boolean; reason?: string; message?: string; approachViewer?: boolean } = {
          action: directAction,
          approachViewer: directAction === "walk" && requestsApproach(trimmed),
        };
        window.dispatchEvent(new CustomEvent("eden:motion-request", { detail }));
        const reply = detail.accepted
          ? (directAction === "walk" && detail.approachViewer
            ? "Yes. I am walking to you now. My 3D body is moving across the stage toward you."
            : (detail.message || "Watch me."))
          : (detail.reason || "My body isn't ready to move yet.");
        setMessages(prev => [...prev, { role: "assistant", content: reply }]);
        speakReply(reply);
        return;
      }
      {
        const bridge = (window as Window & { SINLocalInference?: NativeVision & { isAvailable?: () => boolean; status?: () => string; prepare?: () => string; generateChat?: (json: string) => string } }).SINLocalInference;
        const nativePluginReady = Capacitor.getPlatform() === "android" && Capacitor.isPluginAvailable("EdenInference");
        if (!nativePluginReady && (!bridge?.isAvailable?.() || !bridge.generateChat)) {
          bridge?.prepare?.();
          setMessages((prev) => [...prev, { role: "assistant", content: `⚠ Native AI not ready: ${bridge?.status?.() || "Android inference plugin unavailable in this build."}` }]);
          return;
        }
        let context = "";
        if (attachment) {
          context = await describeEdenAttachment(attachment, trimmed || "Please tell me about what I shared.", bridge);
        }
        const recent = newMessages.slice(-7).map((message, index, array) => ({
          ...message,
          content: index === array.length - 1 && attachment
            ? ((trimmed || "Please explain this attachment.") + "\n" + context).slice(0, 17000)
            : message.content.slice(0, 800),
        }));
        const payload = JSON.stringify([{ role: "system", content: systemPrompt + relevantDomainKnowledge(trimmed) + " " + furnitureKnowledgePrompt() + " " + poseLibraryPrompt() + "\nWhen provided with user-attached text or a vision observation, discuss only what was actually extracted, and mention partial video-frame or page limits." }, ...recent]);
        const result = await generateEdenChat(payload, () => {
          if (!bridge?.generateChat) throw new Error("Native AI bridge unavailable.");
          return bridge.generateChat(payload);
        });
        if (turn !== turnRef.current) return;
        const parsed = readEdenReply(result);
        for (const requested of parsed.actions) {
          const action: EdeNAction = requested === "reach" ? "wave" : requested === "flap" ? "flap" : requested === "stand" ? "stand" : requested === "sit" ? "sit" : requested === "crawl" ? "walk" : requested === "tail" ? "look" : requested;
          window.dispatchEvent(new CustomEvent("eden:motion-request", { detail: { action } }));
        }
        const reply = parsed.text.trim() || "I'm here.";
        setMessages((prev) => [...prev, { role: "assistant", content: reply }]);
        speakReply(reply);
        if (attachment) setAttachment(null);
        return;
      }
    } catch (err: unknown) {
      if (err instanceof Error && err.name !== "AbortError") {
        setMessages((prev) => [
          ...prev,
          { role: "assistant", content: `⚠ Connection failed: ${err.message}. Check the native engine installation.` },
        ]);
      }
    } finally {
      streamingRef.current = false;
      setStreaming(false);
      const pending = pendingVoiceRef.current;
      if (pending && voiceModeRef.current) {
        pendingVoiceRef.current = "";
        window.setTimeout(() => latestSendRef.current(pending), 30);
      }
    }
  }, [input, attachment, messages, systemPrompt, speakReply]);
  latestSendRef.current = (override?: string) => { void sendMessage(override); };

  useEffect(() => { try { localStorage.setItem("eden-chat-history-v1", JSON.stringify(messages.slice(-100))); } catch { /* Storage unavailable or full; keep the current conversation in memory. */ } }, [messages]);

  useEffect(() => {
    const clear = () => { setMessages([]); try { localStorage.removeItem("eden-chat-history-v1"); } catch { /* storage unavailable */ } };
    const exportChat = () => {
      const text = messages.map(msg => `${msg.role === "user" ? "You" : "PriscillA"}: ${msg.content}`).join("\n\n");
      const url = URL.createObjectURL(new Blob([text], { type: "text/plain" }));
      const link = document.createElement("a");
      link.href = url;
      link.download = `PriscillA-chat-${new Date().toISOString().slice(0, 10)}.txt`;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    };
    window.addEventListener("eden:clear-chat-history", clear);
    window.addEventListener("eden:new-chat", clear);
    window.addEventListener("eden:export-chat", exportChat);
    return () => {
      window.removeEventListener("eden:clear-chat-history", clear);
      window.removeEventListener("eden:new-chat", clear);
      window.removeEventListener("eden:export-chat", exportChat);
    };
  }, [messages]);
  useEffect(() => {
    const toggle = () => setHistoryOpen(open => !open);
    window.addEventListener("eden:toggle-chat-options", toggle);
    return () => window.removeEventListener("eden:toggle-chat-options", toggle);
  }, []);

  const isOwnSpeechEcho = (transcript: string) => {
    const guard = spokenGuardRef.current;
    if (Date.now() > guard.until) return false;
    const words = transcript.toLowerCase().match(/[a-z0-9']+/g) || [];
    if (!words.length) return false;
    const spoken = new Set(guard.text.match(/[a-z0-9']+/g) || []);
    let hits = 0;
    for (const word of words) if (spoken.has(word)) hits++;
    return hits / words.length >= 0.6;
  };

  const scheduleResume = useCallback(() => {
    if (!voiceModeRef.current) return;
    window.clearTimeout(resumeTimerRef.current);
    resumeTimerRef.current = window.setTimeout(() => startListeningRef.current(), 350);
  }, []);

  const exitVoiceMode = useCallback(() => {
    voiceModeRef.current = false;
    setVoiceMode(false);
    setListening(false);
    window.clearTimeout(resumeTimerRef.current);
    try { recognitionRef.current?.stop(); } catch { /* already stopped */ }
    recognitionRef.current = null;
    if (hasNativeEdenVoice()) void EdenVoice.stopListening().catch(() => {});
  }, []);

  const sendVoiceText = useCallback((text: string) => {
    const clean = text.trim();
    if (!clean) { scheduleResume(); return; }
    if (hasNativeEdenVoice()) void EdenVoice.stopSpeaking().catch(() => {});
    else window.speechSynthesis?.cancel();
    if (streamingRef.current) {
      turnRef.current++;
      pendingVoiceRef.current = clean;
      return;
    }
    setInput("");
    setHistoryOpen(false);
    latestSendRef.current(clean);
  }, [scheduleResume]);

  const startListening = useCallback(() => {
    if (!voiceModeRef.current) return;
    window.clearTimeout(resumeTimerRef.current);
    setListening(true);
    if (!hasNativeEdenVoice()) {
      const SpeechRecognitionCtor = (window as unknown as { SpeechRecognition?: new () => any; webkitSpeechRecognition?: new () => any }).SpeechRecognition ?? (window as unknown as { webkitSpeechRecognition?: new () => any }).webkitSpeechRecognition;
      if (!SpeechRecognitionCtor) { setListening(false); setMessages(prev => [...prev, { role: "assistant", content: "Microphone speech recognition is not installed in this build." }]); return; }
      const recognition = new SpeechRecognitionCtor();
      recognition.continuous = true;
      recognition.interimResults = false;
      recognition.onresult = (event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => {
        const text = String(event.results?.[event.results.length - 1]?.[0]?.transcript || "").trim();
        if (text && !isOwnSpeechEcho(text)) sendVoiceText(text);
      };
      recognition.onerror = () => setListening(false);
      recognition.onend = () => { setListening(false); if (voiceModeRef.current) scheduleResume(); };
      recognitionRef.current = recognition;
      try { recognition.start(); } catch { setListening(false); scheduleResume(); }
      return;
    }
    void EdenVoice.startListening().then(() => { if (voiceModeRef.current) setListening(true); }).catch(error => {
      if (!voiceModeRef.current) return;
      setMessages(prev => [...prev, { role: "assistant", content: "Microphone: " + String(error) }]);
      exitVoiceMode();
    });
  }, [exitVoiceMode, scheduleResume, sendVoiceText]);
  startListeningRef.current = startListening;

  const enterVoiceMode = async () => {
    const preference = readVoiceInputPreference();
    const resolved = resolveVoiceInputMode(preference, await getVoiceInputStatus());
    if (resolved.mode === "wispr") {
      // Wispr Flow sends dictation through the Android keyboard into the focused chat box.
      setHistoryOpen(false);
      setVoiceInputNote(resolved.reason);
      window.setTimeout(() => inputRef.current?.focus(), 0);
      return;
    }
    if (preference === "wispr") setVoiceInputNote(resolved.reason);
    if (!hasNativeEdenVoice()) {
      if (isEdenAndroid()) { setMessages(prev => [...prev, { role: "assistant", content: "Offline microphone module is not installed in this APK." }]); return; }
      const hasWeb = ("SpeechRecognition" in window) || ("webkitSpeechRecognition" in window);
      if (!hasWeb) { setMessages(prev => [...prev, { role: "assistant", content: "Microphone speech recognition is not installed in this build." }]); return; }
    }
    const next = saveCompanionSettings({ spokenReplies: true });
    setCompanion(next);
    voiceModeRef.current = true;
    setVoiceMode(true);
    setHistoryOpen(false);
    startListeningRef.current();
  };

  const toggleVoiceMode = () => {
    if (voiceModeRef.current) exitVoiceMode();
    else void enterVoiceMode();
  };
  const vrTalkRef = useRef<() => void>(() => {});
  vrTalkRef.current = toggleVoiceMode;
  useEffect(() => {
    const onVrTalk = () => vrTalkRef.current();
    window.addEventListener("eden:vr-talk-toggle", onVrTalk);
    return () => window.removeEventListener("eden:vr-talk-toggle", onVrTalk);
  }, []);

  useEffect(() => {
    if (!hasNativeEdenVoice()) return;
    let cancelled = false;
    let remove: (() => Promise<void>) | undefined;
    void EdenVoice.addListener("voiceEvent", event => {
      if (event.speechComplete) {
        window.dispatchEvent(new CustomEvent("eden:motion-request", { detail: { action: "idle" } }));
        scheduleResume();
        return;
      }
      if (event.error) {
        if (voiceModeRef.current) {
          setMessages(prev => [...prev, { role: "assistant", content: event.error! }]);
          exitVoiceMode();
        }
        return;
      }
      if (event.transcript) {
        setListening(false);
        if (!isOwnSpeechEcho(event.transcript)) sendVoiceText(event.transcript);
        else scheduleResume();
        return;
      }
      if (event.noMatch) { setListening(false); scheduleResume(); return; }
      if (event.state) setListening(event.state === "listening" || event.state === "hearing");
      if (event.state === "idle" && voiceModeRef.current) scheduleResume();
    }).then(handle => {
      if (cancelled) void handle.remove();
      else remove = () => handle.remove();
    }).catch(() => {});
    return () => {
      cancelled = true;
      window.clearTimeout(resumeTimerRef.current);
      voiceModeRef.current = false;
      void remove?.();
      void EdenVoice.stopListening().catch(() => {});
    };
  }, [exitVoiceMode, scheduleResume, sendVoiceText]);

  useEffect(() => () => { recognitionRef.current?.stop(); window.speechSynthesis?.cancel(); }, []);


  const clearChat = () => {
    setMessages([]);
    try { localStorage.removeItem("eden-chat-history-v1"); } catch { /* storage unavailable */ }
  };

  useEffect(() => {
    const receiveWisprText = (event: Event) => {
      const text = (event as CustomEvent<{ text?: string }>).detail?.text;
      if (typeof text !== "string" || !text.trim()) return;
      setHistoryOpen(false);
      setInput(previous => appendTranscript(previous, text));
      setVoiceInputNote("");
      window.setTimeout(() => inputRef.current?.focus(), 0);
    };
    window.addEventListener(CHAT_INPUT_EVENT, receiveWisprText);
    const consumeShared = () => { void consumePendingSharedText(); };
    consumeShared();
    const onVisible = () => { if (document.visibilityState === "visible") consumeShared(); };
    window.addEventListener("focus", onVisible);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.removeEventListener(CHAT_INPUT_EVENT, receiveWisprText);
      window.removeEventListener("focus", onVisible);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if ((e.key === "Enter" || e.keyCode === 13) && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      sendMessage();
    }
  };

  return (
    <div className="flex flex-col w-full min-w-0 text-amber-100">
      {historyOpen && (
        <div className="max-h-[24dvh] overflow-hidden border-t border-amber-700 bg-black/95 p-2">
          <div className="flex items-center justify-between pb-1">
            <span className="text-xs text-amber-300">Conversation</span>
            <div className="flex items-center gap-1">
              <Button variant="ghost" size="icon" className="h-7 w-7" title="Clear messages" onClick={clearChat}><Trash2 className="h-4 w-4" /></Button>
              <Button variant="ghost" size="icon" className="h-7 w-7" title="Close conversation" onClick={() => setHistoryOpen(false)}><X className="h-4 w-4" /></Button>
            </div>
          </div>
          <ScrollArea className="h-[16dvh]">
            <div className="space-y-2 pb-2">
              {messages.map((msg, i) => (
                <div key={i} className={msg.role === "user" ? "ml-10 rounded-lg bg-amber-900/40 p-2 text-sm" : "mr-6 rounded-lg bg-zinc-900 p-2 text-sm"}>
                  <p className="whitespace-pre-wrap break-words">{msg.content}</p>
                </div>
              ))}
              <div ref={messagesEndRef} />
            </div>
          </ScrollArea>
        </div>
      )}
      {!historyOpen && !voiceMode && messages.length > 0 && (
        <div className={`mx-auto mb-2 flex w-[92%] min-w-0 flex-col gap-2 overflow-y-auto ${inputFocused ? "max-h-[22dvh]" : "max-h-[52dvh]"}`} aria-label="Recent chat messages">
          {messages.map((message, index) => ({ message, index })).slice(-Math.max(1, companion.recentMessages)).map(({ message, index }) => (
            <FadingBubble key={index} text={message.content}
              className={message.role === "user"
                ? "self-end max-w-[94%] rounded-2xl border border-yellow-600 bg-[#ebba36] px-4 py-3 leading-6 text-black shadow-xl"
                : "self-start max-w-[94%] rounded-2xl border border-amber-900/50 bg-[#211d19]/95 px-4 py-3 leading-6 text-amber-100 shadow-xl"}>
              <p className="whitespace-pre-wrap break-words" style={{ fontSize: "var(--companion-chat-font, 16px)" }}>{message.content}</p>
            </FadingBubble>
          ))}
          {streaming && <div className="self-start rounded-xl bg-[#211d19]/95 px-4 py-2 text-amber-200">PriscillA is thinking…</div>}
          <div ref={messagesEndRef} />
        </div>
      )}
      {attachment && <div className="flex items-center justify-between gap-2 border-t border-amber-800 bg-black/90 px-3 py-2 text-xs text-amber-200">
        <span className="min-w-0 flex-1 truncate">📎 {attachment.name} ({attachmentKind(attachment)})</span>
        <button aria-label="Remove attachment" type="button" onClick={() => setAttachment(null)}><X className="h-4 w-4" /></button>
      </div>}
      {voiceInputNote && <p role="status" className="border-t border-amber-800 bg-black/90 px-3 py-2 text-xs text-amber-200">{voiceInputNote}</p>}
      <div className="flex min-w-0 items-end gap-1 border-t border-amber-800 bg-black/85 p-1">
        <input ref={fileRef} type="file" accept="image/*,video/*,.pdf,.doc,.docx,.txt,.md,.csv,.json,.html,.xml,.log,.rtf" className="hidden"
          aria-label="Choose a photo video or document" onChange={event => {
            const selected = event.target.files?.[0];
            if (selected) setAttachment(selected);
            event.target.value = "";
          }} />
        <Button variant="ghost" size="icon" className="h-9 w-8 shrink-0 text-amber-300" title="Attach photo, video or document"
          aria-label="Attach photo, video or document" onClick={() => fileRef.current?.click()}><Paperclip className="h-4 w-4" /></Button>
        {voiceMode
          ? <div className="flex min-h-[38px] min-w-0 flex-1 items-center px-2 text-sm text-amber-200" aria-live="polite">{listening ? "Listening… speak now" : streaming ? "Working… keep talking to interrupt" : "Voice chat on"}</div>
          : <Textarea ref={inputRef} value={input} onChange={e => setInput(e.target.value)} onFocus={() => setInputFocused(true)} onBlur={() => setInputFocused(false)} onKeyDown={handleKeyDown} enterKeyHint="send" placeholder="Talk to PriscillA…" rows={1} className="min-h-[38px] max-h-[80px] min-w-0 flex-1 resize-none border-amber-700 bg-black/75 px-2 text-sm" />}
        <Button variant="ghost" size="icon" className="h-9 w-8 shrink-0 text-amber-300" onClick={toggleVoiceMode} title={voiceMode ? "Switch to text chat" : "Start voice chat"} aria-label={voiceMode ? "Switch to text chat" : "Start voice chat"} aria-pressed={voiceMode}>{voiceMode ? <MessageSquare className="h-4 w-4" /> : <Mic className="h-4 w-4" />}</Button>
      </div>
    </div>
  );
}
