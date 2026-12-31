import test from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { centerEdenEnvironment, frameEdenEnvironment } from "../src/lib/edenEnvironmentFrame.ts";

test("environment centering preserves model transforms while aligning floor and horizontal center", () => {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(12, 4, 18), new THREE.MeshBasicMaterial());
  mesh.position.set(55, 7, -32);
  const stage = centerEdenEnvironment(mesh);
  const bounds = new THREE.Box3().setFromObject(stage);
  const center = bounds.getCenter(new THREE.Vector3());
  assert.ok(Math.abs(center.x) < 1e-5);
  assert.ok(Math.abs(center.z) < 1e-5);
  assert.ok(Math.abs(bounds.min.y) < 1e-5);
  assert.deepEqual(mesh.position.toArray(), [55, 7, -32]);
});

test("portrait and landscape cameras fit the entire off-center environment", () => {
  const environment = centerEdenEnvironment(new THREE.Mesh(
    new THREE.BoxGeometry(40, 8, 20), new THREE.MeshBasicMaterial(),
  ));
  const camera = new THREE.PerspectiveCamera(45, 0.48, 0.01, 10000);
  assert.equal(frameEdenEnvironment(camera, environment), true);
  const portraitDistance = camera.position.z;
  const bounds = new THREE.Box3().setFromObject(environment);
  for (const corner of [
    new THREE.Vector3(bounds.min.x, bounds.min.y, bounds.min.z),
    new THREE.Vector3(bounds.min.x, bounds.min.y, bounds.max.z),
    new THREE.Vector3(bounds.max.x, bounds.max.y, bounds.min.z),
    new THREE.Vector3(bounds.max.x, bounds.max.y, bounds.max.z),
  ]) {
    const ndc = corner.project(camera);
    assert.ok(Math.abs(ndc.x) <= 1 && Math.abs(ndc.y) <= 1, "environment corner is on screen");
  }
  camera.aspect = 2;
  assert.equal(frameEdenEnvironment(camera, environment), true);
  assert.ok(camera.position.z < portraitDistance);
});

test("empty environment does not disturb the camera", () => {
  const camera = new THREE.PerspectiveCamera(45, 0.5, 0.01, 10000);
  camera.position.set(0, 1.5, 4.4);
  assert.equal(frameEdenEnvironment(camera, new THREE.Group()), false);
  assert.equal(camera.position.z, 4.4);
});
