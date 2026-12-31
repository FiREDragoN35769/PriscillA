import * as THREE from "three";
import { fingerprintEdenRig, type EdenRigFingerprint } from "./edenRigFingerprint";
import { wingSideFromName } from "./edenWings";
import type { EdenGlbRigStructure } from "./edenGlbMetadata";

export interface EdenRigReport {
  fingerprint: EdenRigFingerprint;
  exporter: string | null;
  source: EdenGlbRigStructure | null;
  skinnedMeshes: number;
  unweightedSkinnedMeshes: number;
  meshCount: number;
  totalBoneObjects: number;
  weightedBoneCount: number;
  bones: string[];
  unboundBones: string[];
  clipNames: string[];
  clipTrackCounts: number[];
  separateWingMeshes: { left: number; right: number };
  warnings: string[];
}

/** Inspect the actual GLB scene loaded into PriscillA, not guesses from its filename. */
export function inspectEdenRig(model: THREE.Object3D, clips: readonly THREE.AnimationClip[], exporter: string | null = null, source: EdenGlbRigStructure | null = null): EdenRigReport {
  const skinnedBones = new Set<THREE.Bone>();
  const looseBones = new Set<THREE.Bone>();
  let skinnedMeshes = 0;
  let unweightedSkinnedMeshes = 0;
  let meshCount = 0;
  const separateWingMeshes = { left: 0, right: 0 };
  model.traverse(node => {
    if ((node as THREE.Bone).isBone) looseBones.add(node as THREE.Bone);
    if ((node as THREE.Mesh).isMesh) {
      meshCount++;
      const mesh = node as THREE.Mesh;
      const skinned = node as THREE.SkinnedMesh;
      if (skinned.isSkinnedMesh) {
        skinnedMeshes++;
        const hasWeights = Boolean(mesh.geometry?.getAttribute("skinWeight") && mesh.geometry?.getAttribute("skinIndex"));
        if (!hasWeights || !skinned.skeleton?.bones.length) {
          unweightedSkinnedMeshes++;
        } else {
          for (const bone of skinned.skeleton.bones) skinnedBones.add(bone);
        }
      } else {
        let ancestor: THREE.Object3D | null = node.parent;
        let side = wingSideFromName(node.name);
        while (!side && ancestor && ancestor !== model) {
          side = wingSideFromName(ancestor.name);
          ancestor = ancestor.parent;
        }
        if (side) separateWingMeshes[side]++;
      }
    }
  });
  const bones = [...skinnedBones].map(bone => bone.name || "(unnamed bound bone)");
  const unboundBones = [...looseBones].filter(bone => !skinnedBones.has(bone)).map(bone => bone.name || "(unnamed bone)");
  const fingerprint = fingerprintEdenRig(bones, skinnedBones.size > 0);
  const warnings: string[] = [];
  if (source && source.skinCount > 0 && source.weightedPrimitiveCount > 0 &&
      source.skinnedNodeCount > 0 && skinnedBones.size === 0) {
    warnings.push("IMPORTANT: Source GLB contains skin definitions, joint references and weight attributes, but PriscillA did not bind any weighted meshes. Diagnose GLBLoader/binding compatibility before blaming the rigging application.");
  } else if (source && source.skinCount > 0 &&
             (source.weightedPrimitiveCount === 0 || source.skinnedNodeCount === 0)) {
    warnings.push("Source GLB contains a skeleton definition but is missing paired joint/weight attributes or skinned mesh-node bindings. The skeleton alone cannot bend the character.");
  } else if (source && source.skinCount === 0) {
    warnings.push("The imported GLB itself contains zero glTF skin definitions, regardless of what its original rigging editor displayed. Check that a rigged GLB was exported, not the static model.");
  }
  if (source?.unpairedSkinAttributeCount) warnings.push(
    source.unpairedSkinAttributeCount + " GLB primitive(s) have incomplete JOINTS_0/WEIGHTS_0 pairs."
  );
  if (!skinnedMeshes) warnings.push("No skinned meshes in the imported GLB. Static characters cannot bend.");
  if (unweightedSkinnedMeshes) warnings.push(
    String(unweightedSkinnedMeshes) + " skinned mesh(es) lack usable joint or weight data."
  );
  if (unboundBones.length) warnings.push(
    String(unboundBones.length) + " named bones are not bound to weighted meshes; names alone cannot animate geometry."
  );
  if (clips.length === 0) warnings.push("No embedded animation clips. PriscillA can use procedural motions where joints are available.");
  if (separateWingMeshes.left && separateWingMeshes.right && !fingerprint.readyForWingMotion) {
    warnings.push("Separate left/right wing objects found; hinge animation may work without weighted wing bones.");
  }
  return {
    fingerprint, exporter, source,
    skinnedMeshes, unweightedSkinnedMeshes, meshCount,
    totalBoneObjects: looseBones.size,
    weightedBoneCount: skinnedBones.size, bones, unboundBones,
    clipNames: clips.map(clip => clip.name || "(unnamed clip)"),
    clipTrackCounts: clips.map(clip => clip.tracks.length),
    separateWingMeshes, warnings,
  };
}

/** Plain text so a rig issue can be copied into a GitHub report or ChatGPT. */
export function formatEdenRigReport(report: EdenRigReport): string {
  const f = report.fingerprint;
  return [
    "PriscillA AI ArtisT - imported GLB rig inspection",
    "Rig naming family: " + f.family + " (not proof of origin)",
    "DAZ/Genesis generation: " + f.generation,
    "GLB exporter: " + (report.exporter ?? "not recorded") + " (exporter does not prove character origin)",
    "Raw GLB skins: " + (report.source?.skinCount ?? "unreadable"),
    "Raw GLB referenced joints: " + (report.source?.jointCount ?? "unreadable"),
    "Raw GLB skinned mesh nodes: " + (report.source?.skinnedNodeCount ?? "unreadable"),
    "Raw GLB primitives with JOINTS_0 and WEIGHTS_0: " + (report.source?.weightedPrimitiveCount ?? "unreadable"),
    "Raw GLB mesh primitives: " + (report.source?.meshPrimitiveCount ?? "unreadable"),
    "Raw GLB animation count: " + (report.source?.animationCount ?? "unreadable"),
    "Meshes: " + report.meshCount,
    "Skinned meshes: " + report.skinnedMeshes,
    "Bones bound to weighted meshes: " + report.weightedBoneCount,
    "Other bone objects: " + report.unboundBones.length,
    "Embedded animation clips: " + report.clipNames.length,
    "Body movement: " + (f.readyForBodyMotion ? "joints recognized" : "missing joints"),
    "Kneeling: " + (f.readyForKneeling ? "required joints recognized" : "required joints missing"),
    "Wing skeleton: " + (f.readyForWingMotion ? "wing roots recognized" : "not found"),
    "Separate left/right wing meshes: " + report.separateWingMeshes.left + "/" + report.separateWingMeshes.right,
    "Recognized roles: " + (f.recognized.join(", ") || "none"),
    "Missing roles: " + (f.missing.join(", ") || "none"),
    "Weighted bone names:\n" + (report.bones.join("\n") || "(none)"),
    "Unbound bone names:\n" + (report.unboundBones.join("\n") || "(none)"),
    "Animation clips:\n" + (report.clipNames.map((name, i) => name + " (" + report.clipTrackCounts[i] + " tracks)").join("\n") || "(none)"),
    "Warnings:\n" + (report.warnings.join("\n") || "(none)"),
    "Recommendation: " + f.recommendation,
  ].join("\n");
}
