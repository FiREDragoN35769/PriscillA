import { mapEdenBones, type EdenBoneRole, normalizeEdenBoneName } from "./edenRig.ts";

export type RigFamily = "Garden-style" | "DAZ-style" | "Mixamo-style" | "VRM-style" | "Generic humanoid" | "Unidentified" | "No weighted skeleton";
export const REQUIRED_EDEN_ROLES = [
  "hips", "leftArm", "rightArm", "leftForeArm", "rightForeArm",
  "leftLeg", "rightLeg", "leftKnee", "rightKnee",
] as const satisfies readonly EdenBoneRole[];

export interface EdenRigFingerprint {
  family: RigFamily;
  provenance: string;
  generation: string;
  recognized: EdenBoneRole[];
  missing: EdenBoneRole[];
  readyForBodyMotion: boolean;
  readyForKneeling: boolean;
  readyForWingMotion: boolean;
  recommendation: string;
}

/** 
 * Report naming conventions, never assert an original creator or a DAZ Genesis
 * generation merely from recognizable bone names. Real motion needs skin weights.
 */
export function fingerprintEdenRig(weightedBoneNames: readonly string[], isWeighted: boolean): EdenRigFingerprint {
  const names = weightedBoneNames.map(normalizeEdenBoneName);
  const named = mapEdenBones(weightedBoneNames.map(name => ({ name })));
  const recognized = (Object.keys(named) as EdenBoneRole[]);
  const missing = REQUIRED_EDEN_ROLES.filter(role => !named[role]);
  const raw = weightedBoneNames.map(name => name.toLowerCase());
  let family: RigFamily;
  if (!isWeighted || !weightedBoneNames.length) family = "No weighted skeleton";
  else if (["lshldrbend", "rshldrbend", "lthighbend", "rthighbend"].filter(n => names.includes(n)).length >= 3) {
    family = "DAZ-style";
  } else if (raw.some(name => name.includes("mixamorig")) ||
    ["lefthandindex1", "righthandindex1", "lefthandpinky1"].filter(n => names.includes(n)).length >= 2) {
    family = "Mixamo-style";
  } else if (raw.some(name => /j_bip_|j_sec_/.test(name)) ||
    names.some(name => name.includes("vrmhumanoid"))) {
    family = "VRM-style";
  } else if (
    ["leftupleg", "rightupleg", "leftupperarm", "rightupperarm", "leftforearm", "rightforearm"].every(n => names.includes(n)) &&
    names.includes("lefttoebase") && names.includes("righttoebase")
  ) {
    family = "Garden-style";
  } else if (named.hips && named.leftArm && named.rightArm && named.leftLeg && named.rightLeg) {
    family = "Generic humanoid";
  } else {
    family = "Unidentified";
  }

  const readyForBodyMotion = isWeighted && missing.length === 0;
  const readyForKneeling = isWeighted && Boolean(named.hips && named.leftLeg && named.rightLeg &&
    named.leftKnee && named.rightKnee);
  const readyForWingMotion = isWeighted && Boolean(named.leftWing && named.rightWing);
  const recommendation = !isWeighted
    ? "This GLB has no usable weighted skeleton. Install a body skeleton in GardeN and re-import the exported GLB."
    : !readyForBodyMotion
    ? "Some arm or leg joints are missing or named differently. Inspect the bone list before using imported animations."
    : "Use animations built for this exact skeleton, or retarget other animation clips before exporting them inside a GLB.";
  return {
    family,
    provenance: "Naming convention only; original creator cannot be verified from bone names.",
    generation: "Unknown. DAZ Genesis generation cannot be reliably determined from a GLB skeleton.",
    recognized, missing: [...missing],
    readyForBodyMotion, readyForKneeling, readyForWingMotion,
    recommendation,
  };
}
