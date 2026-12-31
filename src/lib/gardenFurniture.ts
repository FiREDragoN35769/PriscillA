/**
 * Shared furniture knowledge for the Garden apps.
 * The same data ships as public/garden/furniture-knowledge.json inside the app
 * on the phone. The app also caches it in phone storage, so every AI can read
 * the file offline and know what a bed, chair, couch, table and desk are.
 */
export type FurnitureKind = "bed" | "chair" | "couch" | "table" | "desk" | "nightstand";

export interface FurniturePart {
  name: string;
  size: [number, number, number];
  position: [number, number, number];
  color: number;
}

export interface FurnitureItem {
  kind: FurnitureKind;
  label: string;
  synonyms: string[];
  description: string;
  use: string;
  seatHeight: number;
  sitPose?: string;
  parts: FurniturePart[];
  interactions: string[];
}

export interface FurnitureKnowledge {
  format: "garden-furniture-knowledge";
  version: number;
  updated: string;
  items: FurnitureItem[];
}

export interface FurnitureStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export const FURNITURE_KNOWLEDGE_STORAGE_KEY = "garden-furniture-knowledge-v1";
export const FURNITURE_KINDS: readonly FurnitureKind[] = ["chair", "couch", "bed", "table", "desk", "nightstand"];
export const SITTABLE_FURNITURE: readonly FurnitureKind[] = ["chair", "couch", "bed"];

const WOOD = 0x8b5e3c;
const DARK_WOOD = 0x6a4729;

function legs(width: number, depth: number, height: number, color: number): FurniturePart[] {
  const x = width / 2;
  const z = depth / 2;
  return [
    { name: "leg-front-left", size: [0.06, height, 0.06], position: [-x, height / 2, z], color },
    { name: "leg-front-right", size: [0.06, height, 0.06], position: [x, height / 2, z], color },
    { name: "leg-back-left", size: [0.06, height, 0.06], position: [-x, height / 2, -z], color },
    { name: "leg-back-right", size: [0.06, height, 0.06], position: [x, height / 2, -z], color },
  ];
}

