import test from "node:test";
import assert from "node:assert/strict";
import { getEdenPosture, blendEdenPosture } from "../src/lib/edenPostures.ts";

test("kneeling bends both thighs and both knees and lowers the character", () => {
  const kneel = getEdenPosture("kneel");
  assert.ok(kneel.lower > 0.4);
  for (const joint of ["leftLeg", "rightLeg", "leftKnee", "rightKnee"]) {
    assert.ok(Math.abs(kneel.joints[joint]) > 0.2, joint);
  }
  assert.equal(kneel.joints.leftLeg, kneel.joints.rightLeg);
  assert.equal(kneel.joints.leftKnee, kneel.joints.rightKnee);
});

test("crouching and sitting use distinct lower-body poses", () => {
  const crouch = getEdenPosture("crouch");
  const sit = getEdenPosture("sit");
  assert.notEqual(crouch.joints.leftLeg, sit.joints.leftLeg);
  assert.ok(crouch.lower > 0 && sit.lower > 0);
});

test("standing reverses the pose and smoothly returns joints to rest", () => {
  const kneel = getEdenPosture("kneel");
  const stand = getEdenPosture("stand");
  assert.equal(stand.lower, 0);
  let current = kneel;
  for (let frame = 0; frame < 240; frame++) {
    current = blendEdenPosture(current, stand, 1 / 60);
  }
  assert.ok(current.lower < 0.000001);
  assert.ok(Math.abs(current.joints.leftKnee) < 0.000001);
  assert.ok(Math.abs(current.joints.rightLeg) < 0.000001);
});

test("poses never jump instantly when entering kneel", () => {
  const next = blendEdenPosture(getEdenPosture("stand"), getEdenPosture("kneel"), 1 / 60);
  assert.ok(next.lower > 0 && next.lower < getEdenPosture("kneel").lower);
  assert.ok(next.joints.leftKnee > 0 && next.joints.leftKnee < getEdenPosture("kneel").joints.leftKnee);
});
