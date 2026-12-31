import { useEffect, useState } from "react";
import { EdenEverywhere, canUseNativeBubble } from "@/lib/edenEverywhere";
import { MessageCircle } from "lucide-react";

export function EdenEverywherePanel({ onClose }: { onClose: () => void }) {
  const [active, setActive] = useState(false);
  const [permission, setPermission] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  useEffect(() => {
    if (!canUseNativeBubble()) { setMessage("Cross-app bubbles require PriscillA's Android APK."); return; }
    void EdenEverywhere.status().then(info => {
      setActive(info.active);
      setPermission(info.permission);
    }).catch(error => setMessage(String(error)));
  }, []);
  async function showBubble() {
    setBusy(true);
    try {
      if (!canUseNativeBubble()) throw new Error("The native bubble is not installed in this version.");
      const result = await EdenEverywhere.show();
      if (result.permissionRequired) {
        setMessage("Grant PriscillA permission to appear over other apps, return here, and tap Start again.");
        await EdenEverywhere.openOverlaySettings();
      } else if (result.started) {
        setActive(true);
        setPermission(true);
        setMessage("Bubble on: drag PriscillA over other apps; tap her for text and voice chat.");
        window.dispatchEvent(new Event("eden:request-avatar"));
      } else setMessage(result.message || "Couldn't start PriscillA's bubble.");
    } catch(error) { setMessage(String(error)); }
    finally { setBusy(false); }
  }
  async function hideBubble() {
    setBusy(true);
    try { await EdenEverywhere.hide(); setActive(false); setMessage("Bubble turned off."); }
    catch(error) { setMessage(String(error)); }
    finally { setBusy(false); }
  }
  useEffect(() => {
    const onReady = (event: Event) => {
      const base64 = (event as CustomEvent<{ base64?: string }>).detail?.base64;
      if (base64 && canUseNativeBubble()) void EdenEverywhere.updateAvatar({base64}).catch(() => {});
    };
    window.addEventListener("eden:avatar-ready", onReady);
    return () => window.removeEventListener("eden:avatar-ready", onReady);
  }, []);
  return <div role="group" aria-label="PriscillA Everywhere" className="absolute left-2 right-2 top-2 z-30 max-h-[75%] overflow-y-auto rounded border border-amber-600 bg-black/95 p-3 text-amber-100 shadow-xl">
    <div className="mb-2 flex items-center justify-between gap-2">
      <h2 className="flex items-center gap-2 text-sm font-semibold text-amber-300"><MessageCircle size={16} /> PriscillA Everywhere</h2>
      <button type="button" aria-label="Close bubble settings" onClick={onClose} className="rounded border border-amber-600 px-3 py-2 text-xs">× Close</button>
    </div>
    <p className="mb-2 text-xs">Tap PriscillA's bubble to type or speak to her without leaving your current app; close the chat to return to her bubble.</p>
    <div className="flex flex-wrap items-center gap-2">
      <button type="button" disabled={busy || active} onClick={() => void showBubble()} className="rounded border border-amber-500 px-3 py-2 text-xs disabled:opacity-50">Start bubble</button>
      <button type="button" disabled={busy || !active} onClick={() => void hideBubble()} className="rounded border border-amber-700 px-3 py-2 text-xs disabled:opacity-50">Stop bubble</button>
      {!permission && <span className="text-[10px] text-amber-400">Overlay permission needed</span>}
    </div>
    {message && <p role="status" className="mt-2 text-xs text-amber-300">{message}</p>}
    <p className="mt-2 text-[10px] text-amber-500">Screen viewing and background voice need separate user-approved Android services; this mode does not enable them yet.</p>
  </div>;
}
