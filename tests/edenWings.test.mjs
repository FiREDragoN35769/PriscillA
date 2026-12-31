import test from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { wingSideFromName, createRigidWingPivots, disposeRigidWingPivots } from "../src/lib/edenWings.ts";

test("recognizes separately exported left and right wing parts", () => {
  assert.equal(wingSideFromName("LeftWing"), "left");
  assert.equal(wingSideFromName("Wing_R"), "right");
  assert.equal(wingSideFromName("SINLeftWingRoot"), "left");
  assert.equal(wingSideFromName("Armature|Wing.Right"), "right");
  assert.equal(wingSideFromName("WingPair"), null);
  assert.equal(wingSideFromName("AngelBody"), null);
});

test("makes hinges for unskinned wings without moving their geometry", () => {
  const model = new THREE.Group();
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.5, 2, 0.35), new THREE.MeshBasicMaterial());
  body.name = "AngelBody";
  model.add(body);
  const wings = [];
  for (const [name, x] of [["LeftWing", 1], ["RightWing", -1]]) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.6, 0.1), new THREE.MeshBasicMaterial());
    mesh.name = name;
    mesh.position.set(x, 0.7, -0.15);
    model.add(mesh);
    wings.push(mesh);
  }
  model.updateMatrixWorld(true);
  const initial = wings.map(mesh => mesh.getWorldPosition(new THREE.Vector3()));
  const pivots = createRigidWingPivots(model);
  assert.ok(pivots.left && pivots.right);
  wings.forEach((mesh, i) => assert.ok(mesh.getWorldPosition(new THREE.Vector3()).distanceTo(initial[i]) < 0.0001));
  assert.equal(body.parent, model);
  pivots.left.pivot.rotateZ(0.3);
  assert.ok(wings[0].getWorldPosition(new THREE.Vector3()).distanceTo(initial[0]) > 0.001);
  disposeRigidWingPivots(pivots);
  assert.equal(wings[0].parent, model);
  assert.equal(wings[1].parent, model);
});

test("never pretends a merged body-and-wing mesh is separately animatable", () => {
  const model = new THREE.Group();
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 0.5), new THREE.MeshBasicMaterial());
  mesh.name = "AngelBodyWithWings";
  model.add(mesh);
  assert.deepEqual(createRigidWingPivots(model), {});
});
