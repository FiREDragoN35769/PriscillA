import * as THREE from "three";
import { edenRigCapabilities, mapEdenBones, type EdenBoneRole } from "./edenRig";
import { createRigidWingPivots, disposeRigidWingPivots, type WingPivot, type WingSide } from "./edenWings";
import { stepForward, walkingGait } from "./edenLocomotion";
import { clipDrivesBone } from "./edenAnimationTracks";
import { blendEdenPosture, getEdenPosture, type EdenPosture, type PosturePose, type PostureJoint } from "./edenPostures";
import { blendGardenJoints, cloneJoints, relaxedStandJoints, type GardenJointOffsets, type GardenPose } from "./gardenPoseLibrary";

export type EdeNAction = "idle" | "walk" | "fly" | "flap" | "fold" | "wave" | "arms" | "legs" | "dance" | "look" | "turn" | "kneel" | "crouch" | "sit" | "stand" | "talk" | "stop";

type BoneRest = { bone: THREE.Bone; rotation: THREE.Quaternion };

/**
 * PriscillA motion bridge: understands 22-joint body rigs exported by GardeN of PriscillA.
 * A weighted GLB with no pre-recorded animations can still bend at the joints.
 */
export class EdeNMotionController {
  private readonly actor: THREE.Object3D;
  private readonly model: THREE.Object3D;
  private mixer: THREE.AnimationMixer | null = null;
  private clips: THREE.AnimationClip[] = [];
  private safeIdleClips = new Map<string, THREE.AnimationClip>();
  private readonly joints: BoneRest[] = [];
  private readonly named: Partial<Record<EdenBoneRole, THREE.Bone>>;
  private readonly wingPivots: Partial<Record<WingSide, WingPivot>>;
  private recordedWingTracks = false;
  private readonly rest = new THREE.Vector3();
  private walkTarget: THREE.Vector3 | null = null;
  private readonly initialRoll: number;
  private elapsed = 0;
  private remaining = 0;
  private active: EdeNAction = "idle";
  private proceduralYaw = 0;
  private radiusLimit = 4; // ~12 ft at PriscillA's normalized scene scale.
  private manualHeight = 0;
  private currentClip: THREE.AnimationAction | null = null;
  private clipControlledBones = new Set<THREE.Bone>();
  private clipHold = false;
  private posture: EdenPosture = "stand";
  private postureBlend: PosturePose = getEdenPosture("stand");
  // Saved pose offsets (bone-local Euler angles). They start at rest and blend
  // toward the relaxed stand, so imported T-pose and A-pose arms come down.
  private poseBlend: GardenJointOffsets = {};
  private poseTarget: GardenJointOffsets = relaxedStandJoints();
  private poseLowerBlend = 0;
  private poseLowerTarget = 0;
  private poseResponse = 4.5;
  private poseHold = false;
  private seat: { x: number; z: number; yaw: number } | null = null;
  readonly capabilities: ReturnType<typeof edenRigCapabilities> & { skinned: boolean; armRigged: boolean; legRigged: boolean; postureRigged: boolean; waveRigged: boolean; wingMode: "bones" | "mesh" | "none" };

  constructor(actor: THREE.Object3D, model: THREE.Object3D, clips: THREE.AnimationClip[]) {
    this.actor = actor;
    this.model = model;
    this.rest.copy(actor.position);
    this.initialRoll = actor.rotation.z;
    // Only treat bones actually bound to skinned meshes as working limb joints.
    // A decorative named skeleton without vertex weights cannot bend her body.
    const boundBones = new Set<THREE.Bone>();
    model.traverse(node => {
      const skinnedMesh = node as THREE.SkinnedMesh;
      if (skinnedMesh.isSkinnedMesh && skinnedMesh.skeleton &&
          skinnedMesh.geometry?.getAttribute("skinIndex") &&
          skinnedMesh.geometry?.getAttribute("skinWeight")) {
        for (const bone of skinnedMesh.skeleton.bones) boundBones.add(bone);
      }
    });
    for (const bone of boundBones) this.joints.push({ bone, rotation: bone.quaternion.clone() });
    const skinned = boundBones.size > 0;
    this.named = mapEdenBones(this.joints.map(joint => joint.bone));
    const armRigged = Boolean(this.named.leftArm && this.named.rightArm);
    const legRigged = Boolean(this.named.leftLeg && this.named.rightLeg);
    const waveRigged = Boolean(this.named.rightArm);
    const postureRigged = Boolean(legRigged && this.named.hips && this.named.leftKnee && this.named.rightKnee);
    const boneWings = Boolean(this.named.leftWing && this.named.rightWing && skinned);
    this.wingPivots = boneWings ? {} : createRigidWingPivots(model);
    const meshWings = Boolean(this.wingPivots.left && this.wingPivots.right);
    const wingMode = boneWings ? "bones" : meshWings ? "mesh" : "none";
    this.capabilities = { ...edenRigCapabilities(this.joints.map(joint => joint.bone.name)), wings: boneWings || meshWings, wingMode, skinned, armRigged, legRigged, postureRigged, waveRigged };
    this.loadClips(clips);
    // Use a genuine recorded idle only if supplied; never invent body bouncing.
  }