const DEFAULT_ITEMS: readonly FurnitureItem[] = [
  {
    kind: "chair", label: "Chair",
    synonyms: ["chair", "seat", "dining chair", "office chair"],
    description: "A chair is a piece of furniture for one person to sit on. It has a seat, a back and usually legs.",
    use: "Sit down on it.",
    seatHeight: 0.5, sitPose: "sit-down",
    parts: [
      { name: "seat", size: [0.52, 0.08, 0.52], position: [0, 0.46, 0], color: WOOD },
      { name: "cushion", size: [0.46, 0.06, 0.46], position: [0, 0.52, 0.01], color: 0xc9a37a },
      { name: "back", size: [0.52, 0.55, 0.07], position: [0, 0.77, -0.225], color: DARK_WOOD },
      ...legs(0.42, 0.42, 0.44, DARK_WOOD),
    ],
    interactions: ["sit down", "take a seat"],
  },
  {
    kind: "couch", label: "Couch",
    synonyms: ["couch", "sofa", "settee", "loveseat"],
    description: "A couch is a long soft seat for two or more people. It has cushions, arms and a back.",
    use: "Sit down and relax.",
    seatHeight: 0.46, sitPose: "sit-couch",
    parts: [
      { name: "base", size: [1.7, 0.34, 0.8], position: [0, 0.25, 0], color: 0x6d7f8b },
      { name: "back", size: [1.7, 0.55, 0.2], position: [0, 0.67, -0.3], color: 0x5f707c },
      { name: "arm-left", size: [0.2, 0.55, 0.8], position: [-0.75, 0.44, 0], color: 0x5f707c },
      { name: "arm-right", size: [0.2, 0.55, 0.8], position: [0.75, 0.44, 0], color: 0x5f707c },
      { name: "cushion-left", size: [0.62, 0.12, 0.6], position: [-0.34, 0.46, 0.05], color: 0x8fa3b0 },
      { name: "cushion-right", size: [0.62, 0.12, 0.6], position: [0.34, 0.46, 0.05], color: 0x8fa3b0 },
      { name: "foot-front-left", size: [0.08, 0.08, 0.08], position: [-0.72, 0.04, 0.32], color: 0x3f2d20 },
      { name: "foot-front-right", size: [0.08, 0.08, 0.08], position: [0.72, 0.04, 0.32], color: 0x3f2d20 },
      { name: "foot-back-left", size: [0.08, 0.08, 0.08], position: [-0.72, 0.04, -0.32], color: 0x3f2d20 },
      { name: "foot-back-right", size: [0.08, 0.08, 0.08], position: [0.72, 0.04, -0.32], color: 0x3f2d20 },
    ],
    interactions: ["sit on the couch", "relax"],
  },
  {
    kind: "bed", label: "Bed",
    synonyms: ["bed", "mattress", "bunk bed", "cot"],
    description: "A bed is a piece of furniture for sleeping and resting. It has a mattress on a frame, a pillow at the head and usually a blanket.",
    use: "Sleep, rest, lie down, or sit on the edge.",
    seatHeight: 0.44, sitPose: "sit-bed",
    parts: [
      { name: "frame", size: [1.15, 0.26, 1.95], position: [0, 0.2, 0], color: 0x76502f },
      { name: "mattress", size: [1.08, 0.22, 1.86], position: [0, 0.44, 0.02], color: 0xe8e2d8 },
      { name: "blanket", size: [1.09, 0.08, 1.1], position: [0, 0.56, 0.36], color: 0x5f7fa3 },
      { name: "pillow", size: [0.55, 0.12, 0.34], position: [0, 0.62, -0.68], color: 0xf7f4ee },
      { name: "headboard", size: [1.15, 0.85, 0.09], position: [0, 0.62, -1], color: DARK_WOOD },
    ],
    interactions: ["sit on the bed", "rest", "sleep"],
  },
  {
    kind: "table", label: "Table",
    synonyms: ["table", "dining table", "coffee table", "kitchen table"],
    description: "A table is a flat surface with legs. People put things on it or sit at it.",
    use: "Put items on it or sit at it.",
    seatHeight: 0.78,
    parts: [
      { name: "top", size: [1.1, 0.07, 0.7], position: [0, 0.75, 0], color: WOOD },
      ...legs(0.96, 0.56, 0.72, DARK_WOOD),
    ],
    interactions: ["put something on the table", "sit at the table"],
  },
  {
    kind: "desk", label: "Desk",
    synonyms: ["desk", "writing desk", "computer desk", "work desk"],
    description: "A desk is a table for work or study. It often has drawers and a flat top for a computer or papers.",
    use: "Work, write, study, or put a computer on it.",
    seatHeight: 0.78,
    parts: [
      { name: "top", size: [1.25, 0.06, 0.62], position: [0, 0.75, 0], color: 0x7d5636 },
      { name: "drawer-unit", size: [0.42, 0.62, 0.56], position: [0.36, 0.38, 0], color: 0x684529 },
      { name: "drawer-handle-top", size: [0.2, 0.03, 0.03], position: [0.36, 0.5, 0.29], color: 0xd9b36c },
      { name: "drawer-handle-low", size: [0.2, 0.03, 0.03], position: [0.36, 0.28, 0.29], color: 0xd9b36c },
      { name: "leg-front-left", size: [0.06, 0.72, 0.06], position: [-0.55, 0.36, 0.25], color: 0x5c3d24 },
      { name: "leg-back-left", size: [0.06, 0.72, 0.06], position: [-0.55, 0.36, -0.25], color: 0x5c3d24 },
    ],
    interactions: ["sit at the desk", "work", "write"],
  },
  {
    kind: "nightstand", label: "Nightstand",
    synonyms: ["nightstand", "bedside table", "side table", "night table"],
    description: "A nightstand is a small table beside a bed.",
    use: "Hold a lamp, a phone or a glass beside the bed.",
    seatHeight: 0.62,
    parts: [
      { name: "body", size: [0.45, 0.5, 0.4], position: [0, 0.37, 0], color: 0x76502f },
      { name: "top", size: [0.48, 0.04, 0.43], position: [0, 0.64, 0], color: WOOD },
      { name: "handle", size: [0.18, 0.03, 0.03], position: [0, 0.46, 0.21], color: 0xd9b36c },
      ...legs(0.36, 0.3, 0.12, DARK_WOOD),
    ],
    interactions: ["place beside the bed"],
  },
];

function cloneParts(parts: readonly FurniturePart[]): FurniturePart[] {
  return parts.map(part => ({
    name: part.name,
    size: [part.size[0], part.size[1], part.size[2]],
    position: [part.position[0], part.position[1], part.position[2]],
    color: part.color,
  }));
}

function cloneItem(item: FurnitureItem): FurnitureItem {
  return {
    ...item,
    synonyms: [...item.synonyms],
    interactions: [...item.interactions],
    parts: cloneParts(item.parts),
  };
}

export function defaultFurnitureKnowledge(): FurnitureKnowledge {
  return {
    format: "garden-furniture-knowledge",
    version: 1,
    updated: "2026-12-31",
    items: DEFAULT_ITEMS.map(cloneItem),
  };
}

function resolveStorage(storage?: FurnitureStorage): FurnitureStorage | null {
  if (storage) return storage;
  try { return typeof localStorage !== "undefined" ? localStorage : null; } catch { return null; }
}

