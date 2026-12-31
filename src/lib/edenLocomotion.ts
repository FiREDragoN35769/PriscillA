/**
 * PriscillA moves forward in the direction her character faces.
 * GardeN characters face +Z in their neutral pose; yaw rotates that direction.
 * Keep locomotion horizontal so it never moves her sideways by default.
 */
export type GroundPoint = { x: number; z: number };

export function stepForward(
  current: GroundPoint,
  origin: GroundPoint,
  yawRadians: number,
  distance: number,
  maxDistanceFromOrigin = 1.65,
): GroundPoint {
  if (!Number.isFinite(yawRadians) || !Number.isFinite(distance) || distance <= 0) return { ...current };
  const x = current.x + Math.sin(yawRadians) * distance;
  const z = current.z + Math.cos(yawRadians) * distance;
  const dx = x - origin.x;
  const dz = z - origin.z;
  const radius = Math.hypot(dx, dz);
  if (radius <= maxDistanceFromOrigin || maxDistanceFromOrigin <= 0) return { x, z };
  const scale = maxDistanceFromOrigin / radius;
  return { x: origin.x + dx * scale, z: origin.z + dz * scale };
}


/** A two-step gait: thighs alternate, the advancing shin bends, and ankles
 * counter-rotate so PriscillA's feet do not point straight down during a step.
 * Values are local X-axis joint offsets in radians, never accumulated.
 */
export type WalkingGait = Readonly<{
  leftHip: number;
  rightHip: number;
  leftKnee: number;
  rightKnee: number;
  leftAnkle: number;
  rightAnkle: number;
  bob: number;
}>;

export function walkingGait(phaseRadians: number): WalkingGait {
  const phase = Number.isFinite(phaseRadians) ? phaseRadians : 0;
  const stride = Math.sin(phase);
  const leftHip = stride * 0.46;
  const rightHip = -leftHip;
  // A straight leg barely changes silhouette. Lift the forward-moving shin
  // up to ~43 degrees while the other leg extends for ground contact.
  const leftKnee = Math.pow(Math.max(0, -stride), 1.1) * 0.75;
  const rightKnee = Math.pow(Math.max(0, stride), 1.1) * 0.75;
  return {
    leftHip, rightHip, leftKnee, rightKnee,
    leftAnkle: -(leftHip + leftKnee) * 0.85,
    rightAnkle: -(rightHip + rightKnee) * 0.85,
    bob: Math.abs(stride) * 0.035,
  };
}
