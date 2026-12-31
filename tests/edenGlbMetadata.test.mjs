import test from "node:test";
import assert from "node:assert/strict";
import { readEdenGlbMetadata, readEdenGlbRigStructure } from "../src/lib/edenGlbMetadata.ts";

function glbWithJson(json) {
  const encoded = new TextEncoder().encode(JSON.stringify(json));
  const padded = Math.ceil(encoded.length / 4) * 4;
  const glb = new ArrayBuffer(20 + padded);
  const view = new DataView(glb);
  view.setUint32(0, 0x46546c67, true);
  view.setUint32(4, 2, true);
  view.setUint32(8, 20 + padded, true);
  view.setUint32(12, padded, true);
  view.setUint32(16, 0x4e4f534a, true);
  const chunk = new Uint8Array(glb, 20);
  chunk.fill(32);
  chunk.set(encoded);
  return glb;
}

test("GLB metadata reports exporter without claiming the figure came from that app", () => {
  const data = readEdenGlbMetadata(glbWithJson({ asset: { version: "2.0", generator: "Blender glTF exporter" } }));
  assert.equal(data.generator, "Blender glTF exporter");
  assert.equal(data.gltfVersion, "2.0");
  assert.equal(data.hasDazOriginProof, false);
});

test("missing exporter is reported as unknown, not assumed to be DAZ", () => {
  const data = readEdenGlbMetadata(glbWithJson({ asset: { version: "2.0" } }));
  assert.equal(data.generator, null);
  assert.equal(data.hasDazOriginProof, false);
});

test("rejects malformed/truncated metadata without scanning a large model", () => {
  assert.equal(readEdenGlbMetadata(new ArrayBuffer(3)).generator, null);
  const damaged = glbWithJson({ asset: { version: "2.0" } });
  new DataView(damaged).setUint32(8, 12345, true);
  assert.equal(readEdenGlbMetadata(damaged).generator, null);
});

test("ignores exporter fields with invalid types", () => {
  const data = readEdenGlbMetadata(glbWithJson({ asset: { version: "2.0", generator: { app: "DAZ" } } }));
  assert.equal(data.generator, null);
});

test("raw GLB rig check distinguishes a truly absent rig from missing Three.js bindings", () => {
  const rigged = glbWithJson({
    asset: { version: "2.0", generator: "GardeN" },
    nodes: [{ mesh: 0, skin: 0 }, { name: "Hips" }, { name: "LeftUpLeg" }],
    skins: [{ joints: [1, 2] }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0, JOINTS_0: 1, WEIGHTS_0: 2 } }] }],
    animations: [{ name: "Walk" }]
  });
  assert.deepEqual(readEdenGlbRigStructure(rigged), {
    skinCount: 1, jointCount: 2, skinnedNodeCount: 1,
    weightedPrimitiveCount: 1, meshPrimitiveCount: 1, animationCount: 1,
    unpairedSkinAttributeCount: 0
  });
  const staticGlb = glbWithJson({
    asset: { version: "2.0" },
    nodes: [{ mesh: 0 }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }]
  });
  assert.equal(readEdenGlbRigStructure(staticGlb)?.skinCount, 0);
  assert.equal(readEdenGlbRigStructure(staticGlb)?.weightedPrimitiveCount, 0);
});

test("raw GLB skin diagnostic spots an unbound skeleton and incomplete vertex weights", () => {
  const broken = glbWithJson({
    asset: { version: "2.0" },
    nodes: [{ mesh: 0 }, { name: "Hips" }],
    skins: [{ joints: [1] }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0, JOINTS_0: 1 } }] }]
  });
  const info = readEdenGlbRigStructure(broken);
  assert.equal(info?.skinCount, 1);
  assert.equal(info?.skinnedNodeCount, 0);
  assert.equal(info?.unpairedSkinAttributeCount, 1);
  assert.equal(readEdenGlbRigStructure(new ArrayBuffer(6)), null);
});