function normalizeItem(raw: unknown, fallback?: FurnitureItem): FurnitureItem | null {
  if (!raw || typeof raw !== "object") return fallback ? cloneItem(fallback) : null;
  const value = raw as Record<string, unknown>;
  const kind = String(value.kind ?? fallback?.kind ?? "") as FurnitureKind;
  if (!FURNITURE_KINDS.includes(kind)) return fallback ? cloneItem(fallback) : null;
  const base = fallback ?? DEFAULT_ITEMS.find(item => item.kind === kind);
  if (!base) return null;
  const strings = (input: unknown, prior: readonly string[]): string[] =>
    Array.isArray(input) ? input.map(item => String(item)).filter(Boolean) : [...prior];
  const parts = Array.isArray(value.parts) ? cloneParts(base.parts).map((part, index) => {
    const rawPart = (value.parts as unknown[])[index];
    if (!rawPart || typeof rawPart !== "object") return part;
    const p = rawPart as Record<string, unknown>;
    const size = Array.isArray(p.size) ? p.size.map(Number) : part.size;
    const position = Array.isArray(p.position) ? p.position.map(Number) : part.position;
    return {
      name: String(p.name ?? part.name),
      size: [size[0], size[1], size[2]] as [number, number, number],
      position: [position[0], position[1], position[2]] as [number, number, number],
      color: Number.isFinite(Number(p.color)) ? Number(p.color) : part.color,
    };
  }) : cloneParts(base.parts);
  const seatHeight = Number(value.seatHeight);
  return {
    kind,
    label: String(value.label ?? base.label).slice(0, 60),
    synonyms: strings(value.synonyms, base.synonyms),
    description: String(value.description ?? base.description),
    use: String(value.use ?? base.use),
    seatHeight: Number.isFinite(seatHeight) ? seatHeight : base.seatHeight,
    ...(value.sitPose === undefined ? (base.sitPose ? { sitPose: base.sitPose } : {}) : { sitPose: String(value.sitPose) }),
    parts,
    interactions: strings(value.interactions, base.interactions),
  };
}

/** Parse a furniture knowledge file. Missing fields fall back to the built-in knowledge. */
export function parseFurnitureKnowledge(raw: unknown): FurnitureKnowledge | null {
  let value: unknown = raw;
  if (typeof raw === "string") {
    try { value = JSON.parse(raw); } catch { return null; }
  }
  if (Array.isArray(value)) value = { items: value };
  if (!value || typeof value !== "object") return null;
  const input = value as Record<string, unknown>;
  const rawItems = Array.isArray(input.items) ? input.items
    : input.items && typeof input.items === "object" ? Object.entries(input.items as Record<string, unknown>).map(([kind, item]) => ({ kind, ...(item as object) })) : null;
  if (!rawItems) return null;
  const items: FurnitureItem[] = [];
  for (const kind of FURNITURE_KINDS) {
    const fallback = DEFAULT_ITEMS.find(item => item.kind === kind);
    const found = rawItems.find(item => item && typeof item === "object" && (item as { kind?: unknown }).kind === kind)
      ?? rawItems.find(item => item && typeof item === "object" && (item as { label?: unknown }).label === fallback?.label);
    const item = normalizeItem(found, fallback);
    if (item) items.push(item);
  }
  if (!items.length) return null;
  const version = Number(input.version);
  return {
    format: "garden-furniture-knowledge",
    version: Number.isFinite(version) ? version : 1,
    updated: String(input.updated ?? "2026-12-31"),
    items,
  };
}

export function loadFurnitureKnowledge(storage?: FurnitureStorage): FurnitureKnowledge {
  const store = resolveStorage(storage);
  if (!store) return defaultFurnitureKnowledge();
  try {
    const parsed = parseFurnitureKnowledge(store.getItem(FURNITURE_KNOWLEDGE_STORAGE_KEY) || "");
    return parsed ?? defaultFurnitureKnowledge();
  } catch {
    return defaultFurnitureKnowledge();
  }
}

export function saveFurnitureKnowledge(knowledge: FurnitureKnowledge, storage?: FurnitureStorage): boolean {
  const store = resolveStorage(storage);
  if (!store) return false;
  try { store.setItem(FURNITURE_KNOWLEDGE_STORAGE_KEY, JSON.stringify(knowledge)); return true; }
  catch { return false; }
}

/** Load the bundled knowledge file from the app and cache it in phone storage. */
export function syncFurnitureKnowledgeFromJson(json: string, storage?: FurnitureStorage): FurnitureKnowledge | null {
  const parsed = parseFurnitureKnowledge(json);
  if (!parsed) return null;
  saveFurnitureKnowledge(parsed, storage);
  return parsed;
}

export function exportFurnitureKnowledge(knowledge: FurnitureKnowledge): string {
  return JSON.stringify(knowledge, null, 2);
}

