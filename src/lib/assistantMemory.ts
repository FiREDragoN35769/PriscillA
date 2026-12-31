import { Capacitor, registerPlugin } from "@capacitor/core";

const KEY = "eden-persistent-facts-v1";
const BASELINE = KEY + "-folder-baseline";
const native = registerPlugin<{
  readAssistantMemory(): Promise<{ text: string }>;
  writeAssistantMemory(options: { text: string; previous: string }): Promise<void>;
}>("EdenInference");
let pending = Promise.resolve();

export function connectAssistantMemory(): Promise<void> {
  const task = pending.then(async () => {
    const { text: previous } = await native.readAssistantMemory();
    const local = localStorage.getItem(KEY) ?? "[]";
    if (previous) {
      if (!Array.isArray(JSON.parse(previous))) throw new Error("Folder memory is not a JSON array.");
      if (local !== "[]" && local !== previous && localStorage.getItem(BASELINE) !== previous) {
        throw new Error("The local and folder copies differ. Both copies were preserved.");
      }
      if (local === "[]" && localStorage.getItem(BASELINE) === null) {
        localStorage.setItem(KEY, previous);
        window.dispatchEvent(new Event("eden:memory-changed"));
        localStorage.setItem(BASELINE, previous);
        return;
      }
    }
    await native.writeAssistantMemory({ text: local, previous });
    localStorage.setItem(BASELINE, local);
  });
  pending = task.catch(() => {});
  return task;
}

export function syncAssistantMemory(): void {
  if (Capacitor.getPlatform() !== "android" || localStorage.getItem(BASELINE) === null) return;
  pending = pending.then(async () => {
    const text = localStorage.getItem(KEY) ?? "[]";
    const previous = localStorage.getItem(BASELINE) ?? "";
    if (text === previous) return;
    await native.writeAssistantMemory({ text, previous });
    localStorage.setItem(BASELINE, text);
  }).catch(error => console.warn("Assistant folder sync:", error));
}

if (typeof window !== "undefined") window.addEventListener("eden:memory-changed", syncAssistantMemory);
