/**
 * Import and place the owner's body scan beside the companion.
 * A scan is a static 3D model (GLB or OBJ) exported from a phone scanning app.
 */
export interface BodyScanState {
  name: string;
  addedAt: number;
  /** Offset from the default scan slot on the stage floor: [x, z]. */
  offset: [number, number];
  yaw: number;
  visible: boolean;
}

export interface BodyScanStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export const BODY_SCAN_STORAGE_KEY = "garden-body-scan-v1";
/** Beside the companion, slightly toward the viewer. Stage units: companion is ~2 tall. */
export const BODY_SCAN_SLOT: readonly [number, number] = [1.05, 0.35];
export const BODY_SCAN_HEIGHT = 1.78;
export const BODY_SCAN_MAX_BYTES = 80 * 1024 * 1024;
export const SUPPORTED_SCAN_EXTENSIONS = [".glb", ".obj"] as const;

function resolveStorage(storage?: BodyScanStorage): BodyScanStorage | null {
  if (storage) return storage;
  try {
    return typeof localStorage !== "undefined" ? localStorage : null;
  } catch {
    return null;
  }
}

export function isSupportedScanFile(fileName: string): boolean {
  const lower = String(fileName || "").toLowerCase();
  return SUPPORTED_SCAN_EXTENSIONS.some(ext => lower.endsWith(ext));
}

export function scanFormat(fileName: string): "glb" | "obj" | null {
  const lower = String(fileName || "").toLowerCase();
  if (lower.endsWith(".glb")) return "glb";
  if (lower.endsWith(".obj")) return "obj";
  return null;
}

export interface ScanBounds {
  min: [number, number, number];
  max: [number, number, number];
}

/**
 * Scale a scanned model to a human height and put its feet on the stage floor
 * at the scan slot (plus the saved offset). Only uniform scale is used.
 */
export function fitScanToScene(
  bounds: ScanBounds,
  offset: readonly [number, number] = [0, 0],
  targetHeight = BODY_SCAN_HEIGHT,
  slot: readonly [number, number] = BODY_SCAN_SLOT,
): { scale: number; position: [number, number, number] } {
  const [minX, minY, minZ] = bounds.min;
  const [maxX, , maxZ] = bounds.max;
  const sizeY = Math.max(0, bounds.max[1] - minY);
  const scale = sizeY > 0.0001 && targetHeight > 0 ? targetHeight / sizeY : 1;
  const centerX = (minX + maxX) / 2;
  const centerZ = (minZ + maxZ) / 2;
  return {
    scale,
    position: [
      slot[0] + offset[0] - centerX * scale,
      -minY * scale,
      slot[1] + offset[1] - centerZ * scale,
    ],
  };
}

export function defaultBodyScanState(name: string, now = Date.now()): BodyScanState {
  return { name: String(name || "My body scan").slice(0, 120), addedAt: now, offset: [0, 0], yaw: 0, visible: true };
}

export function normalizeBodyScanState(raw: unknown): BodyScanState | null {
  if (!raw || typeof raw !== "object") return null;
  const value = raw as Record<string, unknown>;
  const name = String(value.name ?? "").trim().slice(0, 120);
  if (!name) return null;
  const offsetRaw = Array.isArray(value.offset) ? value.offset : [0, 0];
  const x = Number(offsetRaw[0]);
  const z = Number(offsetRaw[1]);
  const yaw = Number(value.yaw);
  return {
    name,
    addedAt: Number.isFinite(Number(value.addedAt)) ? Number(value.addedAt) : Date.now(),
    offset: [Number.isFinite(x) ? Math.max(-4, Math.min(4, x)) : 0, Number.isFinite(z) ? Math.max(-4, Math.min(4, z)) : 0],
    yaw: Number.isFinite(yaw) ? Math.atan2(Math.sin(yaw), Math.cos(yaw)) : 0,
    visible: value.visible !== false,
  };
}

export function loadBodyScanState(storage?: BodyScanStorage): BodyScanState | null {
  const store = resolveStorage(storage);
  if (!store) return null;
  try { return normalizeBodyScanState(JSON.parse(store.getItem(BODY_SCAN_STORAGE_KEY) || "null")); }
  catch { return null; }
}

export function saveBodyScanState(state: BodyScanState, storage?: BodyScanStorage): boolean {
  const store = resolveStorage(storage);
  if (!store) return false;
  try { store.setItem(BODY_SCAN_STORAGE_KEY, JSON.stringify(state)); return true; }
  catch { return false; }
}

export function clearBodyScanState(storage?: BodyScanStorage): void {
  const store = resolveStorage(storage);
  if (!store) return;
  try { store.removeItem(BODY_SCAN_STORAGE_KEY); } catch { /* Storage unavailable. */ }
}

export function moveBodyScanState(state: BodyScanState, dx: number, dz: number): BodyScanState {
  const nx = Math.max(-4, Math.min(4, state.offset[0] + (Number.isFinite(dx) ? dx : 0)));
  const nz = Math.max(-4, Math.min(4, state.offset[1] + (Number.isFinite(dz) ? dz : 0)));
  return { ...state, offset: [nx, nz] };
}

export function rotateBodyScanState(state: BodyScanState, deltaYaw: number): BodyScanState {
  const yaw = state.yaw + (Number.isFinite(deltaYaw) ? deltaYaw : 0);
  return { ...state, yaw: Math.atan2(Math.sin(yaw), Math.cos(yaw)) };
}

export function scanGreetingMessage(): string {
  return "I turned to your body scan and waved hello.";
}

export function scanContextPrompt(): string {
  return "The owner's body scan can stand beside you in the 3D scene as a static model. It is not a live skeleton. You can greet it and stand near it.";
}
