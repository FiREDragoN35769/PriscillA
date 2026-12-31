/**
 * Shared GardeN pose library. Pure data + storage helpers.
 * EdeN, EvE, AbigaiL, SeraphinA and PriscillA all use this same file.
 * A saved pose only rotates joints around their rest position. It never
 * scales or moves mesh vertices, so the body mesh cannot deform.
 */
export type GardenFurnitureKind = "bed" | "chair" | "couch" | "table" | "desk";

export type GardenJointTuple = [number, number, number];
export type GardenJointOffsets = Record<string, GardenJointTuple>;

export interface GardenPose {
  id: string;
  name: string;
  description: string;
  builtIn?: boolean;
  furniture?: GardenFurnitureKind;
  lower: number;
  joints: GardenJointOffsets;
}

export interface GardenStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface GardenPoseRequest {
  kind: "pose" | "sit";
  poseId?: string;
  poseName?: string;
  furniture?: GardenFurnitureKind;
}

export const POSE_LIBRARY_STORAGE_KEY = "garden-pose-library-v1";
export const GARDEN_JOINT_ROLES = [
  "hips", "spine", "head", "neck",
  "leftArm", "rightArm", "leftForeArm", "rightForeArm", "leftHand", "rightHand",
  "leftLeg", "rightLeg", "leftKnee", "rightKnee", "leftFoot", "rightFoot",
] as const;
const ROLE_SET = new Set<string>(GARDEN_JOINT_ROLES);
const FURNITURE_KINDS: readonly GardenFurnitureKind[] = ["bed", "chair", "couch", "table", "desk"];
const MAX_ANGLE = 3.2;
const MAX_POSE_NAME = 80;

function resolveStorage(storage?: GardenStorage): GardenStorage | null {
  if (storage) return storage;
  try {
    return typeof localStorage !== "undefined" ? localStorage : null;
  } catch {
    return null;
  }
}

