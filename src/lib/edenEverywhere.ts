import { Capacitor, registerPlugin } from "@capacitor/core";
export type BubbleStatus = { active: boolean; permission: boolean };
export type BubbleStart = { started: boolean; permissionRequired?: boolean; message?: string };
interface BubblePlugin {
  status(): Promise<BubbleStatus>;
  openOverlaySettings(): Promise<{ opened: boolean }>;
  show(): Promise<BubbleStart>;
  hide(): Promise<{ stopped: boolean }>;
  updateAvatar(options: { base64: string }): Promise<{ updated: boolean }>;
}
export const EdenEverywhere = registerPlugin<BubblePlugin>("EdenEverywhere");
export const canUseNativeBubble = () => Capacitor.getPlatform() === "android" && Capacitor.isPluginAvailable("EdenEverywhere");
