import test from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { captureEdenRigRestPose, retargetEdenClips } from "../src/lib/edenAnimationRetarget.ts";

test("retarget genuine quaternion keyframes from a new rigger without replacing the body", () => {
  const source=new THREE.Group(), target=new THREE.Group();
  const sourceArm=new THREE.Bone();
  sourceArm.name="mixamorig:LeftArm";
  sourceArm.quaternion.setFromAxisAngle(new THREE.Vector3(1,0,0),0.2);
  source.add(sourceArm);
  const destinationArm=new THREE.Bone();
  destinationArm.name="LeftUpperArm";
  destinationArm.quaternion.setFromAxisAngle(new THREE.Vector3(1,0,0),-0.2);
  target.add(destinationArm);
  const animated=new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1,0,0),0.6);
  const rest=sourceArm.quaternion;
  const track=new THREE.QuaternionKeyframeTrack(
    sourceArm.name+".quaternion", [0,1], [...rest.toArray(),...animated.toArray()],
  );
  const clip=new THREE.AnimationClip("Wave",1,[track]);
  const result=retargetEdenClips(source,target,[clip]);
  assert.equal(result.length,1);
  assert.equal(result[0].tracks.length,1);
  assert.equal(result[0].tracks[0].name,destinationArm.uuid+".quaternion");
  const values=result[0].tracks[0].values;
  const first=new THREE.Quaternion().fromArray(values,0);
  const second=new THREE.Quaternion().fromArray(values,4);
  assert.ok(first.angleTo(destinationArm.quaternion) < 1e-3,"first frame matches destination rest");
  assert.ok(second.angleTo(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1,0,0),0.2)) < 1e-3);
});

test("never transplant root movement, unrecognized bones, or empty motion packs", () => {
  const source=new THREE.Group(),target=new THREE.Group();
  const sourceArm=new THREE.Bone();sourceArm.name="LeftArm";source.add(sourceArm);
  const targetArm=new THREE.Bone();targetArm.name="LeftArm";target.add(targetArm);
  const clip=new THREE.AnimationClip("Walk",1,[
    new THREE.VectorKeyframeTrack("Hips.position",[0,1],[0,0,0,5,5,5]),
    new THREE.QuaternionKeyframeTrack("OtherBone.quaternion",[0,1],[0,0,0,1,0,0,0,1]),
    new THREE.QuaternionKeyframeTrack("LeftArm.quaternion",[0,1],[0,0,0,1,0,0,0,1]),
  ]);
  const result=retargetEdenClips(source,target,[clip]);
  assert.equal(result.length,1);
  assert.equal(result[0].tracks.length,1);
  assert.equal(result[0].tracks[0].name,targetArm.uuid+".quaternion");
  assert.deepEqual(retargetEdenClips(source,target,[]),[]);
});

test("retargets movement into target bone axes rather than twisting unlike rigs", () => {
  const source = new THREE.Group(), target = new THREE.Group();
  const from = new THREE.Bone(), to = new THREE.Bone();
  from.name = "LeftArm";
  to.name = "LeftUpperArm";
  to.quaternion.setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI / 2);
  source.add(from);
  target.add(to);
  captureEdenRigRestPose(target);
  const animated = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 3);
  const clip = new THREE.AnimationClip("Wave", 1, [new THREE.QuaternionKeyframeTrack(
    "LeftArm.quaternion", [0, 1], [...from.quaternion.toArray(), ...animated.toArray()],
  )]);
  const retargeted = retargetEdenClips(source, target, [clip]);
  assert.equal(retargeted.length, 1);
  const values = retargeted[0].tracks[0].values;
  const first = new THREE.Quaternion().fromArray(values, 0);
  const second = new THREE.Quaternion().fromArray(values, 4);
  assert.ok(first.angleTo(to.quaternion) < 1e-3);
  // In target space a world-X rotation becomes a negative local-Y rotation.
  const targetBasis = to.quaternion.clone().invert();
  const expected = to.quaternion.clone().multiply(targetBasis).multiply(animated)
    .multiply(targetBasis.clone().invert());
  assert.ok(second.angleTo(expected) < 1e-3);
});

test("reimported animation uses captured bind rotation, not a currently moving joint", () => {
  const source = new THREE.Group(), target = new THREE.Group();
  const from = new THREE.Bone(), to = new THREE.Bone();
  from.name = "LeftArm";
  to.name = "LeftArm";
  source.add(from);
  target.add(to);
  captureEdenRigRestPose(target);
  to.quaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), 1.1);
  const clip = new THREE.AnimationClip("Wave", 1, [new THREE.QuaternionKeyframeTrack(
    "LeftArm.quaternion", [0, 1], [0, 0, 0, 1, 0, 0, 0, 1],
  )]);
  const retargeted = retargetEdenClips(source, target, [clip]);
  assert.ok(new THREE.Quaternion().fromArray(retargeted[0].tracks[0].values).angleTo(
    new THREE.Quaternion()) < 1e-3, "retargeting returns to original identity bind pose");
});

test("retargets animation channels addressed by source bone UUID", () => {
  const source = new THREE.Group(), target = new THREE.Group();
  const from = new THREE.Bone(), to = new THREE.Bone();
  from.name = "mixamorig:LeftUpLeg";
  to.name = "LeftThigh";
  source.add(from);
  target.add(to);
  captureEdenRigRestPose(target);
  const moved = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1,0,0),0.4);
  const clip = new THREE.AnimationClip("Walk", 1, [
    new THREE.QuaternionKeyframeTrack(from.uuid + ".quaternion", [0,1],
      [0,0,0,1,...moved.toArray()]),
  ]);
  const converted = retargetEdenClips(source,target,[clip]);
  assert.equal(converted.length,1);
  assert.equal(converted[0].tracks[0].name,to.uuid+".quaternion");
  assert.ok(new THREE.Quaternion().fromArray(converted[0].tracks[0].values,4).angleTo(moved)<1e-5);
});

test("uses weighted target bones over same-named helper joints", () => {
  const source = new THREE.Group(), target = new THREE.Group();
  const from = new THREE.Bone(), helper = new THREE.Bone(), real = new THREE.Bone();
  from.name = "LeftArm";
  helper.name = "LeftArm";
  real.name = "LeftUpperArm";
  source.add(from);
  target.add(helper,real);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position",new THREE.Float32BufferAttribute([0,0,0,1,0,0,0,1,0],3));
  geometry.setAttribute("skinIndex",new THREE.Uint16BufferAttribute([0,0,0,0,0,0,0,0,0,0,0,0],4));
  geometry.setAttribute("skinWeight",new THREE.Float32BufferAttribute([1,0,0,0,1,0,0,0,1,0,0,0],4));
  const mesh = new THREE.SkinnedMesh(geometry,new THREE.MeshBasicMaterial(),);
  mesh.bind(new THREE.Skeleton([real]));
  target.add(mesh);
  captureEdenRigRestPose(target);
  const clip = new THREE.AnimationClip("Wave",1,[
    new THREE.QuaternionKeyframeTrack("LeftArm.quaternion",[0,1],[0,0,0,1,0.1,0,0,0.995]),
  ]);
  const converted=retargetEdenClips(source,target,[clip]);
  assert.equal(converted.length,1);
  assert.equal(converted[0].tracks[0].name,real.uuid+".quaternion");
  mesh.geometry.dispose();
  mesh.material.dispose();
});