export function normalizePoseName(name: string): string {
  return String(name || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

export function cloneJoints(joints: GardenJointOffsets): GardenJointOffsets {
  const copy: GardenJointOffsets = {};
  for (const role of Object.keys(joints)) {
    const [x, y, z] = joints[role];
    copy[role] = [x, y, z];
  }
  return copy;
}

function clampAngle(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(-MAX_ANGLE, Math.min(MAX_ANGLE, value));
}

/** Validate and clamp joint offsets. Unknown roles and bad numbers are dropped. */
export function normalizeJointOffsets(input: unknown): GardenJointOffsets {
  const out: GardenJointOffsets = {};
  if (!input || typeof input !== "object" || Array.isArray(input)) return out;
  for (const [role, value] of Object.entries(input as Record<string, unknown>)) {
    if (!ROLE_SET.has(role) || !Array.isArray(value) || value.length < 3) continue;
    const x = clampAngle(Number(value[0]));
    const y = clampAngle(Number(value[1]));
    const z = clampAngle(Number(value[2]));
    if (Math.abs(x) < 0.0001 && Math.abs(y) < 0.0001 && Math.abs(z) < 0.0001) continue;
    out[role] = [x, y, z];
  }
  return out;
}

/** Arms-down neutral stand. This removes the T-pose and A-pose from imported GLBs. */
export function relaxedStandJoints(): GardenJointOffsets {
  return {
    leftArm: [0, 0, -1.05],
    rightArm: [0, 0, 1.05],
    leftForeArm: [-0.14, 0, 0],
    rightForeArm: [-0.14, 0, 0],
  };
}

function pose(
  id: string, name: string, description: string, lower: number,
  joints: GardenJointOffsets, furniture?: GardenFurnitureKind,
): GardenPose {
  return { id, name, description, builtIn: true, lower, joints, ...(furniture ? { furniture } : {}) };
}

const BUILT_IN_POSES: readonly GardenPose[] = [
  pose("relaxed-stand", "Relaxed stand",
    "Neutral stand with arms down. Removes T-pose and A-pose.", 0, relaxedStandJoints()),
  pose("sit-down", "Sit down (chair)",
    "Sit upright on a chair with hands near the lap.", 0.5, {
      hips: [-0.05, 0, 0], spine: [0.08, 0, 0],
      leftLeg: [-1.25, 0, 0], rightLeg: [-1.25, 0, 0],
      leftKnee: [1.5, 0, 0], rightKnee: [1.5, 0, 0],
      leftFoot: [-0.15, 0, 0], rightFoot: [-0.15, 0, 0],
      leftArm: [-0.3, 0, -0.95], rightArm: [-0.3, 0, 0.95],
      leftForeArm: [-0.75, 0, 0], rightForeArm: [-0.75, 0, 0],
    }, "chair"),
  pose("sit-couch", "Sit on the couch",
    "Sit with a relaxed lean on a couch.", 0.46, {
      hips: [-0.12, 0, 0], spine: [-0.05, 0, 0],
      leftLeg: [-1.15, 0, 0], rightLeg: [-1.15, 0, 0],
      leftKnee: [1.35, 0, 0], rightKnee: [1.35, 0, 0],
      leftFoot: [-0.1, 0, 0], rightFoot: [-0.1, 0, 0],
      leftArm: [-0.35, 0, -0.9], rightArm: [-0.35, 0, 0.9],
      leftForeArm: [-0.6, 0, 0], rightForeArm: [-0.6, 0, 0],
    }, "couch"),
  pose("sit-bed", "Sit on the bed",
    "Sit on the edge of a bed.", 0.44, {
      hips: [-0.1, 0, 0], spine: [0.04, 0, 0],
      leftLeg: [-1.0, 0, 0], rightLeg: [-1.0, 0, 0],
      leftKnee: [1.25, 0, 0], rightKnee: [1.25, 0, 0],
      leftFoot: [-0.1, 0, 0], rightFoot: [-0.1, 0, 0],
      leftArm: [-0.3, 0, -0.92], rightArm: [-0.3, 0, 0.92],
      leftForeArm: [-0.55, 0, 0], rightForeArm: [-0.55, 0, 0],
    }, "bed"),
  pose("kneel", "Kneel",
    "Kneel on both knees with arms relaxed.", 0.64, {
      hips: [-0.04, 0, 0], spine: [0.1, 0, 0],
      leftLeg: [-0.48, 0, 0], rightLeg: [-0.48, 0, 0],
      leftKnee: [1.65, 0, 0], rightKnee: [1.65, 0, 0],
      leftFoot: [-0.55, 0, 0], rightFoot: [-0.55, 0, 0],
      leftArm: [-0.12, 0, -1.0], rightArm: [-0.12, 0, 1.0],
      leftForeArm: [-0.2, 0, 0], rightForeArm: [-0.2, 0, 0],
    }),
  pose("crouch", "Crouch",
    "Crouch low with arms relaxed.", 0.48, {
      hips: [-0.12, 0, 0], spine: [0.16, 0, 0],
      leftLeg: [-0.8, 0, 0], rightLeg: [-0.8, 0, 0],
      leftKnee: [1.3, 0, 0], rightKnee: [1.3, 0, 0],
      leftFoot: [-0.45, 0, 0], rightFoot: [-0.45, 0, 0],
      leftArm: [-0.18, 0, -1.0], rightArm: [-0.18, 0, 1.0],
      leftForeArm: [-0.25, 0, 0], rightForeArm: [-0.25, 0, 0],
    }),
  pose("wave", "Wave hello",
    "Raise the right arm and wave hello.", 0, {
      rightArm: [0, 0, -1.3], rightForeArm: [-0.4, 0, 0],
      leftArm: [0, 0, -1.05], leftForeArm: [-0.14, 0, 0],
      head: [0, 0.12, 0],
    }),
  pose("hug", "Hug",
    "Open both arms forward for a hug.", 0, {
      leftArm: [-1.1, 0, -0.25], rightArm: [-1.1, 0, 0.25],
      leftForeArm: [-0.6, 0, -0.35], rightForeArm: [-0.6, 0, 0.35],
      spine: [0.06, 0, 0], head: [0.05, 0, 0],
    }),
];

export function builtInPoses(): GardenPose[] {
  return BUILT_IN_POSES.map(item => ({ ...item, joints: cloneJoints(item.joints), builtIn: true }));
}

/** Validate one stored pose. Returns null if the pose is not usable. */
export function normalizePose(raw: unknown, builtIn = false): GardenPose | null {
  if (!raw || typeof raw !== "object") return null;
  const value = raw as Record<string, unknown>;
  const name = String(value.name ?? "").trim().slice(0, MAX_POSE_NAME);
  if (!name) return null;
  const id = String(value.id ?? "").trim() || `pose-${normalizePoseName(name).replace(/ /g, "-")}`;
  const furniture = FURNITURE_KINDS.includes(value.furniture as GardenFurnitureKind)
    ? value.furniture as GardenFurnitureKind : undefined;
  const lowerRaw = Number(value.lower);
  const lower = Number.isFinite(lowerRaw) ? Math.max(0, Math.min(0.9, lowerRaw)) : 0;
  const joints = normalizeJointOffsets(value.joints);
  return {
    id, name,
    description: String(value.description ?? "").trim().slice(0, 240),
    ...(builtIn || value.builtIn ? { builtIn: Boolean(builtIn || value.builtIn) } : {}),
    ...(furniture ? { furniture } : {}),
    lower, joints,
  };
}

function readCustomPoses(storage?: GardenStorage): GardenPose[] {
  const store = resolveStorage(storage);
  if (!store) return [];
  let parsed: unknown;
  try { parsed = JSON.parse(store.getItem(POSE_LIBRARY_STORAGE_KEY) || "[]"); } catch { return []; }
  if (!Array.isArray(parsed)) return [];
  const builtInIds = new Set(BUILT_IN_POSES.map(item => item.id));
  const poses: GardenPose[] = [];
  for (const entry of parsed) {
    const normalized = normalizePose(entry, false);
    if (!normalized || builtInIds.has(normalized.id)) continue;
    normalized.builtIn = false;
    poses.push(normalized);
  }
  return poses;
}

function writeCustomPoses(poses: readonly GardenPose[], storage?: GardenStorage): boolean {
  const store = resolveStorage(storage);
  if (!store) return false;
  const customs = poses.filter(item => !item.builtIn).map(item => ({
    id: item.id, name: item.name, description: item.description,
    ...(item.furniture ? { furniture: item.furniture } : {}),
    lower: item.lower, joints: cloneJoints(item.joints),
  }));
  try {
    store.setItem(POSE_LIBRARY_STORAGE_KEY, JSON.stringify(customs));
    return true;
  } catch {
    return false;
  }
}

/** Built-in poses first, then the poses saved on this phone. */
export function listPoses(storage?: GardenStorage): GardenPose[] {
  return [...builtInPoses(), ...readCustomPoses(storage)];
}

function uniqueCustomId(name: string, existing: readonly GardenPose[]): string {
  const slug = normalizePoseName(name).replace(/ /g, "-") || "pose";
  const taken = new Set([...BUILT_IN_POSES, ...existing].map(item => item.id));
  let candidate = `custom-${slug}`;
  let index = 2;
  while (taken.has(candidate)) candidate = `custom-${slug}-${index++}`;
  return candidate;
}

/** Save a pose on the phone. Same id or same name replaces the old custom pose. */
export function savePoseToLibrary(input: GardenPose | Omit<GardenPose, "id"> & { id?: string }, storage?: GardenStorage): GardenPose[] {
  const normalized = normalizePose({ ...input, builtIn: false }, false);
  if (!normalized) return listPoses(storage);
  normalized.builtIn = false;
  const existing = readCustomPoses(storage);
  const byName = normalizePoseName(normalized.name);
  const index = existing.findIndex(item => item.id === normalized.id || normalizePoseName(item.name) === byName);
  if (index >= 0) {
    normalized.id = existing[index].id;
    existing[index] = normalized;
  } else {
    normalized.id = uniqueCustomId(normalized.name, existing);
    existing.push(normalized);
  }
  writeCustomPoses(existing, storage);
  return listPoses(storage);
}

export function deletePoseFromLibrary(id: string, storage?: GardenStorage): GardenPose[] {
  if (BUILT_IN_POSES.some(item => item.id === id)) return listPoses(storage);
  const existing = readCustomPoses(storage).filter(item => item.id !== id);
  writeCustomPoses(existing, storage);
  return listPoses(storage);
}

export function renamePoseInLibrary(id: string, name: string, storage?: GardenStorage): GardenPose[] {
  const nextName = String(name || "").trim().slice(0, MAX_POSE_NAME);
  if (!nextName || BUILT_IN_POSES.some(item => item.id === id)) return listPoses(storage);
  const existing = readCustomPoses(storage);
  const target = existing.find(item => item.id === id);
  if (!target) return listPoses(storage);
  target.name = nextName;
  writeCustomPoses(existing, storage);
  return listPoses(storage);
}

export function exportPoseLibrary(storage?: GardenStorage): string {
  return JSON.stringify({
    format: "garden-pose-library",
    version: 1,
    exportedAt: new Date().toISOString(),
    poses: readCustomPoses(storage),
  }, null, 2);
}

export function importPoseLibrary(json: string, storage?: GardenStorage): { poses: GardenPose[]; imported: number; error?: string } {
  let parsed: unknown;
  try { parsed = JSON.parse(json); } catch { return { poses: listPoses(storage), imported: 0, error: "The pose file is not valid JSON." }; }
  const list = Array.isArray(parsed) ? parsed
    : parsed && typeof parsed === "object" && Array.isArray((parsed as { poses?: unknown }).poses)
      ? (parsed as { poses: unknown[] }).poses : null;
  if (!list) return { poses: listPoses(storage), imported: 0, error: "The pose file has no pose list." };
  const existing = readCustomPoses(storage);
  let imported = 0;
  for (const entry of list) {
    const normalized = normalizePose(entry, false);
    if (!normalized) continue;
    normalized.builtIn = false;
    const byName = normalizePoseName(normalized.name);
    const index = existing.findIndex(item => item.id === normalized.id || normalizePoseName(item.name) === byName);
    if (index >= 0) {
      normalized.id = existing[index].id;
      existing[index] = normalized;
    } else {
      normalized.id = uniqueCustomId(normalized.name, existing);
      existing.push(normalized);
    }
    imported++;
  }
  writeCustomPoses(existing, storage);
  return { poses: listPoses(storage), imported, ...(imported ? {} : { error: "No usable poses were found in that file." }) };
}

export function findPose(query: string, poses: readonly GardenPose[] = listPoses()): GardenPose | null {
  const raw = String(query || "").trim();
  if (!raw) return null;
  const byId = poses.find(item => item.id === raw);
  if (byId) return byId;
  const wanted = normalizePoseName(raw);
  return poses.find(item => normalizePoseName(item.name) === wanted)
    || poses.find(item => normalizePoseName(item.id) === wanted)
    || null;
}

/** Smooth joint-only transition between two pose drafts. No position or scale data. */
export function blendGardenJoints(
  current: GardenJointOffsets,
  target: GardenJointOffsets,
  dt: number,
  response = 3.5,
): GardenJointOffsets {
  const fraction = 1 - Math.exp(-Math.max(0, dt) * Math.max(0.001, response));
  const roles = new Set([...Object.keys(current), ...Object.keys(target)]);
  const out: GardenJointOffsets = {};
  for (const role of roles) {
    const from = current[role] ?? [0, 0, 0];
    const to = target[role] ?? [0, 0, 0];
    const next: GardenJointTuple = [
      from[0] + (to[0] - from[0]) * fraction,
      from[1] + (to[1] - from[1]) * fraction,
      from[2] + (to[2] - from[2]) * fraction,
    ];
    if (Math.abs(next[0]) < 0.0002 && Math.abs(next[1]) < 0.0002 && Math.abs(next[2]) < 0.0002) continue;
    out[role] = next;
  }
  return out;
}

const SIT_PHRASE = /\b(?:sit|set|sat) down\b|\b(?:take|have) a seat\b|\bsit (?:on|in|at|here|there)\b|\bsit (?:please|now)\b|\bsit$/;
const FURNITURE_WORD: readonly [RegExp, GardenFurnitureKind][] = [
  [/\b(?:sofa|couch|loveseat|settee)s?\b/, "couch"],
  [/\b(?:bed|mattress|bunk)s?\b/, "bed"],
  [/\bchairs?\b/, "chair"],
  [/\bdesks?\b/, "desk"],
  [/\btables?\b/, "table"],
];
const ADDRESS = /\b(?:you|your|please|eden|eve|abigail|seraphina|priscilla|lydia)\b/;
const DIRECT = /^(?:ok |okay |now |please |go ahead and |i want you to |can you |could you |will you )*(?:sit|set|sat|take|have|do|strike|hold|use|play|try|pose|show|make|be)\b/;

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function furnitureWord(text: string): GardenFurnitureKind | null {
  for (const [pattern, kind] of FURNITURE_WORD) if (pattern.test(text)) return kind;
  return null;
}

/**
 * Match a chat command to a saved pose or to sitting on furniture.
 * Returns null for normal conversation, so the AI answers as usual.
 */
export function poseRequestFromChat(message: string, poses: readonly GardenPose[] = listPoses()): GardenPoseRequest | null {
  const text = String(message || "").toLowerCase().replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " ").trim();
  if (!text || text.length > 220) return null;
  if (/^(?:what|how|why|when|where|who|explain|describe|tell me about|can i|should i)\b/.test(text)) return null;
  if (/^(?:do|does|did)\s+(?:you|i|we|they|it|your)\b/.test(text)) return null;
  if (/\b(?:explain|describe|tell me about|how does|how do|what is|why)\b/.test(text)) return null;
  if (/\b(?:hug|embrace)\s+me\b|\bgive\s+me\s+a\s+hug\b|^hug$/.test(text)) {
    return { kind: "pose", poseId: "hug", poseName: "Hug" };
  }
  if (!ADDRESS.test(text) && !DIRECT.test(text)) return null;

  const sit = SIT_PHRASE.test(text);
  if (sit) {
    const furniture = furnitureWord(text) ?? undefined;
    const wanted = normalizePoseName(text);
    const custom = poses.find(item => !item.builtIn && normalizePoseName(item.name) === wanted);
    return { kind: "sit", ...(furniture ? { furniture } : {}), ...(custom ? { poseId: custom.id, poseName: custom.name } : {}) };
  }

  const sorted = poses
    .filter(item => !(item.furniture && /^Sit /i.test(item.name)) && item.id !== "relaxed-stand")
    .slice().sort((a, b) => b.name.length - a.name.length);
  for (const item of sorted) {
    const label = normalizePoseName(item.name);
    if (label.length < 3) continue;
    const phrase = new RegExp(`(?:^| )${escapeRegex(label)}(?: |$)`);
    if (!phrase.test(text)) continue;
    const verb = /\b(?:pose|do|strike|hold|use|play|try|show|make|be in|stand in|get in|set)\b/.test(text);
    if (!item.builtIn && (text === label || verb)) return { kind: "pose", poseId: item.id, poseName: item.name };
    if (item.builtIn && (text === label || new RegExp(`\\b(?:do|strike|hold|use|play|try|show|pose)\\b[^.]*\\b${escapeRegex(label)}\\b`).test(text))) {
      return { kind: "pose", poseId: item.id, poseName: item.name };
    }
  }
  return null;
}

/** Short facts for the AI system prompt. */
export function poseLibraryPrompt(poses: readonly GardenPose[] = listPoses(), max = 14): string {
  const names = poses.slice(0, max).map(item => item.name + (item.furniture ? ` [${item.furniture}]` : ""));
  return `Shared GardeN pose library on the phone: ${names.join(", ")}. ` +
    "You can hold any saved pose, and saved poses blend smoothly into animation. " +
    "When the owner names a pose, use it. When the owner says sit down or set down, sit on a chair, couch or bed.";
}

export { MAX_POSE_NAME };
