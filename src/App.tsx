import { DomainPanel } from "@/components/eden/DomainPanel";
import { useEffect, useState } from "react";
import { ChatPanel } from "@/components/eden/ChatPanel";
import { EdenStage, type EdeNMode } from "@/components/eden/EdenStage";
import { EdenVideoCall } from "@/components/eden/EdenVideoCall";
import { EdenEverywherePanel } from "@/components/eden/EdenEverywherePanel";
import { EdenEverywhere, canUseNativeBubble } from "@/lib/edenEverywhere";
import { EdenFlybyAssessment } from "@/components/eden/EdenFlybyAssessment";
import { AppSettingsWindow, type SettingsWindowName } from "@/components/eden/AppSettingsWindows";
import { applyVoiceChoice } from "@/lib/edenVoice";
import { applyCompanionSettings } from "@/lib/companionSettings";
import type { AssetKind } from "@/lib/assetFolders";

type EdeNTab = "chat" | AssetKind;

export const APP_NAME = "PriscillA";

// Only the skill prompts and the 3D assets differ between the four companion apps.
const skills: Record<string, string> = {
  "Find bargains": "Find the best real bargains. Compare the total delivered cost, quality, seller trust and return policy for: ",
  "Search for something I need": "Help me search for exactly what I need and compare the best options, checking compatibility and total cost for: ",
  "Money-making ideas": "List realistic money-making ideas that fit my time, skills and budget. Include cost, effort and risk for: ",
  "Turn $1 into $100 (realistic plan)": "Build a realistic step-by-step plan to grow $1 into $100. Show the math, cost, effort and risk, and never promise a result: ",
  "Investing research": "Explain this investment question with risks, fees and official sources. Never promise returns: ",
  "Manage bank cards (with my approval)": "Prepare a card action proposal for my explicit approval. Never move money or use a card without my approval: ",
  "Price my app or game": "Help me choose a fair price and monetization model for my app or game: ",
  "Publish on Google Play": "Walk me through the current Google Play Console steps, requirements and costs to publish: ",
  "Website, app or game sales": "Plan how to sell, market and support my website, app or game: ",
  "Bargain & shopping references": "bargains",
  "Income references": "income",
  "Investing references": "investing",
  "Banking & card references": "banking",
  "Publishing references": "publishing"
};

// Same top menu in PriscillA, LydiA, EdeN and EvE. Every Settings item opens its own window.
const commonMenus: Record<string, Record<string, string>> = {
  "File": {
    "Attach photo, video or document": "attach",
    "Choose character": "body",
    "Choose background": "background",
    "Clear backgrounds…": "clear",
    "New Chat": "new-chat",
    "Export Chat": "export-chat"
  },
  "Navigate": {
    "Conversation history": "history",
    "Operating modes": "modes",
    "Video call": "video",
    "Flyby": "flyby",
    "Floating bubble": "everywhere"
  },
  "Character": {
    "Choose character": "body",
    "Movement radius": "settings:radius",
    "Character brightness": "settings:brightness"
  },
  "Environment": {
    "Choose background": "background",
    "Clear backgrounds…": "clear"
  },
  "Skills": skills,
  "Tools": {
    "Voice picker": "settings:voice",
    "Voice input (Wispr Flow)": "settings:voiceinput",
    "Offline readiness": "settings:ai",
    "Memory": "settings:memory",
    "Toggle Fullscreen": "fullscreen"
  },
  "Settings": {
    "AI, camera & permissions": "settings:ai",
    "Voice settings": "settings:voice",
    "Voice input (Wispr Flow)": "settings:voiceinput",
    "Movement radius": "settings:radius",
    "Character brightness": "settings:brightness",
    "Chat settings": "settings:chat",
    "Color options": "settings:colors",
    "Memory & storage": "settings:memory",
    "About": "settings:about"
  }
};

const MENU_ORDER = ["File", "Chat", "Navigate", "Character", "Environment", "Skills", "Tools", "Settings"];