  /** Replace motion library while keeping PriscillA's body and rig on screen. */
  loadClips(clips: readonly THREE.AnimationClip[]): number {
    this.currentClip?.stop();
    this.mixer?.stopAllAction();
    this.mixer?.uncacheRoot(this.model);
    this.clips = clips.filter(clip => clip.tracks.length > 0);
    this.safeIdleClips.clear();
    this.mixer = this.clips.length ? new THREE.AnimationMixer(this.model) : null;
    this.currentClip = null;
    this.clipControlledBones.clear();
    this.recordedWingTracks = false;
    this.clipHold = false;
    this.active = "idle";
    this.remaining = 0;
    this.chooseClip("idle");
    return this.clips.length;
  }

  availableClips(): readonly string[] { return this.clips.map(clip => clip.name); }

  private chooseClip(action: EdeNAction, clipName?: string) {
    if (action === "stop") {
      this.mixer?.stopAllAction();
      this.currentClip = null;
      this.recordedWingTracks = false;
      this.clipControlledBones.clear();
      this.clipHold = false;
      return;
    }
    if (!this.mixer || !this.clips.length) { this.clipControlledBones.clear(); return; }
    const aliases = action === "idle" ? /idle|breath|rest|standstill|standing/i
      : action === "talk" ? /talk|speaking|speech|conversation|lip|viseme/i
      : action === "kneel" ? /kneel|kneeling/i : action === "crouch" ? /crouch|squat/i
      : action === "sit" ? /sit|sitting/i : action === "stand" ? /stand|rise|getup/i
      : action === "wave" ? /wave|greet|reach/i : action === "arms" ? /arm|reach|raise/i
      : action === "legs" ? /leg|kick|step/i : action === "fold" ? /fold|tuck/i
      : action === "flap" ? /flap|wing/i : action === "fly" ? /fly|flap/i
      : action === "dance" ? /dance/i : action === "walk" ? /walk|stride/i
      : action === "turn" ? /turn|rotate/i : action === "look" ? /look/i
      : /idle|breath/i;
    const authored = this.clips.find(item => clipName ? item.name === clipName : aliases.test(item.name));
    if (!authored) {
      if (action === "talk") { this.chooseClip("idle"); return; }
      this.currentClip?.fadeOut(0.25);
      this.currentClip = null;
      this.recordedWingTracks = false;
      this.clipControlledBones.clear();
      return;
    }
    // A recorded idle may include root translations. Remove those only for
    // idle to prevent wobbling or floating; retain its real joint rotations.
    let clip = authored;
    if (action === "idle") {
      const cached = this.safeIdleClips.get(authored.uuid);
      if (cached) clip = cached;
      else {
        clip = new THREE.AnimationClip(
          authored.name, authored.duration,
          authored.tracks.filter(track => !/\.position$/.test(track.name)),
        );
        this.safeIdleClips.set(authored.uuid, clip);
      }
    }
    if (!clip.tracks.length) return;
    const next = this.mixer.clipAction(clip);
    this.clipControlledBones.clear();
    const tracks = clip.tracks.map(track => track.name);
    this.recordedWingTracks = tracks.some(track => /wing/i.test(track))
      || this.joints.some(joint => /wing/i.test(joint.bone.name)
        && clipDrivesBone(tracks, joint.bone.name, joint.bone.uuid));
    for (const joint of this.joints) {
      if (clipDrivesBone(tracks, joint.bone.name, joint.bone.uuid)) this.clipControlledBones.add(joint.bone);
    }
    if (next === this.currentClip) return;
    const repeating = ["idle", "talk", "walk", "dance", "fly", "flap"].includes(action);
    next.setLoop(repeating ? THREE.LoopRepeat : THREE.LoopOnce, repeating ? Infinity : 1);
    next.clampWhenFinished = !repeating;
    next.reset().fadeIn(0.3).play();
    this.currentClip?.fadeOut(0.3);
    this.currentClip = next;
  }

