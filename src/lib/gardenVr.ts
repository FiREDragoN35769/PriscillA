/**
 * Shared VR helpers for the Garden stage.
 * Phone mode renders two eye pictures side by side (SBS) for a phone headset.
 * Phone head tracking uses the phone motion sensor to turn the view.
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

/** Phone motion sensor values from a deviceorientation event, in degrees. */
export interface PhoneTilt {
  alpha?: number | null;
  beta?: number | null;
  gamma?: number | null;
}

/** Head tracking calibration: the view at the start, and the phone pose at the start. */
export interface HeadLookState {
  base: SbsLook;
  device: SbsLook;
}

export const SBS_MAX_PITCH = 1.2;
export const SBS_INSTRUCTIONS = "Head tracking uses your phone motion sensor. Move your phone to look around. Drag the screen to look too. Use the six move buttons or W A S D Q E to move, arrow keys to turn, and the mouse wheel or Screen adjust to line up the pictures and zoom. Tap an object to interact. Press Talk to speak, then press Talk again to stop.";
export const XR_INSTRUCTIONS = "Point a controller at the companion to wave, at furniture to sit, at your body scan to greet it, or at the floor to walk there. Use the thumbstick to move and turn. Press A, X, B or Y on a controller to start or stop talking. A small ring in the center shows your cursor.";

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

type Quat = { x: number; y: number; z: number; w: number };

function quatMultiply(a: Quat, b: Quat): Quat {
  return {
    x: a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y,
    y: a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x,
    z: a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w,
    w: a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z,
  };
}

function quatAxis(axis: "x" | "y" | "z", angle: number): Quat {
  const half = angle / 2;
  const s = Math.sin(half);
  const c = Math.cos(half);
  if (axis === "x") return { x: s, y: 0, z: 0, w: c };
  if (axis === "y") return { x: 0, y: s, z: 0, w: c };
  return { x: 0, y: 0, z: s, w: c };
}

function clampPitch(pitch: number): number {
  if (!Number.isFinite(pitch)) return 0;
  return Math.max(-SBS_MAX_PITCH, Math.min(SBS_MAX_PITCH, pitch));
}

/** Keep a yaw angle in the range from minus Pi to Pi. */
export function wrapYaw(angle: number): number {
  if (!Number.isFinite(angle)) return 0;
  let value = angle;
  while (value > Math.PI) value -= Math.PI * 2;
  while (value < -Math.PI) value += Math.PI * 2;
  return value;
}

/**
 * Convert phone head pose to a look direction. The math matches the standard
 * device orientation camera: alpha, beta and gamma are in degrees, and screen
 * angle is the screen rotation in degrees. Returns null when the event has no
 * usable sensor data.
 */
export function phoneHeadLook(tilt: PhoneTilt, screenAngleDeg = 0): SbsLook | null {
  const { alpha, beta, gamma } = tilt;
  if (typeof alpha !== "number" || typeof beta !== "number" || typeof gamma !== "number") return null;
  if (!Number.isFinite(alpha) || !Number.isFinite(beta) || !Number.isFinite(gamma)) return null;
  const deg = Math.PI / 180;
  const a = alpha * deg;
  const b = beta * deg;
  const g = gamma * deg;
  const screen = (Number.isFinite(screenAngleDeg) ? screenAngleDeg : 0) * deg;
  // Euler order YXZ, then the -90 degree X correction that makes a phone held
  // upright look straight ahead, then the screen rotation.
  const euler = quatMultiply(quatMultiply(quatAxis("y", a), quatAxis("x", b)), quatAxis("z", -g));
  const correction: Quat = { x: -Math.SQRT1_2, y: 0, z: 0, w: Math.SQRT1_2 };
  const q = quatMultiply(quatMultiply(euler, correction), quatAxis("z", -screen));
  // Forward vector (0, 0, -1) rotated by q.
  const dx = -2 * (q.x * q.z + q.w * q.y);
  const dy = -2 * (q.y * q.z - q.w * q.x);
  const dz = 2 * (q.x * q.x + q.y * q.y) - 1;
  const yaw = Math.atan2(-dx, -dz);
  const pitch = clampPitch(Math.asin(Math.max(-1, Math.min(1, dy))));
  return { yaw, pitch };
}

