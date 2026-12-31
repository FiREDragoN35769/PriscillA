/**
 * Limb pose editing helpers for the Garden stage.
 * Dragging a limb changes joint Euler angles only. Vertices, bones and scale
 * stay untouched, so the skinned mesh does not stretch or deform.
 */
import type { GardenJointOffsets, GardenJointTuple } from "./gardenPoseLibrary";

export interface GardenLimbSpec {
  id: string;
  label: string;
  role: string;
  /** Euler channel changed by horizontal drag (0=x, 1=y, 2=z). */
  dragXAxis: 0 | 1 | 2;
  dragXGain: number;
  /** Euler channel changed by vertical drag (0=x, 1=y, 2=z). Positive drag is down. */
  dragYAxis: 0 | 1 | 2;
  dragYGain: number;
}

/** Every selectable limb. Covers arm, elbow, hand, thigh, leg, foot, head and torso. */
export const GARDEN_LIMBS: readonly GardenLimbSpec[] = [
  { id: "head", label: "Head", role: "head", dragXAxis: 1, dragXGain: 0.011, dragYAxis: 0, dragYGain: 0.009 },
  { id: "leftArm", label: "Left arm", role: "leftArm", dragXAxis: 0, dragXGain: 0.01, dragYAxis: 2, dragYGain: -0.011 },
  { id: "rightArm", label: "Right arm", role: "rightArm", dragXAxis: 0, dragXGain: 0.01, dragYAxis: 2, dragYGain: 0.011 },
  { id: "leftForeArm", label: "Left elbow", role: "leftForeArm", dragXAxis: 1, dragXGain: 0.008, dragYAxis: 0, dragYGain: -0.012 },
  { id: "rightForeArm", label: "Right elbow", role: "rightForeArm", dragXAxis: 1, dragXGain: 0.008, dragYAxis: 0, dragYGain: -0.012 },
  { id: "leftHand", label: "Left hand", role: "leftHand", dragXAxis: 2, dragXGain: -0.011, dragYAxis: 0, dragYGain: 0.012 },
  { id: "rightHand", label: "Right hand", role: "rightHand", dragXAxis: 2, dragXGain: 0.011, dragYAxis: 0, dragYGain: 0.012 },
  { id: "leftLeg", label: "Left thigh", role: "leftLeg", dragXAxis: 2, dragXGain: 0.008, dragYAxis: 0, dragYGain: 0.012 },
  { id: "rightLeg", label: "Right thigh", role: "rightLeg", dragXAxis: 2, dragXGain: -0.008, dragYAxis: 0, dragYGain: 0.012 },
  { id: "leftKnee", label: "Left leg", role: "leftKnee", dragXAxis: 1, dragXGain: 0.006, dragYAxis: 0, dragYGain: 0.012 },
  { id: "rightKnee", label: "Right leg", role: "rightKnee", dragXAxis: 1, dragXGain: 0.006, dragYAxis: 0, dragYGain: 0.012 },
  { id: "leftFoot", label: "Left foot", role: "leftFoot", dragXAxis: 1, dragXGain: 0.007, dragYAxis: 0, dragYGain: 0.012 },
  { id: "rightFoot", label: "Right foot", role: "rightFoot", dragXAxis: 1, dragXGain: 0.007, dragYAxis: 0, dragYGain: 0.012 },
  { id: "spine", label: "Torso", role: "spine", dragXAxis: 1, dragXGain: 0.009, dragYAxis: 0, dragYGain: 0.009 },
  { id: "hips", label: "Hips", role: "hips", dragXAxis: 1, dragXGain: 0.009, dragYAxis: 0, dragYGain: 0.009 },
];

const LIMB_BY_ID = new Map(GARDEN_LIMBS.map(limb => [limb.id, limb]));
const LIMIT = 2.8;

export function findGardenLimb(limbId: string): GardenLimbSpec | null {
  return LIMB_BY_ID.get(limbId) ?? null;
}

function clampAngle(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(-LIMIT, Math.min(LIMIT, value));
}

function clean(joints: GardenJointOffsets): GardenJointOffsets {
  const out: GardenJointOffsets = {};
  for (const [role, tuple] of Object.entries(joints)) {
    if (Math.abs(tuple[0]) < 0.0001 && Math.abs(tuple[1]) < 0.0001 && Math.abs(tuple[2]) < 0.0001) continue;
    out[role] = [tuple[0], tuple[1], tuple[2]];
  }
  return out;
}

/**
 * Turn a finger drag into a small rotation for one limb.
 * dx and dy are screen pixels since the last call. The result holds only
 * rotation triplets, never scale or translation.
 */
export function applyLimbDrag(
  joints: GardenJointOffsets,
  limbId: string,
  dx: number,
  dy: number,
  sensitivity = 1,
): GardenJointOffsets {
  const limb = findGardenLimb(limbId);
  if (!limb) return clean(joints);
  const safeSensitivity = Number.isFinite(sensitivity) ? Math.max(0.1, Math.min(4, sensitivity)) : 1;
  const next = clean(joints);
  const current: GardenJointTuple = next[limb.role] ? [...next[limb.role]] as GardenJointTuple : [0, 0, 0];
  const stepX = (Number.isFinite(dx) ? dx : 0) * limb.dragXGain * safeSensitivity;
  const stepY = (Number.isFinite(dy) ? dy : 0) * limb.dragYGain * safeSensitivity;
  current[limb.dragXAxis] = clampAngle(current[limb.dragXAxis] + stepX);
  current[limb.dragYAxis] = clampAngle(current[limb.dragYAxis] + stepY);
  next[limb.role] = current;
  return clean(next);
}

/** Remove the rotation of one limb and return it to the imported rest pose. */
export function resetLimb(joints: GardenJointOffsets, limbId: string): GardenJointOffsets {
  const limb = findGardenLimb(limbId);
  if (!limb) return clean(joints);
  const next = clean(joints);
  delete next[limb.role];
  return next;
}

/** Small readable summary of edited limbs, used in the pose studio. */
export function describeLimbEdits(joints: GardenJointOffsets): string {
  const roles = Object.keys(joints);
  if (!roles.length) return "Rest pose.";
  return roles.map(role => {
    const limb = GARDEN_LIMBS.find(item => item.role === role);
    const [x, y, z] = joints[role];
    return `${limb?.label ?? role}: ${Math.round((x * 180) / Math.PI)}° / ${Math.round((y * 180) / Math.PI)}° / ${Math.round((z * 180) / Math.PI)}°`;
  }).join(" · ");
}
