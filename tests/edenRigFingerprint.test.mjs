import test from "node:test";
import assert from "node:assert/strict";
import { fingerprintEdenRig } from "../src/lib/edenRigFingerprint.ts";

const garden = [
  "Root", "Hips", "Spine", "Chest", "Head",
  "LeftShoulder", "LeftUpperArm", "LeftForeArm", "LeftHand",
  "RightShoulder", "RightUpperArm", "RightForeArm", "RightHand",
  "LeftUpLeg", "LeftLeg", "LeftFoot", "LeftToeBase",
  "RightUpLeg", "RightLeg", "RightFoot", "RightToeBase"
];

test("identifies GardeN skeleton by naming only, not proven origin", () => {
  const data = fingerprintEdenRig(garden, true);
  assert.equal(data.family, "Garden-style");
  assert.equal(data.readyForBodyMotion, true);
  assert.equal(data.readyForKneeling, true);
  assert.equal(data.readyForWingMotion, false);
  assert.deepEqual(data.missing, []);
  assert.match(data.provenance, /cannot be verified/);
  assert.match(data.generation, /Unknown/);
});

test("DAZ-style names indicate compatibility, not a known Genesis generation", () => {
  const names = ["hip", "lShldrBend", "rShldrBend", "lForearmBend", "rForearmBend",
    "lThighBend", "rThighBend", "lShin", "rShin"];
  const data = fingerprintEdenRig(names, true);
  assert.equal(data.family, "DAZ-style");
  assert.equal(data.readyForKneeling, true);
  assert.match(data.generation, /cannot be reliably determined/);
});

test("Mixamo naming is distinct from DAZ naming", () => {
  const names = ["mixamorig:Hips", "mixamorig:LeftArm", "mixamorig:RightArm",
    "mixamorig:LeftForeArm", "mixamorig:RightForeArm",
    "mixamorig:LeftUpLeg", "mixamorig:RightUpLeg",
    "mixamorig:LeftLeg", "mixamorig:RightLeg"];
  const data = fingerprintEdenRig(names, true);
  assert.equal(data.family, "Mixamo-style");
  assert.equal(data.readyForBodyMotion, true);
});

test("a loose named armature cannot be presented as usable skinning", () => {
  const data = fingerprintEdenRig([...garden, "LeftWingRoot", "RightWingRoot"], false);
  assert.equal(data.family, "No weighted skeleton");
  assert.equal(data.readyForBodyMotion, false);
  assert.equal(data.readyForWingMotion, false);
});

test("wing roots and missing left forearm are reported separately", () => {
  const data = fingerprintEdenRig([
    ...garden.filter(name => name !== "LeftForeArm"),
    "LeftWingRoot", "RightWingRoot"
  ], true);
  assert.equal(data.readyForWingMotion, true);
  assert.equal(data.readyForBodyMotion, false);
  assert.ok(data.missing.includes("leftForeArm"));
});
