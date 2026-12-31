/**
 * Rig name adapter shared by GardeN of PriscillA and the companion stage.
 * GardeN's HumanoidRig.kt exports LeftUpLeg/RightUpLeg and 22 weighted joints.
 */
export type EdenBoneRole =
  | "hips" | "spine" | "head" | "neck"
  | "leftArm" | "rightArm" | "leftForeArm" | "rightForeArm" | "leftHand" | "rightHand"
  | "leftLeg" | "rightLeg" | "leftKnee" | "rightKnee"
  | "leftFoot" | "rightFoot" | "leftWing" | "rightWing"
  | "leftWingMid" | "rightWingMid" | "leftWingTip" | "rightWingTip";

const ALIASES: Record<EdenBoneRole, readonly string[]> = {
  hips: ["hips", "hip", "pelvis"],
  spine: ["spine", "chest", "upperchest", "abdomenlower", "abdomenupper", "chestlower", "chestupper"],
  head: ["head"],
  neck: ["neck", "necklower", "neckupper"],
  leftArm: ["leftupperarm", "leftarm", "lupperarm", "upperarml", "armleft", "lshldrbend", "leftshoulderbend"],
  rightArm: ["rightupperarm", "rightarm", "rupperarm", "upperarmr", "armright", "rshldrbend", "rightshoulderbend"],
  leftForeArm: ["leftforearm", "leftlowerarm", "lforearm", "forearml", "lowerarml", "lforearmbend", "leftforearmbend"],
  rightForeArm: ["rightforearm", "rightlowerarm", "rforearm", "forearmr", "lowerarmr", "rforearmbend", "rightforearmbend"],
  leftHand: ["lefthand", "handl", "lhand", "handleft", "leftwrist", "lwrist", "lhandbend", "lefthandbend"],
  rightHand: ["righthand", "handr", "rhand", "handright", "rightwrist", "rwrist", "rhandbend", "righthandbend"],
  leftLeg: ["leftupleg", "leftupperleg", "leftthigh", "lupleg", "uplegl", "upperlegl", "thighl", "lthighbend", "leftthighbend"],
  rightLeg: ["rightupleg", "rightupperleg", "rightthigh", "rupleg", "uplegr", "upperlegr", "thighr", "rthighbend", "rightthighbend"],
  leftKnee: ["leftleg", "leftlowerleg", "leftshin", "leftcalf", "lowerlegl", "shinl", "lshin", "leftknee", "lknee", "kneel", "leftkneebend", "lkneebend", "lshinbend", "leftshinbend", "lcalf", "calfl"],
  rightKnee: ["rightleg", "rightlowerleg", "rightshin", "rightcalf", "lowerlegr", "shinr", "rshin", "rightknee", "rknee", "kneer", "rightkneebend", "rkneebend", "rshinbend", "rightshinbend", "rcalf", "calfr"],
  leftFoot: ["leftfoot", "footl", "lfoot"],
  rightFoot: ["rightfoot", "footr", "rfoot"],
  leftWing: ["leftwingroot", "sinleftwingroot", "lwingroot", "wingrootl", "leftwing", "wingl", "lwing"],
  rightWing: ["rightwingroot", "sinrightwingroot", "rwingroot", "wingrootr", "rightwing", "wingr", "rwing"],
  leftWingMid: ["leftwing01", "leftwing1", "sinleftwing01", "sinleftwing1", "lwing01", "wing01l"],
  rightWingMid: ["rightwing01", "rightwing1", "sinrightwing01", "sinrightwing1", "rwing01", "wing01r"],
  leftWingTip: ["leftwingtip", "sinleftwingtip", "wingtipl"],
  rightWingTip: ["rightwingtip", "sinrightwingtip", "wingtipr"],
};

export function normalizeEdenBoneName(name: string): string {
  const last = String(name).split(/[|:]/).pop() ?? "";
  return last.toLowerCase().replace(/mixamorig|armature/g, "").replace(/[^a-z0-9]/g, "");
}

export function identifyEdenBone(name: string): EdenBoneRole | null {
  const normalized = normalizeEdenBoneName(name);
  if (!normalized) return null;
  const entries = Object.entries(ALIASES) as [EdenBoneRole, readonly string[]][];
  // Exact names win over numbered variants, so LeftWing01 is the mid wing, not the wing root.
  for (const [role, aliases] of entries) {
    if (aliases.includes(normalized)) return role;
  }
  for (const [role, aliases] of entries) {
    if (aliases.some(alias => normalized.startsWith(alias) && /^\d+$/.test(normalized.slice(alias.length)))) {
      return role;
    }
  }
  return null;
}

export function mapEdenBones<T extends { name: string }>(bones: readonly T[]): Partial<Record<EdenBoneRole, T>> {
  const mapped: Partial<Record<EdenBoneRole, T>> = {};
  for (const bone of bones) {
    const role = identifyEdenBone(bone.name);
    if (role && !mapped[role]) mapped[role] = bone;
  }
  return mapped;
}

export function edenRigCapabilities(names: readonly string[]) {
  const roles = mapEdenBones(names.map(name => ({ name })));
  const humanoid = Boolean(roles.hips && roles.leftArm && roles.rightArm && roles.leftLeg && roles.rightLeg);
  const wings = Boolean(roles.leftWing && roles.rightWing);
  return { humanoid, wings, boneCount: names.length };
}
