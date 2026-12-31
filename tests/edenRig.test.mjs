import test from "node:test";
import assert from "node:assert/strict";
import { edenRigCapabilities, identifyEdenBone, mapEdenBones } from "../src/lib/edenRig.ts";

const gardenSkeleton = [
  "Root", "Hips", "Spine", "Chest", "Neck", "Head",
  "LeftShoulder", "LeftUpperArm", "LeftForeArm", "LeftHand",
  "RightShoulder", "RightUpperArm", "RightForeArm", "RightHand",
  "LeftUpLeg", "LeftLeg", "LeftFoot", "LeftToeBase",
  "RightUpLeg", "RightLeg", "RightFoot", "RightToeBase",
];

test("GardeN of PriscillA 22-joint humanoid exports map to moving joints", () => {
  const mapped = mapEdenBones(gardenSkeleton.map(name => ({ name })));
  assert.equal(mapped.leftArm?.name, "LeftUpperArm");
  assert.equal(mapped.rightArm?.name, "RightUpperArm");
  assert.equal(mapped.leftLeg?.name, "LeftUpLeg");
  assert.equal(mapped.rightLeg?.name, "RightUpLeg");
  assert.equal(mapped.leftKnee?.name, "LeftLeg");
  assert.equal(mapped.rightKnee?.name, "RightLeg");
  assert.equal(mapped.leftForeArm?.name, "LeftForeArm");
  assert.equal(mapped.rightForeArm?.name, "RightForeArm");
  assert.equal(mapped.head?.name, "Head");
  assert.deepEqual(edenRigCapabilities(gardenSkeleton), {
    humanoid: true, wings: false, boneCount: 22,
  });
});

test("accept namespace and numbered rig variations", () => {
  assert.equal(identifyEdenBone("mixamorig:LeftUpLeg"), "leftLeg");
  assert.equal(identifyEdenBone("Armature|RightUpperArm.001"), "rightArm");
  assert.equal(identifyEdenBone("SinLeftWingRoot"), "leftWing");
  assert.equal(identifyEdenBone("SINRightWingRoot"), "rightWing");
  assert.equal(identifyEdenBone("LeftWing01"), "leftWingMid");
  assert.equal(identifyEdenBone("RightWing01"), "rightWingMid");
  assert.equal(identifyEdenBone("LeftWingTip"), "leftWingTip");
  assert.equal(identifyEdenBone("unrelatedProp"), null);
});

test("recognizes DAZ Genesis weighted limb naming when exported from a source model", () => {
  const dazRig = ["hip", "abdomenLower", "head", "lShldrBend", "rShldrBend",
    "lForearmBend", "rForearmBend", "lThighBend", "rThighBend", "lShin", "rShin"];
  const mapped = mapEdenBones(dazRig.map(name => ({ name })));
  assert.equal(mapped.hips?.name, "hip");
  assert.equal(mapped.leftArm?.name, "lShldrBend");
  assert.equal(mapped.rightArm?.name, "rShldrBend");
  assert.equal(mapped.leftLeg?.name, "lThighBend");
  assert.equal(mapped.rightLeg?.name, "rThighBend");
  assert.equal(mapped.leftKnee?.name, "lShin");
  assert.equal(mapped.rightKnee?.name, "rShin");
  assert.equal(edenRigCapabilities(dazRig).humanoid, true);
});

test("flag missing weighted body or separate wings without pretending they're rigged", () => {
  assert.deepEqual(edenRigCapabilities([]), { humanoid: false, wings: false, boneCount: 0 });
  assert.equal(edenRigCapabilities(["LeftWingRoot", "RightWingRoot"]).wings, true);
  assert.equal(edenRigCapabilities(["LeftWingRoot", "RightWingRoot"]).humanoid, false);
});

test("Recognizes alternate knee names so imported rigs can flex in walking", () => {
  for (const [name, expected] of [
    ["LeftKnee", "leftKnee"], ["RightKnee", "rightKnee"],
    ["lShinBend", "leftKnee"], ["rShinBend", "rightKnee"],
    ["mixamorig:LeftLeg", "leftKnee"], ["RightLeg", "rightKnee"],
  ]) {
    assert.equal(identifyEdenBone(name), expected);
  }
});