export function furnitureItem(kind: FurnitureKind, knowledge: FurnitureKnowledge = defaultFurnitureKnowledge()): FurnitureItem {
  return knowledge.items.find(item => item.kind === kind)
    ?? DEFAULT_ITEMS.find(item => item.kind === kind)
    ?? DEFAULT_ITEMS[0];
}

export function createFurnitureParts(kind: FurnitureKind, knowledge: FurnitureKnowledge = defaultFurnitureKnowledge()): FurniturePart[] {
  return cloneParts(furnitureItem(kind, knowledge).parts);
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Find a furniture kind from words like "sofa" or "the bed". */
export function furnitureFromText(text: string, knowledge: FurnitureKnowledge = defaultFurnitureKnowledge()): FurnitureKind | null {
  const lower = String(text || "").toLowerCase();
  if (!lower.trim()) return null;
  const entries: { synonym: string; kind: FurnitureKind }[] = [];
  for (const item of knowledge.items) {
    for (const synonym of item.synonyms) entries.push({ synonym: synonym.toLowerCase(), kind: item.kind });
    entries.push({ synonym: item.kind, kind: item.kind });
  }
  entries.sort((a, b) => b.synonym.length - a.synonym.length);
  for (const entry of entries) {
    const pattern = new RegExp(`\\b${escapeRegex(entry.synonym)}(?:s|es)?\\b`);
    if (pattern.test(lower)) return entry.kind;
  }
  return null;
}

/** Recognize furniture from a mesh or node name such as "Sofa_01" or "DiningChair". */
export function identifyFurnitureName(name: string, knowledge: FurnitureKnowledge = defaultFurnitureKnowledge()): FurnitureKind | null {
  const compact = String(name || "").toLowerCase().replace(/[^a-z0-9]/g, "");
  if (!compact) return null;
  const entries: { key: string; kind: FurnitureKind }[] = [];
  for (const item of knowledge.items) {
    for (const synonym of item.synonyms) entries.push({ key: synonym.toLowerCase().replace(/[^a-z0-9]/g, ""), kind: item.kind });
    entries.push({ key: item.kind, kind: item.kind });
  }
  entries.sort((a, b) => b.key.length - a.key.length);
  for (const entry of entries) {
    if (entry.key.length >= 4 && compact.includes(entry.key)) return entry.kind;
  }
  return null;
}

/** Facts about furniture for the AI system prompt. */
export function furnitureKnowledgePrompt(knowledge: FurnitureKnowledge = loadFurnitureKnowledge()): string {
  const facts = knowledge.items.map(item =>
    `${item.label} (${item.synonyms.join(", ")}): ${item.description} Use: ${item.use}`
  ).join(" ");
  return `Shared furniture knowledge on the phone: ${facts} ` +
    "When the owner says sit down or set down, sit on a chair, couch or bed. " +
    "When the owner asks about furniture, use these facts.";
}

/** Build box parts for a simple procedural piece of furniture in the 3D scene. */
export function furniturePlacement(kind: FurnitureKind, slotIndex = 0): { position: [number, number, number]; rotationY: number } {
  const slots: Record<FurnitureKind, readonly [number, number]> = {
    chair: [0.85, -0.2],
    couch: [-1.0, -0.35],
    bed: [1.4, -1.05],
    table: [-1.2, 0.85],
    desk: [1.25, 0.85],
    nightstand: [-0.8, -0.45],
  };
  const base = slots[kind];
  const index = Math.max(0, Math.floor(slotIndex));
  return {
    position: [base[0] + index * 1.15, 0, base[1] - index * 0.45],
    rotationY: 0,
  };
}

/** Choose which furniture to use for a sit request. */
export function sitFurnitureChoice(requested?: FurnitureKind | null, available: readonly FurnitureKind[] = []): FurnitureKind {
  if (requested === "chair" || requested === "couch" || requested === "bed") return requested;
  if (requested === "desk" || requested === "table" || requested === "nightstand") return "chair";
  for (const kind of SITTABLE_FURNITURE) if (available.includes(kind)) return kind;
  return "chair";
}

export function sitPoseIdForFurniture(kind: FurnitureKind): string {
  if (kind === "couch") return "sit-couch";
  if (kind === "bed") return "sit-bed";
  return "sit-down";
}

/** Where the companion sits or stands relative to a piece of furniture. */
export function sitTarget(
  kind: FurnitureKind,
  furnitureX: number,
  furnitureZ: number,
  furnitureYaw = 0,
): { x: number; z: number; yaw: number; furniture: FurnitureKind } {
  const forward = kind === "bed" ? 0.35 : kind === "chair" ? 0.02 : 0.05;
  return {
    x: furnitureX + Math.sin(furnitureYaw) * forward,
    z: furnitureZ + Math.cos(furnitureYaw) * forward,
    yaw: furnitureYaw,
    furniture: kind,
  };
}