  /** Play an installed named clip from GardeN (or any imported pack) on this rig.
   * Keeps the clip playing while speech starts and returns to idle afterwards. */
  playRecordedClip(name: string): boolean {
    if (!this.capabilities.skinned || !this.mixer) return false;
    const clip = this.clips.find(item => item.name === name);
    if (!clip || !clip.tracks.length) return false;
    const label = name.split(" / ").pop() || name;
    const repeating = /idle|breath|rest|talk|speak|dance|walk|stride|run|fly|flap|loop/i.test(label);
    this.currentClip?.fadeOut(0.25);
    this.walkTarget = null;
    this.posture = "stand";
    this.poseHold = false;
    this.seat = null;
    this.setPoseTarget(relaxedStandJoints(), 0, 5);
    this.active = "idle";
    this.elapsed = 0;
    this.clipHold = true;
    this.remaining = repeating ? 0 : Math.max(0.2, clip.duration);
    const next = this.mixer.clipAction(clip);
    this.clipControlledBones.clear();
    const tracks = clip.tracks.map(track => track.name);
    this.recordedWingTracks = tracks.some(track => /wing/i.test(track))
      || this.joints.some(joint => /wing/i.test(joint.bone.name)
        && clipDrivesBone(tracks, joint.bone.name, joint.bone.uuid));
    for (const joint of this.joints) {
      if (clipDrivesBone(tracks, joint.bone.name, joint.bone.uuid)) this.clipControlledBones.add(joint.bone);
    }
    next.reset();
    next.setLoop(repeating ? THREE.LoopRepeat : THREE.LoopOnce, repeating ? Infinity : 1);
    next.clampWhenFinished = !repeating;
    next.fadeIn(0.25).play();
    this.currentClip = next;
    return true;
  }

  hasRecordedAction(action: EdeNAction): boolean {
    const pattern = action === "wave" ? /wave|greet|reach/i
      : action === "walk" ? /walk|stride/i
      : action === "dance" ? /dance/i
      : action === "fly" ? /fly|flap/i
      : action === "flap" ? /flap|wing/i
      : action === "kneel" ? /kneel|kneeling/i
      : action === "crouch" ? /crouch|squat/i
      : action === "sit" ? /sit|sitting/i
      : action === "stand" ? /stand|rise|getup/i
      : null;
    return Boolean(pattern && this.clips.some(clip => pattern.test(clip.name)));
  }

  /** Approximate 3D-scene feet; this is not GPS tracking. */
  setRadiusFeet(feet: number | null): void {
    this.radiusLimit = feet === null ? Infinity : Math.max(3, Math.min(100, feet)) / 3;
    this.limitToRadius();
  }

  private limitToRadius(): void {
    const dx = this.actor.position.x - this.rest.x;
    const dy = this.manualHeight;
    const dz = this.actor.position.z - this.rest.z;
    const distance = Math.hypot(dx, dy, dz);
    if (distance > this.radiusLimit) {
      const scale = this.radiusLimit / distance;
      this.actor.position.x = this.rest.x + dx * scale;
      this.actor.position.z = this.rest.z + dz * scale;
      this.manualHeight *= scale;
    }
  }

