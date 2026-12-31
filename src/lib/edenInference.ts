import { Capacitor, registerPlugin } from "@capacitor/core";

const EdenInference = registerPlugin<{
  generateChat(options: { messages: string }): Promise<{ text: string }>
}>("EdenInference");

/** Android chat runs off the WebView's JavaScript thread. */
export async function generateEdenChat(messages: string, fallback: () => string): Promise<string> {
  if (Capacitor.getPlatform() === "android" && Capacitor.isPluginAvailable("EdenInference")) {
    return (await EdenInference.generateChat({ messages })).text;
  }
  return fallback();
}
