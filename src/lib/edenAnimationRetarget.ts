import * as THREE from "three";
import { identifyEdenBone, normalizeEdenBoneName } from "./edenRig.ts";

type RestPose = { local: THREE.Quaternion; world: THREE.Quaternion };
const capturedRests = new WeakMap<THREE.Bone, RestPose>();

/** Record the true imported rest pose before playback can change joint rotations. */
export function captureEdenRigRestPose(character: THREE.Object3D): void {
  character.updateWorldMatrix(true, true);
  character.traverse(object => {
    const bone = object as THREE.Bone;
    if (!bone.isBone) return;
    capturedRests.set(bone, {
      local: bone.quaternion.clone(),
      world: bone.getWorldQuaternion(new THREE.Quaternion()),
    });
  });
}

/**
 * Re-target rotation tracks from an animation-only GLB to PriscillA's current rig.
 * Preserve destination bone rest orientations instead of copying source
 * skeleton poses, which would distort characters from different riggers.
 */
export function retargetEdenClips(
  source: THREE.Object3D,
  target: THREE.Object3D,
  clips: readonly THREE.AnimationClip[],
): THREE.AnimationClip[] {
  const sourceBones: THREE.Bone[] = [];
  const targetBones: THREE.Bone[] = [];
  source.traverse(object => { if ((object as THREE.Bone).isBone) sourceBones.push(object as THREE.Bone); });
  target.traverse(object => { if ((object as THREE.Bone).isBone) targetBones.push(object as THREE.Bone); });
  if (!targetBones.length) return [];
  // The original bind-pose axes may differ between riggers. Refresh both
  // hierarchies before capturing their world-space rest orientations.
  source.updateWorldMatrix(true, true);
  target.updateWorldMatrix(true, true);
  const boundTargetBones = new Set<THREE.Bone>();
  let hasSkinnedMeshes = false;
  target.traverse(object => {
    const mesh = object as THREE.SkinnedMesh;
    if (!mesh.isSkinnedMesh) return;
    hasSkinnedMeshes = true;
    if (mesh.geometry?.getAttribute("skinIndex") && mesh.geometry?.getAttribute("skinWeight")) {
      mesh.skeleton?.bones.forEach(bone => boundTargetBones.add(bone));
    }
  });
  if (hasSkinnedMeshes && !boundTargetBones.size) return [];

  // When a file contains decorative/helper bones, only select joints that
  // genuinely drive the visible skinned character.
  const playableTargetBones = hasSkinnedMeshes
    ? targetBones.filter(bone => boundTargetBones.has(bone))
    : targetBones;
  const exact = new Map(playableTargetBones.map(bone => [bone.name, bone]));
  const normalized = new Map(playableTargetBones.map(bone => [normalizeEdenBoneName(bone.name), bone]));
  const roleMap = new Map<string, THREE.Bone>();
  for (const bone of playableTargetBones) {
    const role = identifyEdenBone(bone.name);
    if (role && !roleMap.has(role)) roleMap.set(role, bone);
  }
  const sourceByName = new Map(sourceBones.map(bone => [bone.name, bone]));
  // GLTFLoader is allowed to key an animation track by node UUID when
  // a Sketchfab, Rig Bake, or packed motion source has unnamed joints.
  const sourceByUUID = new Map(sourceBones.map(bone => [bone.uuid, bone]));
  const sourceNormalized = new Map(sourceBones.map(bone => [normalizeEdenBoneName(bone.name), bone]));
  const sourceRoles = new Map<string, THREE.Bone>();
  for (const bone of sourceBones) {
    const role = identifyEdenBone(bone.name);
    if (role && !sourceRoles.has(role)) sourceRoles.set(role, bone);
  }

  const result: THREE.AnimationClip[] = [];
  for (const clip of clips) {
    const rewritten: THREE.KeyframeTrack[] = [];
    const used = new Set<string>();
    for (const track of clip.tracks) {
      // Import only pose rotations. Source root translations would make PriscillA
      // slide, hover or teleport when the imported skeleton uses other units.
      const match = /^(.*)\.quaternion$/.exec(track.name);
      if (!match || !(track instanceof THREE.QuaternionKeyframeTrack)) continue;
      const trackNode = /\.bones\[([^\]]+)\]/.exec(match[1])?.[1]
        ?? match[1].split(/[|/:]/).pop() ?? match[1];
      const trackedBone = sourceByUUID.get(trackNode)
        ?? sourceByName.get(trackNode)
        ?? sourceNormalized.get(normalizeEdenBoneName(trackNode));
      const sourceName = trackedBone?.name || trackNode;
      const role = identifyEdenBone(sourceName);
      const destination = exact.get(sourceName)
        ?? normalized.get(normalizeEdenBoneName(sourceName))
        ?? (role ? roleMap.get(role) : undefined);
      if (!destination || used.has(destination.uuid)) continue;
      // Named helper joints without skin weights cannot animate the figure.
      if (hasSkinnedMeshes && !boundTargetBones.has(destination)) continue;
      const original = trackedBone
        ?? sourceByName.get(sourceName)
        ?? sourceNormalized.get(normalizeEdenBoneName(sourceName))
        ?? (role ? sourceRoles.get(role) : undefined);
      if (!original) continue; // No source bind pose: unsafe to transfer.
      used.add(destination.uuid);
      const values = new Float32Array(track.values.length);
      const sourceRestInverse = original.quaternion.clone().invert();
      const destinationRest = capturedRests.get(destination)?.local.clone() ?? destination.quaternion.clone();
      // A source's local X axis need not be a target joint's local X axis.
      // Conjugate motion into the destination's bind-pose basis instead of
      // directly transferring a rotation delta across incompatible rigs.
      const sourceWorldRest = original.getWorldQuaternion(new THREE.Quaternion());
      const targetWorldRest = capturedRests.get(destination)?.world.clone()
        ?? destination.getWorldQuaternion(new THREE.Quaternion());
      const sourceToTarget = targetWorldRest.clone().invert().multiply(sourceWorldRest).normalize();
      const targetToSource = sourceToTarget.clone().invert();
      const sample = new THREE.Quaternion();
      const delta = new THREE.Quaternion();
      for (let i = 0; i < track.values.length; i += 4) {
        sample.fromArray(track.values,i).normalize();
        delta.copy(sourceRestInverse).multiply(sample).normalize();
        // Keep the exact captured destination bind pose for rest keys. This
        // avoids introducing a tiny basis-rounding offset into the first frame.
        if (delta.angleTo(new THREE.Quaternion()) < 1e-6) {
          sample.copy(destinationRest);
        } else {
          sample.copy(destinationRest).multiply(sourceToTarget)
            .multiply(delta).multiply(targetToSource).normalize();
        }
        sample.toArray(values,i);
      }
      rewritten.push(new THREE.QuaternionKeyframeTrack(
        destination.uuid + ".quaternion", Array.from(track.times), values,
        track.getInterpolation(),
      ));
    }
    if (rewritten.length) result.push(new THREE.AnimationClip(clip.name || "Imported motion", clip.duration, rewritten));
  }
  return result;
}