  /** Changes PriscillA's position, rather than orbiting the camera. */
  move(direction: "forward" | "backward" | "left" | "right" | "up" | "down"): void {
    const step = 0.2;
    this.seat = null;
    const yaw = this.actor.rotation.y;
    if (direction === "forward") {
      this.actor.position.x += Math.sin(yaw) * step;
      this.actor.position.z += Math.cos(yaw) * step;
    } else if (direction === "backward") {
      this.actor.position.x -= Math.sin(yaw) * step;
      this.actor.position.z -= Math.cos(yaw) * step;
    } else if (direction === "left") {
      this.actor.position.x -= Math.cos(yaw) * step;
      this.actor.position.z += Math.sin(yaw) * step;
    } else if (direction === "right") {
      this.actor.position.x += Math.cos(yaw) * step;
      this.actor.position.z -= Math.sin(yaw) * step;
    } else if (direction === "up") this.manualHeight += step;
    else if (direction === "down") this.manualHeight = Math.max(0, this.manualHeight - step);
    this.limitToRadius();
  }

  /** Walk toward the visible 3D camera when the person asks PriscillA to come closer. */
  setWalkTarget(target: THREE.Vector3 | null): void {
    this.walkTarget = target?.clone() ?? null;
    if (this.walkTarget && this.active === "walk") {
      const dx = this.walkTarget.x - this.actor.position.x;
      const dz = this.walkTarget.z - this.actor.position.z;
      if (Math.hypot(dx, dz) > 1.25) {
        this.actor.rotation.y = Math.atan2(dx, dz);
        this.remaining = Math.max(this.remaining, 10);
      }
    }
  }

  returnHome(): void {
    this.manualHeight = 0;
    this.actor.position.x = this.rest.x;
    this.actor.position.z = this.rest.z;
  }

  play(action: EdeNAction): boolean {
    // Clip names are not proof of a functioning body rig. Root animation alone
    // must never be reported as a successful walk, wave, kneel or dance.
    const requiresBodyRig: readonly EdeNAction[] =
      ["walk", "legs", "wave", "arms", "dance", "kneel", "crouch", "sit", "stand"];
    if (requiresBodyRig.includes(action) && !this.capabilities.skinned) return false;
    if (action === "look" && !this.named.head) return false;
    const targetPosture: EdenPosture | null =
      action === "kneel" || action === "crouch" || action === "sit" || action === "stand" ? action : null;
    if (targetPosture && targetPosture !== "stand" &&
      !this.capabilities.postureRigged && !this.hasRecordedAction(action)) return false;
    if ((action === "fly" || action === "flap" || action === "fold") && !this.capabilities.wings) return false;
    if ((action === "walk" || action === "legs") && !this.capabilities.legRigged) return false;
    if ((action === "wave" || action === "arms") && !this.capabilities.armRigged) return false;
    if (action === "dance" && !(this.capabilities.armRigged && this.capabilities.legRigged)) return false;
    // Speech start and end-of-speech idle must not cancel a running body action
    // or an installed named clip that is still playing.
    if ((action === "talk" || action === "idle") && (this.poseHold || (this.active !== "idle" && this.active !== "talk") || this.clipHold)) return true;
    this.clipHold = false;
    this.poseHold = false;
    this.seat = null;
    if (action !== "walk") this.walkTarget = null;
    // Procedural arm actions expect the rest arms; other actions use relaxed arms.
    if (["wave", "arms", "dance", "fly", "flap", "fold"].includes(action)) this.setPoseTarget({}, 0, 5);
    else this.setPoseTarget(relaxedStandJoints(), 0, 4.5);
    if (targetPosture) this.posture = targetPosture;
    if (["walk", "fly", "dance", "legs"].includes(action)) this.posture = "stand";
    // Keep kneeling/sitting after the transition; a subsequent "stand" reverses it.
    this.active = targetPosture !== null || action === "stop" ? "idle" : action;
    this.elapsed = 0;
    this.remaining = targetPosture !== null || action === "stop" || action === "idle" || action === "talk" ? 0
      : action === "fly" ? 5 : action === "walk" ? 4 : action === "arms" || action === "legs" ? 3.5 : 2.5;
    this.chooseClip(targetPosture || this.active);
    return true;
  }

  private setPoseTarget(joints: GardenJointOffsets, lower = 0, response = 4.5): void {
    this.poseTarget = cloneJoints(joints);
    this.poseLowerTarget = Math.max(0, Math.min(0.9, Number.isFinite(lower) ? lower : 0));
    this.poseResponse = response;
  }