/** Set the start view and the phone pose at that moment. */
export function startHeadLook(base: SbsLook, device: SbsLook): HeadLookState {
  return {
    base: { yaw: Number.isFinite(base.yaw) ? base.yaw : 0, pitch: clampPitch(base.pitch) },
    device: { yaw: Number.isFinite(device.yaw) ? device.yaw : 0, pitch: Number.isFinite(device.pitch) ? device.pitch : 0 },
  };
}

/** Add how far the phone turned since the start to the start view. */
export function applyHeadLook(state: HeadLookState, device: SbsLook): SbsLook {
  const dYaw = wrapYaw((Number.isFinite(device.yaw) ? device.yaw : state.device.yaw) - state.device.yaw);
  const dPitch = (Number.isFinite(device.pitch) ? device.pitch : state.device.pitch) - state.device.pitch;
  return {
    yaw: state.base.yaw + dYaw,
    pitch: clampPitch(state.base.pitch + dPitch),
  };
}

/** Drag the screen while head tracking is on: move the base view, keep the phone pose. */
export function shiftHeadLook(state: HeadLookState, dYaw: number, dPitch: number): HeadLookState {
  return {
    base: {
      yaw: wrapYaw(state.base.yaw + (Number.isFinite(dYaw) ? dYaw : 0)),
      pitch: clampPitch(state.base.pitch + (Number.isFinite(dPitch) ? dPitch : 0)),
    },
    device: { ...state.device },
  };
}

/** Turn what the pointer or gaze hit into an environment action. */
export function vrActionForHit(hit: VrHit): VrAction {
  if (hit.type === "companion") return { type: "wave" };
  if (hit.type === "scan") return { type: "greet-scan" };
  if (hit.type === "furniture") return { type: "sit", furniture: hit.furniture };
  return { type: "walk", x: hit.x, z: hit.z };
}

/** Phone SBS screen adjustment settings. */
export interface SbsSettings {
  /** Eye gap multiplier. 0.5 moves the eyes closer, 2 makes the gap wider. */
  eyeGap: number;
  /** Move the two pictures apart (positive) or together (negative), as a fraction of half the screen. */
  pictureShift: number;
  /** Zoom factor. 0.5 zooms out, 2 zooms in. */
  zoom: number;
}

export interface SbsMoveInput {
  forward: number;
  strafe: number;
  up: number;
}

export interface SbsPoint {
  x: number;
  y: number;
  z: number;
}

/** Full-body boundary circle on the floor around a body. */
export interface BodyBounds {
  x: number;
  z: number;
  radius: number;
}

export const SBS_SETTINGS_STORAGE_KEY = "garden-vr-sbs-settings-v1";
export const SBS_BASE_FOV = 72;
export const SBS_DEFAULT_SETTINGS: SbsSettings = { eyeGap: 1, pictureShift: 0, zoom: 1 };

/** Keep every SBS screen setting inside a safe range. Bad values fall back to the default. */
export function clampSbsSettings(input: Partial<SbsSettings> | null | undefined): SbsSettings {
  const value = input && typeof input === "object" ? input : {};
  const limit = (raw: unknown, min: number, max: number, fallback: number) => {
    const n = Number(raw);
    return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fallback;
  };
  return {
    eyeGap: limit(value.eyeGap, 0.5, 2, 1),
    pictureShift: limit(value.pictureShift, -0.25, 0.25, 0),
    zoom: limit(value.zoom, 0.5, 2, 1),
  };
}

export function loadSbsSettings(storage?: { getItem(key: string): string | null }): SbsSettings {
  try {
    const store = storage ?? (typeof localStorage !== "undefined" ? localStorage : null);
    if (!store) return { ...SBS_DEFAULT_SETTINGS };
    return clampSbsSettings(JSON.parse(store.getItem(SBS_SETTINGS_STORAGE_KEY) || "{}"));
  } catch { return { ...SBS_DEFAULT_SETTINGS }; }
}

export function saveSbsSettings(
  settings: Partial<SbsSettings>,
  storage?: { setItem(key: string, value: string): void },
): SbsSettings {
  const next = clampSbsSettings(settings);
  try {
    const store = storage ?? (typeof localStorage !== "undefined" ? localStorage : null);
    store?.setItem(SBS_SETTINGS_STORAGE_KEY, JSON.stringify(next));
  } catch { /* Keep the values for this session when storage is full. */ }
  return next;
}

/** Eye gap in stage units for the phone SBS cameras. */
export function sbsEyeSeparation(settings: Partial<SbsSettings> = {}, ipdMeters = 0.064): number {
  return stereoEyeSeparation(ipdMeters) * clampSbsSettings(settings).eyeGap;
}