export default function App() {
  const [menu, setMenu] = useState("");
  const [menuOpen, setMenuOpen] = useState(false);
  const [section, setSection] = useState("all");
  const [activeTab, setActiveTab] = useState<EdeNTab>("chat");
  const [activeMode, setActiveMode] = useState<EdeNMode>("radius");
  const [modeMenuOpen, setModeMenuOpen] = useState(false);
  const [settingsWindow, setSettingsWindow] = useState<SettingsWindowName | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const [specialistOpen, setSpecialistOpen] = useState(false);
  const [radiusFeet, setRadiusFeet] = useState(() => {
    const saved = Number(localStorage.getItem("eden-radius-feet"));
    return Number.isFinite(saved) && saved >= 3 && saved <= 100 ? saved : 12;
  });
  const [downloadProgress, setDownloadProgress] = useState<number | null>(null);
  const [transferActive, setTransferActive] = useState(false);
  const [modelLoad, setModelLoad] = useState<{ percent: number | null; text: string } | null>(null);
  const videoActive = activeMode === "video";
  useEffect(() => { localStorage.setItem("eden-radius-feet", String(radiusFeet)); }, [radiusFeet]);
  useEffect(() => { applyCompanionSettings(); void applyVoiceChoice().catch(() => {}); }, []);
  // Avatar uploads must continue to work after PriscillA's mode menu is closed.
  useEffect(() => {
    const avatarReady = (event: Event) => {
      const base64 = (event as CustomEvent<{ base64?: string }>).detail?.base64;
      if (base64 && canUseNativeBubble()) void EdenEverywhere.updateAvatar({ base64 }).catch(() => {});
    };
    window.addEventListener("eden:avatar-ready", avatarReady);
    return () => window.removeEventListener("eden:avatar-ready", avatarReady);
  }, []);
  useEffect(() => {
    const requestClear = () => setConfirmClear(true);
    window.addEventListener("eden:request-clear-backgrounds", requestClear);
    return () => window.removeEventListener("eden:request-clear-backgrounds", requestClear);
  }, []);
  const closePanels = () => {
    setMenu("");
    setModeMenuOpen(false);
    setSpecialistOpen(false);
    setSettingsWindow(null);
  };
  const chooseMode = (mode: EdeNMode) => {
    setActiveTab("chat");
    setActiveMode(mode);
    closePanels();
  };
  useEffect(() => {
    if (!menu) return;
    const close = (event: PointerEvent) => {
      if (!(event.target as Element).closest(".lydia-bar")) setMenu("");
    };
    const escape = (event: KeyboardEvent) => { if (event.key === "Escape") setMenu(""); };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", escape);
    };
  }, [menu]);

  function openSettings(name: SettingsWindowName) {
    closePanels();
    setActiveTab("chat");
    if (activeMode === "everywhere") setActiveMode("radius");
    setSettingsWindow(name);
  }

  function runTool(action: string) {
    closePanels();
    setMenuOpen(false);
    if (action.startsWith("settings:")) {
      openSettings(action.slice("settings:".length) as SettingsWindowName);
      return;
    }
    if (activeMode === "everywhere") setActiveMode("radius");
    if (action === "chat") {
      setActiveTab("chat");
      window.dispatchEvent(new CustomEvent("companion:compose", { detail: "chat" }));
    } else if (action === "body" || action === "background") setActiveTab(action);
    else if (action === "clear") setConfirmClear(true);
    else if (action === "modes") setModeMenuOpen(true);
    else if (action === "everywhere" || action === "video" || action === "flyby") chooseMode(action);
    else if (action === "history") { setActiveTab("chat"); window.dispatchEvent(new Event("eden:toggle-chat-options")); }
    else if (action === "new-chat") { setActiveTab("chat"); window.dispatchEvent(new Event("eden:new-chat")); }
    else if (action === "export-chat") window.dispatchEvent(new Event("eden:export-chat"));
    else if (action === "fullscreen") {
      if (document.fullscreenElement) void document.exitFullscreen();
      else void document.documentElement.requestFullscreen?.();
    } else if (action === "attach" || action.includes(" ")) {
      setActiveTab("chat");
      window.dispatchEvent(new CustomEvent("companion:compose", { detail: action }));
    } else {
      setSection(action);
      setSpecialistOpen(true);
    }
  }

  // Android WebView's 100dvh can lag behind keyboard open/close events.
  // Use the actual visible viewport so the chat input follows the keyboard.
  useEffect(() => {
    const viewport = window.visualViewport;
    const update = () => {
      const height = viewport?.height ?? window.innerHeight;
      document.documentElement.style.setProperty("--eden-visible-height", Math.round(height) + "px");
      document.documentElement.style.setProperty("--eden-visible-top", Math.round(viewport?.offsetTop ?? 0) + "px");
    };
    update();
    viewport?.addEventListener("resize", update);
    viewport?.addEventListener("scroll", update);
    window.addEventListener("resize", update);
    window.addEventListener("orientationchange", update);
    return () => {
      viewport?.removeEventListener("resize", update);
      viewport?.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
      window.removeEventListener("orientationchange", update);
      document.documentElement.style.removeProperty("--eden-visible-height");
      document.documentElement.style.removeProperty("--eden-visible-top");
    };
  }, []);
  useEffect(() => {
    const onProgress = (event: Event) => {
      const detail = (event as CustomEvent<{ percent?: number; active?: boolean }>).detail;
      if (!detail || detail.active === false) {
        setDownloadProgress(null);
        setTransferActive(false);
        return;
      }
      setTransferActive(true);
      const percent = detail.percent === undefined ? NaN : Number(detail.percent);
      setDownloadProgress(Number.isFinite(percent) ? Math.min(100, Math.max(0, percent)) : null);
    };
    window.addEventListener("eden:transfer-progress", onProgress);
    return () => window.removeEventListener("eden:transfer-progress", onProgress);
  }, []);
  useEffect(() => {
    const onModelLoad = (event: Event) => {
      const detail = (event as CustomEvent<{ active?: boolean; percent?: number | null; text?: string }>).detail;
      if (!detail || detail.active === false) {
        setModelLoad(null);
        return;
      }
      const raw = detail.percent === undefined || detail.percent === null ? NaN : Number(detail.percent);
      setModelLoad({
        percent: Number.isFinite(raw) ? Math.min(100, Math.max(0, raw)) : null,
        text: String(detail.text || ""),
      });
    };
    window.addEventListener("eden:model-load", onModelLoad);
    return () => window.removeEventListener("eden:model-load", onModelLoad);
  }, []);
  return (
    <div className="eden-shell fixed left-0 right-0 flex flex-col overflow-hidden bg-background p-1 text-foreground" style={{ top: "var(--eden-visible-top, 0px)", height: "var(--eden-visible-height, 100dvh)" }}>
      {!videoActive && <>
        <button type="button" className="eden-garden-header block w-full flex-shrink-0 px-3 py-5 text-center" aria-label="Show or hide the PriscillA menu" aria-expanded={menuOpen} onClick={() => setMenuOpen(open => !open)}>
          <h1 className="sr-only">PriscillA</h1>
        </button>
        <div className="h-1.5 flex-shrink-0 overflow-hidden border-b border-amber-800 bg-[#211806]" role={transferActive ? "progressbar" : undefined} aria-label={transferActive ? "Import or save in progress" : undefined}
          aria-valuemin={transferActive && downloadProgress !== null ? 0 : undefined} aria-valuemax={transferActive && downloadProgress !== null ? 100 : undefined} aria-valuenow={transferActive && downloadProgress !== null ? downloadProgress : undefined}>
          {transferActive && <div className={`h-full bg-gradient-to-r from-amber-700 via-yellow-400 to-amber-500 ${downloadProgress === null ? "w-full animate-pulse" : "transition-all"}`} style={downloadProgress === null ? undefined : { width: `${downloadProgress}%` }} />}
        </div>
        {modelLoad && <div className="flex-shrink-0 border-b border-zinc-600 bg-black/90 px-3 py-2 text-xs text-white" role="status">
          <p>{`Loading ${APP_NAME} local AI...`}{modelLoad.percent !== null ? ` ${Math.round(modelLoad.percent)}%` : ""}</p>
          <progress className="model-load-bar mt-1" max={100} value={modelLoad.percent ?? undefined} aria-label={`Loading ${APP_NAME} local AI`} />
        </div>}
        {menuOpen && <nav className="lydia-bar" aria-label="Assistant tools">
          {MENU_ORDER.map(label => label === "Chat"
            ? <button key="Chat" type="button" onClick={() => runTool("chat")}>Chat</button>
            : <div key={label}>
                <button type="button" aria-haspopup="menu" aria-expanded={menu === label}
                  onClick={() => setMenu(menu === label ? "" : label)}>{label}</button>
                {menu === label && <div role="menu" aria-label={label}>
                  {Object.entries(commonMenus[label]).map(([title, action]) =>
                    <button key={title} type="button" role="menuitem" onClick={() => runTool(action)}>{title}</button>)}
                </div>}
              </div>)}
        </nav>}
      </>}
      <main className="relative min-h-0 flex-1 overflow-hidden">
        {modeMenuOpen && !videoActive && <div role="group" aria-label="PriscillA operating modes" className="absolute left-2 right-2 top-2 z-40 max-h-[95%] overflow-y-auto rounded border border-amber-600 bg-black/95 p-3 text-amber-100 shadow-xl">
          <p className="mb-2 text-xs font-semibold text-[#cce8ba]">Chat options and operating modes</p>
          <button type="button" onClick={() => { closePanels(); window.dispatchEvent(new Event("eden:toggle-chat-options")); }}
            className="mb-2 w-full rounded border border-amber-600 px-3 py-2 text-left text-xs text-amber-100">Conversation &amp; chat history</button>
          {([
            { id: "flyby", label: "Flyby", description: "PriscillA scouts the loaded 3D environment herself" },
            { id: "video", label: "Video Chat", description: "Talk face to face through your phone camera" },
            { id: "radius", label: "Radius", description: "Keep PriscillA within your chosen 3D distance" },
            { id: "everywhere", label: "PriscillA Everywhere", description: "Draggable PriscillA bubble above other Android apps" },
          ] as { id: EdeNMode; label: string; description: string }[]).map(option => (
            <button key={option.id} type="button" aria-pressed={activeMode === option.id}
              className={`mb-1 block w-full rounded border px-3 py-2 text-left text-xs ${activeMode === option.id ? "border-amber-300 bg-amber-900/50" : "border-amber-900"}`}
              onClick={() => chooseMode(option.id)}><strong>{option.label}</strong><span className="ml-2 text-amber-300">{option.description}</span></button>
          ))}
          <label className="mt-2 flex items-center gap-2 text-xs text-amber-200">
            Radius limit <input type="range" min="3" max="100" step="1" className="min-w-0 flex-1 accent-amber-500"
              value={radiusFeet} onChange={event => setRadiusFeet(Number(event.target.value))} />
            <span className="w-12 text-right">{radiusFeet} ft</span>
          </label>
          <p className="mt-1 text-[10px] text-amber-400">Approximate 3D-world distance only, not real-world GPS tracking.</p>
          <button type="button" onClick={() => openSettings("voice")}
            className="mt-2 w-full rounded border border-amber-600 px-3 py-2 text-xs text-amber-200">Female voice options</button>
          <button type="button" onClick={() => openSettings("ai")}
            className="mt-2 w-full rounded border border-amber-600 px-3 py-2 text-xs text-amber-200">Offline AI, voice &amp; camera status</button>
          <button type="button" onClick={() => setModeMenuOpen(false)}
            className="mt-2 w-full rounded border border-amber-700 px-2 py-1 text-xs text-amber-200">× Close</button>
        </div>}
        {specialistOpen && !videoActive && <div role="dialog" aria-label="PriscillA specialist modules"
          className="absolute inset-0 z-50 overflow-y-auto bg-black/95 text-amber-100">
          <button type="button" className="sticky top-0 z-10 w-full border-b border-amber-700 bg-black p-3 text-right text-sm text-amber-200"
            onClick={() => setSpecialistOpen(false)}>× Close PriscillA tools</button>
          <DomainPanel section={section} key={section}/>
        </div>}
        {settingsWindow && !videoActive && <AppSettingsWindow name={settingsWindow} appName={APP_NAME}
          onClose={() => setSettingsWindow(null)} radiusFeet={radiusFeet} onRadiusChange={setRadiusFeet}
          activeMode={activeMode} onChooseMode={chooseMode} />}
        {confirmClear && !videoActive && <div role="dialog" aria-modal="true" aria-label="Confirm background clear"
          className="absolute inset-0 z-50 flex items-center justify-center bg-black/75 p-5">
          <div className="w-full max-w-sm rounded border border-amber-600 bg-zinc-950 p-4 text-sm text-amber-100 shadow-xl">
            <p className="font-semibold">Clear all PriscillA backgrounds?</p>
            <p className="mt-2 text-xs text-amber-200">Remove the active environment and PriscillA's saved background copy. Original GLB files, PriscillA's body and title artwork stay safe.</p>
            <div className="mt-4 flex justify-end gap-2">
              <button type="button" className="rounded border border-amber-700 px-3 py-2" onClick={() => setConfirmClear(false)}>Cancel</button>
              <button type="button" className="rounded border border-amber-400 bg-amber-900 px-3 py-2" onClick={() => {
                window.dispatchEvent(new Event("eden:clear-backgrounds"));
                setConfirmClear(false);
                setModeMenuOpen(false);
                setActiveTab("chat");
              }}>Clear backgrounds</button>
            </div>
          </div>
        </div>}
        {activeMode === "everywhere" && <EdenEverywherePanel onClose={() => setActiveMode("radius")} />}
        {activeMode === "flyby" && !videoActive && <EdenFlybyAssessment />}
        <EdenStage assetPanel={activeTab === "body" || activeTab === "background" ? activeTab : null}
          mode={activeMode} radiusFeet={radiusFeet}
          videoMode={videoActive} onCloseAssetPanel={() => setActiveTab("chat")} />
        {!videoActive && <div className="absolute bottom-0 left-0 right-0 z-10 min-w-0"><ChatPanel /></div>}
        {videoActive && <EdenVideoCall onClose={() => chooseMode("radius")} />}
      </main>
    </div>
  );
}