  /** Hold a saved pose. Only joint rotations change; the mesh never deforms. */
  applyGardenPose(pose: GardenPose): boolean {
    if (!this.capabilities.skinned) return false;
    const joints = cloneJoints(pose.joints);
    if (!Object.keys(joints).length && pose.lower <= 0) return false;
    const usesLegs = Object.keys(joints).some(role => /^left|^right/.test(role) && /(Leg|Knee|Foot)/.test(role));
    if (usesLegs && !this.capabilities.legRigged) return false;
    this.clipHold = false;
    this.active = "idle";
    this.remaining = 0;
    this.walkTarget = null;
    this.seat = null;
    this.elapsed = 0;
    this.currentClip?.stop();
    this.currentClip = null;
    this.mixer?.stopAllAction();
    this.clipControlledBones.clear();
    this.recordedWingTracks = false;
    this.posture = "stand";
    this.postureBlend = getEdenPosture("stand");
    this.poseHold = true;
    this.setPoseTarget(joints, pose.lower, 5);
    return true;
  }

  /** Apply a limb drag immediately while the owner moves a limb on the stage. */
  previewGardenPose(joints: GardenJointOffsets, lower = 0): void {
    this.poseHold = true;
    this.setPoseTarget(joints, lower, 14);
  }

  /** Leave a held pose and return to the relaxed stand. */
  releaseGardenPose(): void {
    this.poseHold = false;
    this.setPoseTarget(relaxedStandJoints(), 0, 4.5);
  }

  /** Move smoothly to a piece of furniture and hold the sit pose there. */
  sitAt(target: { x: number; z: number; yaw: number }, pose: GardenPose): boolean {
    const accepted = this.applyGardenPose(pose);
    if (!accepted) return false;
    this.seat = { x: target.x, z: target.z, yaw: target.yaw };
    return true;
  }

  /** Turn the body toward a point in the scene, such as the owner's body scan. */
  faceToward(x: number, z: number): void {
    const dx = x - this.actor.position.x;
    const dz = z - this.actor.position.z;
    if (Math.hypot(dx, dz) < 0.001) return;
    this.proceduralYaw = 0;
    this.actor.rotation.y = Math.atan2(dx, dz);
    this.seat = null;
  }

  /** Walk to a floor point chosen in VR or by tapping the stage floor. */
  goTo(x: number, z: number): boolean {
    const dx = x - this.actor.position.x;
    const dz = z - this.actor.position.z;
    const distance = Math.hypot(dx, dz);
    if (distance < 0.05) return false;
    this.poseHold = false;
    this.seat = null;
    this.actor.rotation.y = Math.atan2(dx, dz);
    this.proceduralYaw = 0;
    if (this.capabilities.legRigged) {
      this.walkTarget = new THREE.Vector3(x, 0, z);
      return this.play("walk");
    }
    const step = Math.min(1, Math.max(0.1, this.radiusLimit) / distance);
    this.actor.position.x += dx * step;
    this.actor.position.z += dz * step;
    return true;
  }

  private rotate(role: EdenBoneRole, axis: "x" | "y" | "z", amount: number) {
    const bone = this.named[role];
    if (!bone || this.clipControlledBones.has(bone)) return;
    if (axis === "x") bone.rotateX(amount);
    else if (axis === "y") bone.rotateY(amount);
    else bone.rotateZ(amount);
  }

  /** Help a static keyed walk clip: a tracked knee can be held perfectly straight.
   * Only add procedural flex when its recorded rotation is effectively at rest.
   */
  private bendWalkingKnee(role: "leftKnee" | "rightKnee", angle: number) {
    const bone = this.named[role];
    if (!bone || angle <= 0) return;
    if (!this.clipControlledBones.has(bone)) {
      bone.rotateX(angle);
      return;
    }
    const rest = this.joints.find(joint => joint.bone === bone)?.rotation;
    if (rest && rest.angleTo(bone.quaternion) < 0.16) bone.rotateX(angle);
  }

