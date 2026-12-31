/**
 * Shared VR helpers for the Garden stage.
 * Phone mode renders two eye pictures side by side (SBS) for a phone headset.
 * Meta Quest mode uses WebXR immersive-vr and is driven from the stage.
 * Pure functions only, so the rules can be tested without a device.
 */
export type GardenVrMode = "off" | "sbs" | "xr";

export type VrFurnitureKind = "bed" | "chair" | "couch" | "table" | "desk" | "nightstand";

export type VrHit =
  | { type: "companion" }
  | { type: "scan" }
  | { type: "furniture"; furniture: VrFurnitureKind }
  | { type: "floor"; x: number; z: number };

export type VrAction =
  | { type: "wave" }
  | { type: "greet-scan" }
  | { type: "sit"; furniture: VrFurnitureKind }
  | { type: "walk"; x: number; z: number };

export interface SbsViewport {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface SbsLook {
  yaw: number;
  pitch: number;
}

export const SBS_MAX_PITCH = 1.2;
export const SBS_INSTRUCTIONS = "Move your phone or drag the screen to look. Tap the companion to wave, tap furniture to sit, tap your scan to greet it, or tap the floor to walk there.";
export const XR_INSTRUCTIONS = "Point a controller at the companion to wave, at furniture to sit, at your body scan to greet it, or at the floor to walk there. Use the thumbstick to move and turn.";

/**
 * Eye distance in stage units. The stage normalizes a character to about 2
 * units for a 1.8 m person, so 1 unit is about 0.9 m. A 64 mm eye gap is about
 * 0.071 stage units. Keep a small safe limit for unusual scaled scenes.
 */
export function stereoEyeSeparation(ipdMeters = 0.064, metersPerUnit = 0.9, maxUnits = 0.12): number {
  const safeIpd = Number.isFinite(ipdMeters) && ipdMeters > 0 ? ipdMeters : 0.064;
  const safeScale = Number.isFinite(metersPerUnit) && metersPerUnit > 0 ? metersPerUnit : 0.9;
  const units = safeIpd / safeScale;
  return Math.min(Number.isFinite(maxUnits) && maxUnits > 0 ? maxUnits : 0.12, units);
}

/** Two equal half-screen viewports. An odd width leaves a 1 pixel center line. */
export function sbsViewports(width: number, height: number): { left: SbsViewport; right: SbsViewport } {
  const w = Math.max(2, Math.floor(Number.isFinite(width) ? width : 2));
  const h = Math.max(1, Math.floor(Number.isFinite(height) ? height : 1));
  const half = Math.floor(w / 2);
  return {
    left: { x: 0, y: 0, width: half, height: h },
    right: { x: w - half, y: 0, width: half, height: h },
  };
}

/** First-person look that points from the viewer position to a focus point. */
export function initialSbsLook(
  from: { x: number; y: number; z: number },
  to: { x: number; y: number; z: number },
): SbsLook {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const dz = to.z - from.z;
  const flat = Math.hypot(dx, dz);
  const yaw = flat > 0.0001 ? Math.atan2(-dx, -dz) : 0;
  const pitch = Math.max(-SBS_MAX_PITCH, Math.min(SBS_MAX_PITCH, flat > 0.0001 ? Math.atan2(dy, flat) : 0));
  return { yaw, pitch };
}

/** Drag on the screen to look around in phone SBS mode. */
export function dragSbsLook(look: SbsLook, dx: number, dy: number, sensitivity = 0.0045): SbsLook {
  const gain = Number.isFinite(sensitivity) ? Math.max(0.0005, Math.min(0.02, sensitivity)) : 0.0045;
  return {
    yaw: look.yaw + (Number.isFinite(dx) ? dx : 0) * gain,
    pitch: Math.max(-SBS_MAX_PITCH, Math.min(SBS_MAX_PITCH, look.pitch + (Number.isFinite(dy) ? dy : 0) * gain)),
  };
}

/** Turn what the pointer or gaze hit into an environment action. */
export function vrActionForHit(hit: VrHit): VrAction {
  if (hit.type === "companion") return { type: "wave" };
  if (hit.type === "scan") return { type: "greet-scan" };
  if (hit.type === "furniture") return { type: "sit", furniture: hit.furniture };
  return { type: "walk", x: hit.x, z: hit.z };
}

/** Short honest status for the Meta Quest WebXR button. */
export function vrSupportMessage(hasXr: boolean, immersiveSupported: boolean): string {
  if (!hasXr) return "This browser has no WebXR. Phone SBS POV works here. Open the app in the Meta Quest browser on Quest 3 for headset VR.";
  if (!immersiveSupported) return "This browser cannot start headset VR here. Use Phone SBS POV, or open the app in the Meta Quest browser on Quest 3.";
  return "Meta Quest VR is ready. Put on the headset, then tap Enter Meta Quest VR.";
}