/** Field of view for the phone SBS cameras. A larger zoom gives a narrower view. */
export function sbsCameraFov(settings: Partial<SbsSettings> = {}): number {
  const zoom = clampSbsSettings(settings).zoom;
  return Math.max(20, Math.min(120, SBS_BASE_FOV / zoom));
}

/** Horizontal shift of one eye picture as a fraction of the half screen width. */
export function sbsPictureShift(settings: Partial<SbsSettings> = {}): number {
  return clampSbsSettings(settings).pictureShift;
}

/**
 * One step of six-way movement in phone SBS: forward and back, left and right,
 * up and down. The forward direction follows the current view yaw.
 */
export function stepSbsView(
  position: SbsPoint,
  yaw: number,
  input: SbsMoveInput,
  dt: number,
  speed = 1.2,
): SbsPoint {
  const clamp = (value: number) => Math.max(-1, Math.min(1, Number.isFinite(value) ? value : 0));
  const f = clamp(input.forward);
  const s = clamp(input.strafe);
  const u = clamp(input.up);
  const seconds = Number.isFinite(dt) && dt > 0 ? Math.min(dt, 0.1) : 0;
  const rate = Number.isFinite(speed) ? Math.max(0, speed) : 1.2;
  const step = seconds * rate;
  const sin = Math.sin(Number.isFinite(yaw) ? yaw : 0);
  const cos = Math.cos(Number.isFinite(yaw) ? yaw : 0);
  return {
    x: position.x + (-sin * f + cos * s) * step,
    y: Math.max(0.1, Math.min(4, position.y + u * step)),
    z: position.z + (-cos * f - sin * s) * step,
  };
}

/** Full-body boundary circle from a box around the companion. */
export function bodyBoundsFromBox(
  box: { min: { x: number; y: number; z: number }; max: { x: number; y: number; z: number } },
  margin = 0.08,
): BodyBounds {
  const width = Math.max(0, box.max.x - box.min.x);
  const depth = Math.max(0, box.max.z - box.min.z);
  const safeMargin = Number.isFinite(margin) ? Math.max(0, margin) : 0.08;
  return {
    x: (box.min.x + box.max.x) / 2,
    z: (box.min.z + box.max.z) / 2,
    radius: Math.max(width, depth) / 2 + safeMargin,
  };
}

/** Push a viewer position out of the companion body, so the two bodies never merge. */
export function keepOutsideBody(
  position: { x: number; z: number },
  body: BodyBounds,
  minDistance = 0,
): { x: number; z: number } {
  const dx = position.x - body.x;
  const dz = position.z - body.z;
  const distance = Math.hypot(dx, dz);
  const limit = Math.max(0, body.radius + (Number.isFinite(minDistance) ? minDistance : 0));
  if (distance >= limit) return { x: position.x, z: position.z };
  if (distance < 0.0001) return { x: body.x, z: body.z + limit };
  return { x: body.x + (dx / distance) * limit, z: body.z + (dz / distance) * limit };
}

/** Keep a companion walk target a small gap away from the viewer. */
export function keepApartFromViewer(
  target: { x: number; z: number },
  viewer: { x: number; z: number },
  gap = 0.6,
): { x: number; z: number } {
  const distanceLimit = Number.isFinite(gap) ? Math.max(0, gap) : 0.6;
  const dx = target.x - viewer.x;
  const dz = target.z - viewer.z;
  const distance = Math.hypot(dx, dz);
  if (distance >= distanceLimit) return { x: target.x, z: target.z };
  if (distance < 0.0001) return { x: viewer.x, z: viewer.z - distanceLimit };
  return {
    x: viewer.x + (dx / distance) * distanceLimit,
    z: viewer.z + (dz / distance) * distanceLimit,
  };
}

/** Short honest status for the Meta Quest WebXR button. */
export function vrSupportMessage(hasXr: boolean, immersiveSupported: boolean): string {
  if (!hasXr) return "This browser has no WebXR. Phone SBS POV works here. Open the app in the Meta Quest browser on Quest 3 for headset VR.";
  if (!immersiveSupported) return "This browser cannot start headset VR here. Use Phone SBS POV, or open the app in the Meta Quest browser on Quest 3.";
  return "Meta Quest VR is ready. Put on the headset, then tap Enter Meta Quest VR.";
}
