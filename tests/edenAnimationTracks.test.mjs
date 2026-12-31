import test from "node:test";
import assert from "node:assert/strict";
import { clipDrivesBone } from "../src/lib/edenAnimationTracks.ts";

test("idle torso animation cannot lock unanimated arms and legs", () => {
  const tracks = ["Hips.position", "Spine.quaternion", "Head.quaternion"];
  assert.equal(clipDrivesBone(tracks, "Spine", "uuid-spine"), true);
  assert.equal(clipDrivesBone(tracks, "LeftUpperArm", "uuid-arm"), false);
  assert.equal(clipDrivesBone(tracks, "RightUpLeg", "uuid-leg"), false);
});

test("genuine limb clips retain authored animation rather than procedural overwrites", () => {
  assert.equal(clipDrivesBone(["LeftUpperArm.quaternion"], "LeftUpperArm", "armUUID"), true);
  assert.equal(clipDrivesBone(["Armature/RightUpLeg.quaternion"], "RightUpLeg", "legUUID"), true);
  assert.equal(clipDrivesBone(["Character.bones[LeftUpLeg].quaternion"], "LeftUpLeg", "legUUID"), true);
  assert.equal(clipDrivesBone(["37ac.uuid.rotation"], "RightUpperArm", "37ac.uuid"), true);
});

test("similarly named limbs do not falsely match each other's clips", () => {
  assert.equal(clipDrivesBone(["RightUpperArmature.quaternion"], "RightUpperArm", "id"), false);
  assert.equal(clipDrivesBone(["LeftUpLeg.quaternion"], "RightUpLeg", "id"), false);
});
