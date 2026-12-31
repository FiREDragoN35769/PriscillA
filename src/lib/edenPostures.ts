/**
 * Offline pose presets for skinned humanoid bodies.
 * These are gentle, reversible joint offsets from the original GLB rest pose.
 * Lengths assume the stage has normalized the character to ~2 world units.
 */
export type EdenPosture = "stand" | "kneel" | "crouch" | "sit";
export type PostureJoint = "hips" | "spine" | "leftLeg" | "rightLeg" | "leftKnee" | "rightKnee" | "leftFoot" | "rightFoot" | "leftArm" | "rightArm";

export type PosturePose = Readonly<{
  lower: number;
  joints: Readonly<Partial<Record<PostureJoint, number>>>;
}>;

const stand: PosturePose = { lower: 0, joints: {} };
const poses: Readonly<Record<EdenPosture, PosturePose>> = {
  stand,
  kneel: {
    lower: 0.64,
    joints: {
      hips: -0.04, spine: 0.1,
      leftLeg: -0.48, rightLeg: -0.48,
      leftKnee: 1.65, rightKnee: 1.65,
      leftFoot: -0.55, rightFoot: -0.55,
      leftArm: -0.12, rightArm: -0.12,
    },
  },
  crouch: {
    lower: 0.48,
    joints: {
      hips: -0.12, spine: 0.16,
      leftLeg: -0.8, rightLeg: -0.8,
      leftKnee: 1.3, rightKnee: 1.3,
      leftFoot: -0.45, rightFoot: -0.45,
      leftArm: -0.18, rightArm: -0.18,
    },
  },
  sit: {
    lower: 0.50,
    joints: {
      hips: -0.07, spine: 0.08,
      leftLeg: -1.25, rightLeg: -1.25,
      leftKnee: 1.5, rightKnee: 1.5,
      leftFoot: -0.15, rightFoot: -0.15,
      leftArm: -0.12, rightArm: -0.12,
    },
  },
};

export function getEdenPosture(posture: EdenPosture): PosturePose {
  return poses[posture];
}

/** Smoothly blend every joint and the character height, avoiding sudden pops. */
export function blendEdenPosture(
  current: PosturePose,
  target: PosturePose,
  dt: number,
  response = 3.5,
): PosturePose {
  const fraction = 1 - Math.exp(-Math.max(0, dt) * response);
  const joints: Partial<Record<PostureJoint, number>> = {};
  const jointNames = new Set<PostureJoint>([
    ...(Object.keys(current.joints) as PostureJoint[]),
    ...(Object.keys(target.joints) as PostureJoint[]),
  ]);
  for (const joint of jointNames) {
    joints[joint] = (current.joints[joint] ?? 0) +
      ((target.joints[joint] ?? 0) - (current.joints[joint] ?? 0)) * fraction;
  }
  return {
    lower: current.lower + (target.lower - current.lower) * fraction,
    joints,
  };
}
