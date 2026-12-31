import { useEffect, useState, type ReactNode } from "react";
import { bubbleLifetimeMs, loadCompanionSettings } from "@/lib/companionSettings";

/** A chat bubble that fades out after a time that grows with the message length. */
export function FadingBubble({ text, className, children }: { text: string; className?: string; children?: ReactNode }) {
  const [phase, setPhase] = useState<"shown" | "fading" | "gone">("shown");
  useEffect(() => {
    const lifetime = bubbleLifetimeMs(text, loadCompanionSettings().bubbleSeconds);
    const fade = Math.min(1500, Math.max(400, Math.round(lifetime * 0.2)));
    setPhase("shown");
    const fadeTimer = window.setTimeout(() => setPhase("fading"), Math.max(0, lifetime - fade));
    const goneTimer = window.setTimeout(() => setPhase("gone"), lifetime);
    return () => { window.clearTimeout(fadeTimer); window.clearTimeout(goneTimer); };
  }, [text]);
  if (phase === "gone") return null;
  return (
    <div className={`${className || ""} transition-opacity ease-out ${phase === "fading" ? "opacity-0" : "opacity-100"}`}
      style={{ transitionDuration: "1200ms" }}>
      {children ?? <p className="whitespace-pre-wrap break-words">{text}</p>}
    </div>
  );
}
