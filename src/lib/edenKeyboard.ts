import { Capacitor, registerPlugin } from "@capacitor/core";

const EdenKeyboard = registerPlugin<{ hide: () => Promise<void> }>("EdenKeyboard");

/** Explicitly dismiss the Android IME; blurring a WebView textarea alone is unreliable. */
export function dismissEdenKeyboard(): void {
  if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  if (Capacitor.getPlatform() === "android" && Capacitor.isPluginAvailable("EdenKeyboard")) {
    void EdenKeyboard.hide().catch(() => undefined);
  }
}
