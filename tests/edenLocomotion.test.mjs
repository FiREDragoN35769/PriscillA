import test from "node:test";
import assert from "node:assert/strict";
import { stepForward, walkingGait } from "../src/lib/edenLocomotion.ts";

const near = (a, b, message) => assert.ok(Math.abs(a - b) < 1e-8, message || `${a} != ${b}`);

test("PriscillA walks straight toward camera when facing forward, not sideways", () => {
  const next = stepForward({ x: 0, z: 0 }, { x: 0, z: 0 }, 0, 0.24);
  near(next.x, 0);
  near(next.z, 0.24);
});

test("PriscillA walks in her facing direction after she turns", () => {
  const origin = { x: 0, z: 0 };
  const right = stepForward(origin, origin, Math.PI / 2, 0.3);
  near(right.x, 0.3);
  near(right.z, 0);
  const back = stepForward(origin, origin, Math.PI, 0.3);
  near(back.x, 0);
  near(back.z, -0.3);
});

test("PriscillA stays inside stage bounds rather than disappearing", () => {
  const next = stepForward({ x: 0, z: 1.6 }, { x: 0, z: 0 }, 0, 0.7);
  near(next.x, 0);
  near(next.z, 1.65);
});

test("invalid steps never move PriscillA", () => {
  assert.deepEqual(stepForward({ x: 0, z: 1 }, { x: 0, z: 0 }, NaN, 0.3), { x: 0, z: 1 });
  assert.deepEqual(stepForward({ x: 0, z: 1 }, { x: 0, z: 0 }, 0, -1), { x: 0, z: 1 });
});

test("walking knees bend visibly and alternate each step", () => {
  const forwardLeft = walkingGait(-Math.PI / 2);
  const forwardRight = walkingGait(Math.PI / 2);
  assert.ok(forwardLeft.leftKnee > 0.7, "left knee flexes on forward stride");
  near(forwardLeft.rightKnee, 0);
  assert.ok(forwardRight.rightKnee > 0.7, "right knee flexes on forward stride");
  near(forwardRight.leftKnee, 0);
  assert.ok(forwardLeft.leftHip < 0);
  assert.ok(forwardRight.rightHip < 0);
});

test("ankles counter-rotate legs to reduce stiff pointed feet", () => {
  for (const phase of [-Math.PI / 2, Math.PI / 2, 0]) {
    const pose = walkingGait(phase);
    near(pose.leftAnkle, -0.85 * (pose.leftHip + pose.leftKnee));
    near(pose.rightAnkle, -0.85 * (pose.rightHip + pose.rightKnee));
    assert.ok(pose.bob >= 0);
  }
  assert.deepEqual(walkingGait(NaN), walkingGait(0));
});
