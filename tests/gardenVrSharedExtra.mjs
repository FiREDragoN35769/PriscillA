import test from "node:test";
import assert from "node:assert/strict";
import {
  SBS_DEFAULT_SETTINGS, SBS_SETTINGS_STORAGE_KEY, bodyBoundsFromBox, clampSbsSettings, keepApartFromViewer,
  keepOutsideBody, loadSbsSettings, saveSbsSettings, sbsCameraFov, sbsEyeSeparation, sbsPictureShift, stepSbsView,
} from "../src/lib/gardenVr.ts";
import { builtInPoses, poseRequestFromChat } from "../src/lib/gardenPoseLibrary.ts";

function memoryStorage() {
  const map = new Map();
  return {
    getItem: key => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => { map.set(key, String(value)); },
  };
}

test("phone SBS screen settings clamp, save and load on the phone", () => {
  const store = memoryStorage();
  assert.deepEqual(loadSbsSettings(store), SBS_DEFAULT_SETTINGS);
  const saved = saveSbsSettings({ eyeGap: 9, pictureShift: -9, zoom: 0 }, store);
  assert.equal(saved.eyeGap, 2, "eye gap stops at the wide limit");
  assert.equal(saved.pictureShift, -0.25, "picture shift stops at the near limit");
  assert.equal(saved.zoom, 0.5, "zoom stops at the far limit");
  assert.deepEqual(loadSbsSettings(store), saved);
  assert.equal(JSON.parse(store.getItem(SBS_SETTINGS_STORAGE_KEY)).zoom, 0.5);
  store.setItem(SBS_SETTINGS_STORAGE_KEY, "{not json");
  assert.deepEqual(loadSbsSettings(store), SBS_DEFAULT_SETTINGS, "bad saved data falls back to the default");
  assert.deepEqual(clampSbsSettings({ eyeGap: Number.NaN, pictureShift: Number.POSITIVE_INFINITY, zoom: 1.5 }), {
    eyeGap: 1, pictureShift: 0, zoom: 1.5,
  });
});

test("phone SBS eye gap, picture spacing and zoom change the eye cameras", () => {
  const normal = sbsEyeSeparation();
  assert.ok(Math.abs(sbsEyeSeparation({ eyeGap: 2 }) - normal * 2) < 1e-9, "wider eye gap doubles the eye distance");
  assert.ok(Math.abs(sbsEyeSeparation({ eyeGap: 0.5 }) - normal * 0.5) < 1e-9, "smaller eye gap moves the eyes in");
  assert.equal(sbsCameraFov({ zoom: 1 }), 72);
  assert.ok(sbsCameraFov({ zoom: 2 }) < 72, "zoom in narrows the view");
  assert.ok(sbsCameraFov({ zoom: 0.5 }) > 72, "zoom out widens the view");
  assert.equal(sbsPictureShift({ pictureShift: 0.12 }), 0.12);
  assert.equal(sbsPictureShift({ pictureShift: 4 }), 0.25, "side to side shift has a safe limit");
});

test("six-way SBS movement moves forward, back, left, right, up and down", () => {
  const start = { x: 0, y: 1.5, z: 4 };
  const forward = stepSbsView(start, 0, { forward: 1, strafe: 0, up: 0 }, 0.1, 1.2);
  assert.ok(forward.z < start.z, "forward moves toward the companion on minus Z");
  assert.ok(Math.abs(forward.x - start.x) < 1e-9);
  const back = stepSbsView(start, 0, { forward: -1, strafe: 0, up: 0 }, 0.1, 1.2);
  assert.ok(back.z > start.z);
  const right = stepSbsView(start, 0, { forward: 0, strafe: 1, up: 0 }, 0.1, 1.2);
  assert.ok(right.x > start.x, "strafe right moves to plus X when looking forward");
  const left = stepSbsView(start, 0, { forward: 0, strafe: -1, up: 0 }, 0.1, 1.2);
  assert.ok(left.x < start.x);
  const up = stepSbsView(start, 0, { forward: 0, strafe: 0, up: 1 }, 0.1, 1.2);
  assert.ok(up.y > start.y, "up button raises the view");
  const down = stepSbsView({ x: 0, y: 0.12, z: 4 }, 0, { forward: 0, strafe: 0, up: -1 }, 0.1, 1.2);
  assert.ok(down.y >= 0.1, "the view stays above the floor");
  const turned = stepSbsView(start, Math.PI / 2, { forward: 1, strafe: 0, up: 0 }, 0.1, 1.2);
  assert.ok(turned.x < start.x && Math.abs(turned.z - start.z) < 1e-9, "forward follows the view direction");
  assert.deepEqual(stepSbsView(start, 0, { forward: 0, strafe: 0, up: 0 }, 0.1, 1.2), start);
});

test("full-body boundary stops the viewer at the companion body and keeps walk targets apart", () => {
  const bounds = bodyBoundsFromBox({ min: { x: -0.4, y: 0, z: -0.3 }, max: { x: 0.4, y: 1.8, z: 0.3 } });
  assert.equal(bounds.x, 0);
  assert.equal(bounds.z, 0);
  assert.ok(Math.abs(bounds.radius - 0.48) < 1e-9, "radius covers the widest body side plus a small gap");
  const pushed = keepOutsideBody({ x: 0.1, z: 0.05 }, bounds);
  assert.ok(Math.abs(Math.hypot(pushed.x, pushed.z) - bounds.radius) < 1e-9, "viewer is pushed out to the body edge");
  const outside = keepOutsideBody({ x: 2, z: 3 }, bounds);
  assert.deepEqual(outside, { x: 2, z: 3 }, "viewer outside the body is not moved");
  const center = keepOutsideBody({ x: 0, z: 0 }, bounds);
  assert.ok(Math.abs(center.z - bounds.radius) < 1e-9, "viewer at the exact center is pushed to the front edge");
  const apart = keepApartFromViewer({ x: 0, z: 4 }, { x: 0, z: 4.1 }, 0.6);
  assert.ok(Math.abs(Math.hypot(apart.x - 0, apart.z - 4.1) - 0.6) < 1e-9, "walk target stops a gap before the viewer");
  assert.deepEqual(keepApartFromViewer({ x: 2, z: 4 }, { x: 0, z: 4 }), { x: 2, z: 4 });
});

test("hug pose is built in and hug me works by chat and voice", () => {
  const hug = builtInPoses().find(pose => pose.id === "hug");
  assert.ok(hug, "hug pose exists");
  assert.ok(hug.joints.leftArm && hug.joints.rightArm, "hug pose moves both arms");
  assert.deepEqual(poseRequestFromChat("hug me"), { kind: "pose", poseId: "hug", poseName: "Hug" });
  assert.deepEqual(poseRequestFromChat("can you hug me please"), { kind: "pose", poseId: "hug", poseName: "Hug" });
  assert.deepEqual(poseRequestFromChat("give me a hug"), { kind: "pose", poseId: "hug", poseName: "Hug" });
  assert.equal(poseRequestFromChat("what is a hug"), null, "a question stays normal chat");
});