  update(delta: number) {
    const dt = Math.min(0.08, Math.max(0, delta));
    this.elapsed += dt;
    if (this.remaining > 0) {
      this.remaining -= dt;
      if (this.remaining <= 0) { this.active = "idle"; this.clipHold = false; this.chooseClip("idle"); }
    }
    this.mixer?.update(dt);

    const t = this.elapsed;
    const walking = this.active === "walk";
    const flying = this.active === "fly";
    const flapping = this.active === "flap";
    const folding = this.active === "fold";
    const dancing = this.active === "dance";
    const waving = this.active === "wave";
    const movingArms = this.active === "arms";
    const movingLegs = this.active === "legs";
    const turning = this.active === "turn";
    const looking = this.active === "look";
    const swing = Math.sin(t * (walking ? 7 : dancing || movingLegs ? 5 : 2));
    const gait = walking ? walkingGait(t * 7) : null;
    this.postureBlend = blendEdenPosture(this.postureBlend, getEdenPosture(this.posture), dt);
    this.poseBlend = blendGardenJoints(this.poseBlend, this.poseTarget, dt, this.poseResponse);
    this.poseLowerBlend += (this.poseLowerTarget - this.poseLowerBlend) * (1 - Math.exp(-dt * this.poseResponse));
    if (Math.abs(this.poseLowerBlend) < 0.0002) this.poseLowerBlend = 0;
    const lowered = this.postureBlend.lower + this.poseLowerBlend;
    // Stay grounded in idle and walking. Only an explicit fly action lifts her.
    const vertical = flying ? 0.32 + Math.sin(t * 5) * 0.07 : 0;
    this.actor.position.y += (this.rest.y + this.manualHeight + vertical - lowered - this.actor.position.y) * Math.min(1, dt * 7);
    if (walking) {
      // +Z is forward for GardeN-exported humanoids. Follow her actual facing
      // direction rather than sliding across X while looking straight ahead.
      const next = stepForward(
        { x: this.actor.position.x, z: this.actor.position.z },
        { x: this.rest.x, z: this.rest.z },
        this.actor.rotation.y,
        dt * 0.50,
        this.radiusLimit,
      );
      this.actor.position.x = next.x;
      this.actor.position.z = next.z;
      if (this.walkTarget && Math.hypot(
        this.walkTarget.x - this.actor.position.x,
        this.walkTarget.z - this.actor.position.z,
      ) <= 1.25) {
        this.active = "idle";
        this.remaining = 0;
        this.walkTarget = null;
        this.chooseClip("idle");
      }
    }
    // Stay at the destination when walking ends: no backward sliding in idle.
    this.actor.rotation.z = this.initialRoll + (
      dancing ? Math.sin(t * 3.7) * 0.08 : flying ? Math.sin(t * 2.6) * 0.02 : 0
    );
    const targetYaw = turning ? Math.sin(Math.min(t / 2.5, 1) * Math.PI) * 0.9
      : looking ? Math.sin(t * 2.3) * 0.15 : 0;
    // Preserve user-controlled rotation between animation frames.
    this.actor.rotation.y += targetYaw - this.proceduralYaw;
    this.proceduralYaw = targetYaw;
    if (this.seat) {
      const k = Math.min(1, dt * 4);
      this.actor.position.x += (this.seat.x - this.actor.position.x) * k;
      this.actor.position.z += (this.seat.z - this.actor.position.z) * k;
      let yawDelta = this.seat.yaw - this.actor.rotation.y;
      yawDelta = Math.atan2(Math.sin(yawDelta), Math.cos(yawDelta));
      this.actor.rotation.y += yawDelta * k;
    }

    const wingAngle = folding ? -0.48 : flying || flapping ? Math.sin(t * 7) * 0.32 : 0;
    if (!this.recordedWingTracks) {
      for (const side of ["left", "right"] as const) {
        const wing = this.wingPivots[side];
        if (!wing) continue;
        wing.pivot.quaternion.copy(wing.rest);
        wing.pivot.rotateZ((side === "left" ? 1 : -1) * wingAngle);
      }
    }
    // A clip may animate only the torso, leaving all limbs frozen. Preserve the
    // bones with actual tracks, and procedurally pose all remaining skinned bones.
    // Reset to their imported rest pose each frame to avoid accumulating distortion.
    for (const joint of this.joints) {
      if (!this.clipControlledBones.has(joint.bone)) joint.bone.quaternion.copy(joint.rotation);
    }
    // Never manipulate the imported rest pose while idle. Only look or dance
    // requests may add these small secondary motions.
    if (looking) this.rotate("head", "y", Math.sin(t * 2) * 0.22);
    if (dancing) this.rotate("spine", "z", Math.sin(t * 1.5) * 0.012);
    // Apply the standing-to-floor pose after restoring rest rotations, preserving
    // existing texture, mesh, and skeleton data. Joints animated by authored clips
    // are left alone instead of being double-rotated.
    const postureJoints: readonly PostureJoint[] = [
      "hips", "spine", "leftLeg", "rightLeg", "leftKnee", "rightKnee",
      "leftFoot", "rightFoot", "leftArm", "rightArm",
    ];
    for (const role of postureJoints) {
      const radians = this.postureBlend.joints[role] ?? 0;
      if (Math.abs(radians) > 0.00001) this.rotate(role, "x", radians);
    }
    // Saved pose offsets only rotate joints. They blend out smoothly when an
    // animation or procedural action takes over.
    for (const role of Object.keys(this.poseBlend)) {
      const [x, y, z] = this.poseBlend[role];
      const boneRole = role as EdenBoneRole;
      if (Math.abs(x) > 0.00001) this.rotate(boneRole, "x", x);
      if (Math.abs(y) > 0.00001) this.rotate(boneRole, "y", y);
      if (Math.abs(z) > 0.00001) this.rotate(boneRole, "z", z);
    }
    // No automatic idle gestures. Preserve the GLB's original pose.
    if (walking || dancing || movingLegs) {
      const amount = movingLegs ? 0.52 : dancing ? 0.35 : 0.42;
      this.rotate("leftLeg", "x", gait?.leftHip ?? swing * amount);
      this.rotate("rightLeg", "x", gait?.rightHip ?? -swing * amount);
      if (gait) {
        // Treat authored walk clips that hold the shins straight as incomplete,
        // but preserve clips which already bend the knees themselves.
        this.bendWalkingKnee("leftKnee", gait.leftKnee);
        this.bendWalkingKnee("rightKnee", gait.rightKnee);
        this.rotate("leftFoot", "x", gait.leftAnkle);
        this.rotate("rightFoot", "x", gait.rightAnkle);
      } else {
        this.rotate("leftKnee", "x", Math.max(0, -swing) * 0.28);
        this.rotate("rightKnee", "x", Math.max(0, swing) * 0.28);
      }
      if (!movingLegs) {
        this.rotate("leftArm", "x", -swing * 0.28);
        this.rotate("rightArm", "x", swing * 0.28);
      }
    }
    if (movingArms) {
      this.rotate("leftArm", "z", 0.42 + Math.sin(t * 5) * 0.22);
      this.rotate("rightArm", "z", -0.42 - Math.sin(t * 5) * 0.22);
      this.rotate("leftForeArm", "x", -0.22 + Math.sin(t * 4) * 0.12);
      this.rotate("rightForeArm", "x", -0.22 + Math.sin(t * 4) * 0.12);
    }
    if (waving) {
      this.rotate("rightArm", "z", -0.75);
      this.rotate("rightArm", "x", Math.sin(t * 10) * 0.2);
      this.rotate("rightForeArm", "x", -0.35 + Math.sin(t * 8) * 0.2);
    }
    if (flying || flapping || folding) {
      this.rotate("leftWing", "z", wingAngle);
      this.rotate("rightWing", "z", -wingAngle);
      const wingBend = folding ? 0.48 : Math.sin(t * 7 + 0.65) * 0.15;
      this.rotate("leftWingMid", "z", wingBend);
      this.rotate("rightWingMid", "z", -wingBend);
      if (flying) {
        this.rotate("leftArm", "z", 0.12);
        this.rotate("rightArm", "z", -0.12);
      }
    }
  }

  dispose() {
    this.currentClip?.stop();
    this.mixer?.stopAllAction();
    this.mixer?.uncacheRoot(this.model);
    disposeRigidWingPivots(this.wingPivots);
  }
}
