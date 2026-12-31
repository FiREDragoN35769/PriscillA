import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  builtInPoses, listPoses, savePoseToLibrary, renamePoseInLibrary, deletePoseFromLibrary,
  exportPoseLibrary, importPoseLibrary, poseRequestFromChat, blendGardenJoints,
  relaxedStandJoints, findPose, poseLibraryPrompt,
} from "../src/lib/gardenPoseLibrary.ts";
import { GARDEN_LIMBS, applyLimbDrag, resetLimb } from "../src/lib/gardenPoseEditor.ts";
import {
  defaultFurnitureKnowledge, loadFurnitureKnowledge, saveFurnitureKnowledge, parseFurnitureKnowledge,
  syncFurnitureKnowledgeFromJson, exportFurnitureKnowledge, furnitureFromText, identifyFurnitureName,
  createFurnitureParts, furnitureKnowledgePrompt, furniturePlacement, sitFurnitureChoice,
  sitPoseIdForFurniture, sitTarget,
} from "../src/lib/gardenFurniture.ts";
import {
  isSupportedScanFile, fitScanToScene, loadBodyScanState, saveBodyScanState, moveBodyScanState,
  rotateBodyScanState, scanGreetingMessage, defaultBodyScanState, BODY_SCAN_HEIGHT, BODY_SCAN_SLOT,
} from "../src/lib/gardenBodyScan.ts";

function memoryStorage() {
  const map = new Map();
  return {
    getItem: key => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => { map.set(key, String(value)); },
    removeItem: key => { map.delete(key); },
  };
}

test("built-in poses fix the T-pose and A-pose and include chair, couch and bed sits", () => {
  const relaxed = relaxedStandJoints();
  assert.ok(relaxed.leftArm[2] < -0.5, "left arm goes down");
  assert.ok(relaxed.rightArm[2] > 0.5, "right arm goes down");
  for (const tuple of Object.values(relaxed)) assert.equal(tuple.length, 3);
  const poses = builtInPoses();
  const stand = poses.find(pose => pose.id === "relaxed-stand");
  assert.ok(stand && stand.lower === 0);
  assert.equal(poses.find(pose => pose.id === "sit-down")?.furniture, "chair");
  assert.equal(poses.find(pose => pose.id === "sit-couch")?.furniture, "couch");
  assert.equal(poses.find(pose => pose.id === "sit-bed")?.furniture, "bed");
  assert.ok(poses.find(pose => pose.id === "sit-down").lower > 0.3);
});

test("saved poses persist on the phone, rename, delete, export and import", () => {
  const phone = memoryStorage();
  const draft = {
    name: "set down", description: "My calm sitting pose", lower: 0.5,
    joints: { leftArm: [0, 0, -0.9], rightArm: [0, 0, 0.9], leftLeg: [-1.1, 0, 0], leftKnee: [1.3, 0, 0] },
  };
  let poses = savePoseToLibrary(draft, phone);
  const saved = poses.find(pose => pose.name === "set down");
  assert.ok(saved && !saved.builtIn && saved.id.startsWith("custom-set-down"));
  assert.equal(listPoses(phone).filter(pose => !pose.builtIn).length, 1);
  poses = savePoseToLibrary({ ...draft, name: "set down", description: "updated" }, phone);
  assert.equal(poses.filter(pose => !pose.builtIn).length, 1, "same name replaces the pose");
  poses = renamePoseInLibrary(saved.id, "sit calmly", phone);
  assert.equal(findPose("sit calmly", poses)?.id, saved.id);
  assert.equal(deletePoseFromLibrary("relaxed-stand", phone).filter(pose => !pose.builtIn).length, 1, "built-ins stay");

  const exported = exportPoseLibrary(phone);
  const otherPhone = memoryStorage();
  const result = importPoseLibrary(exported, otherPhone);
  assert.equal(result.imported, 1);
  assert.ok(result.poses.some(pose => pose.name === "sit calmly" && !pose.builtIn));
  assert.equal(importPoseLibrary("not json", otherPhone).imported, 0);

  poses = deletePoseFromLibrary(saved.id, phone);
  assert.equal(poses.filter(pose => !pose.builtIn).length, 0);
});

test("poses blend smoothly into animation and back", () => {
  const relaxed = relaxedStandJoints();
  const sit = builtInPoses().find(pose => pose.id === "sit-down");
  const first = blendGardenJoints(relaxed, sit.joints, 1 / 60);
  assert.ok(first.leftLeg[0] < 0 && first.leftLeg[0] > sit.joints.leftLeg[0]);
  assert.ok(first.leftArm[2] > relaxed.leftArm[2] && first.leftArm[2] < sit.joints.leftArm[2]);
  let current = sit.joints;
  for (let frame = 0; frame < 300; frame++) current = blendGardenJoints(current, {}, 1 / 60, 5);
  assert.ok(Math.abs(current.leftLeg?.[0] ?? 0) < 0.001, "pose fades out before the animation takes over");
});

test("chat commands route sit down, set down and named poses", () => {
  const phone = memoryStorage();
  const poses = savePoseToLibrary({
    name: "set down", lower: 0.5, joints: { leftLeg: [-1.2, 0, 0], rightLeg: [-1.2, 0, 0] },
  }, phone);
  const saved = poses.find(pose => pose.name === "set down");
  assert.deepEqual(poseRequestFromChat("please sit down on the couch", poses), { kind: "sit", furniture: "couch" });
  assert.equal(poseRequestFromChat("can you sit on the bed?", poses)?.furniture, "bed");
  assert.equal(poseRequestFromChat("sit in the chair", poses)?.furniture, "chair");
  assert.equal(poseRequestFromChat("set down", poses)?.kind, "sit");
  assert.equal(poseRequestFromChat("set down", poses)?.poseId, saved.id);
  assert.equal(poseRequestFromChat("please sit down", poses)?.kind, "sit");
  const custom = savePoseToLibrary({ name: "victory", lower: 0, joints: { rightArm: [0, 0, -1.3] } }, phone);
  assert.equal(poseRequestFromChat("do the victory pose", custom)?.poseId, custom.find(pose => pose.name === "victory").id);
  assert.equal(poseRequestFromChat("explain what sitting means", custom), null);
  assert.equal(poseRequestFromChat("how are you today", custom), null);
});

test("limb editor rotates only joints and lists every requested limb", () => {
  const ids = GARDEN_LIMBS.map(limb => limb.id);
  for (const needed of ["head", "leftArm", "rightArm", "leftForeArm", "rightForeArm", "leftHand", "rightHand", "leftLeg", "rightLeg", "leftKnee", "rightKnee", "leftFoot", "rightFoot"]) {
    assert.ok(ids.includes(needed), needed);
  }
  const start = relaxedStandJoints();
  const leftDown = applyLimbDrag(start, "leftArm", 0, 40);
  assert.ok(leftDown.leftArm[2] < start.leftArm[2], "drag down lowers the left arm");
  const rightDown = applyLimbDrag(start, "rightArm", 0, 40);
  assert.ok(rightDown.rightArm[2] > start.rightArm[2], "drag down lowers the right arm");
  const head = applyLimbDrag({}, "head", 30, -10);
  assert.equal(head.head.length, 3);
  assert.ok(head.head[1] > 0 && head.head[0] < 0);
  const bent = applyLimbDrag({}, "leftForeArm", 0, 50);
  assert.ok(bent.leftForeArm[0] < 0, "elbow bends");
  const extreme = applyLimbDrag({}, "rightLeg", 5000, 5000);
  for (const axis of extreme.rightLeg) assert.ok(Math.abs(axis) <= 2.8);
  for (const tuple of Object.values(extreme)) assert.equal(tuple.length, 3, "no scale or translation data exists");
  assert.equal(resetLimb(leftDown, "leftArm").leftArm, undefined);
  assert.deepEqual(Object.keys(applyLimbDrag(start, "missing", 10, 10)).sort(), Object.keys(start).sort());
});

test("shared furniture knowledge covers bed, chair, couch, table and desk", () => {
  const knowledge = defaultFurnitureKnowledge();
  const kinds = knowledge.items.map(item => item.kind);
  for (const need of ["bed", "chair", "couch", "table", "desk"]) assert.ok(kinds.includes(need), need);
  assert.equal(furnitureFromText("please use the sofa now"), "couch");
  assert.equal(furnitureFromText("sit at the desk"), "desk");
  assert.equal(furnitureFromText("a wooden table"), "table");
  assert.equal(furnitureFromText("no furniture words here"), null);
  assert.equal(identifyFurnitureName("Sofa_01"), "couch");
  assert.equal(identifyFurnitureName("DiningChair_L"), "chair");
  assert.equal(identifyFurnitureName("Window_Frame"), null);
  const parts = createFurnitureParts("bed");
  assert.ok(parts.some(part => part.name === "mattress"));
  for (const part of parts) { assert.equal(part.size.length, 3); assert.equal(part.position.length, 3); }
  const prompt = furnitureKnowledgePrompt(knowledge);
  for (const word of ["Bed", "Chair", "Couch", "Table", "Desk"]) assert.ok(prompt.includes(word), word);

  const phone = memoryStorage();
  const edited = parseFurnitureKnowledge({ items: [{ kind: "chair", description: "A soft reading chair by the lamp." }] });
  assert.ok(edited);
  assert.equal(edited.items.find(item => item.kind === "chair").description, "A soft reading chair by the lamp.");
  assert.ok(saveFurnitureKnowledge(edited, phone));
  assert.match(loadFurnitureKnowledge(phone).items.find(item => item.kind === "chair").description, /reading chair/);
  const synced = syncFurnitureKnowledgeFromJson(exportFurnitureKnowledge(knowledge), phone);
  assert.equal(synced?.items.length, knowledge.items.length);
  const bundled = JSON.parse(readFileSync(new URL("../public/garden/furniture-knowledge.json", import.meta.url), "utf8"));
  const parsedBundled = parseFurnitureKnowledge(bundled);
  assert.deepEqual(parsedBundled.items.map(item => item.kind), knowledge.items.map(item => item.kind));
  assert.equal(parsedBundled.items.find(item => item.kind === "desk").description, knowledge.items.find(item => item.kind === "desk").description);
});

test("sitting picks the right furniture and seat target", () => {
  assert.equal(sitFurnitureChoice(null, []), "chair");
  assert.equal(sitFurnitureChoice(null, ["bed"]), "bed");
  assert.equal(sitFurnitureChoice("couch", ["chair"]), "couch");
  assert.equal(sitFurnitureChoice("desk", []), "chair");
  assert.equal(sitPoseIdForFurniture("chair"), "sit-down");
  assert.equal(sitPoseIdForFurniture("couch"), "sit-couch");
  assert.equal(sitPoseIdForFurniture("bed"), "sit-bed");
  const target = sitTarget("couch", 2, -1, 0);
  assert.equal(target.furniture, "couch");
  assert.equal(target.yaw, 0);
  assert.ok(Math.abs(target.x - 2) < 0.2 && target.z > -1);
  assert.equal(furniturePlacement("chair", 0).position[1], 0);
});

test("body scan import validates files, fits height and keeps state on the phone", () => {
  assert.equal(isSupportedScanFile("my-scan.GLB"), true);
  assert.equal(isSupportedScanFile("my-scan.obj"), true);
  assert.equal(isSupportedScanFile("my-scan.usdz"), false);
  const fitted = fitScanToScene({ min: [-0.5, 0.2, -0.5], max: [0.5, 2.2, 0.5] });
  assert.ok(Math.abs(0.2 * fitted.scale + fitted.position[1]) < 1e-9, "feet touch the floor");
  assert.ok(Math.abs((2.2 - 0.2) * fitted.scale - BODY_SCAN_HEIGHT) < 1e-9, "scan height is human sized");
  assert.ok(Math.abs(fitted.position[0] - (BODY_SCAN_SLOT[0] - 0)) < 1e-9);

  const phone = memoryStorage();
  const state = defaultBodyScanState("me.glb", 123);
  state.visible = true;
  assert.ok(saveBodyScanState(moveBodyScanState(state, 0.3, -0.2), phone));
  const loaded = loadBodyScanState(phone);
  assert.equal(loaded.name, "me.glb");
  assert.ok(Math.abs(loaded.offset[0] - 0.3) < 1e-9);
  assert.ok(Math.abs(loaded.offset[1] + 0.2) < 1e-9);
  assert.ok(moveBodyScanState(state, 100, 100).offset[0] <= 4, "offset is clamped");
  const turned = rotateBodyScanState(state, Math.PI * 2.5);
  assert.ok(Math.abs(turned.yaw) <= Math.PI);
  assert.match(scanGreetingMessage(), /body scan/i);
  assert.equal(poseLibraryPrompt(builtInPoses()).includes("Sit down (chair)"), true);
});

import { stereoEyeSeparation, sbsViewports, initialSbsLook, dragSbsLook, vrActionForHit, vrSupportMessage } from "../src/lib/gardenVr.ts";

test("phone SBS gives two correct eye views and look controls", () => {
  const eye = stereoEyeSeparation();
  assert.ok(eye > 0.04 && eye < 0.12, "eye gap fits the stage scale");
  assert.ok(Math.abs(eye - 0.064 / 0.9) < 1e-9);
  assert.equal(stereoEyeSeparation(0.064, 0.9, 0.05), 0.05, "eye gap stays under the safe limit");
  const views = sbsViewports(1000, 500);
  assert.deepEqual(views.left, { x: 0, y: 0, width: 500, height: 500 });
  assert.deepEqual(views.right, { x: 500, y: 0, width: 500, height: 500 });
  const odd = sbsViewports(101, 501);
  assert.equal(odd.left.width, 50);
  assert.equal(odd.right.width, 50);
  assert.equal(odd.right.x, 51);
  const look = initialSbsLook({ x: 0, y: 1.5, z: 4.4 }, { x: 0, y: 1, z: 0 });
  assert.ok(Math.abs(look.yaw) < 0.001);
  assert.ok(look.pitch < 0);
  const dragged = dragSbsLook(look, 100, -40);
  assert.ok(dragged.yaw > look.yaw);
  assert.ok(dragged.pitch < look.pitch);
  assert.ok(Math.abs(dragSbsLook({ yaw: 0, pitch: 1.15 }, 0, 500).pitch - 1.2) < 1e-9, "pitch stays clamped");
  assert.ok(Math.abs(dragSbsLook({ yaw: 0, pitch: -1.15 }, 0, -500).pitch + 1.2) < 1e-9);
});

test("VR interaction maps gaze and controller hits to environment actions", () => {
  assert.deepEqual(vrActionForHit({ type: "companion" }), { type: "wave" });
  assert.deepEqual(vrActionForHit({ type: "scan" }), { type: "greet-scan" });
  assert.deepEqual(vrActionForHit({ type: "furniture", furniture: "couch" }), { type: "sit", furniture: "couch" });
  assert.deepEqual(vrActionForHit({ type: "floor", x: 1, z: -2 }), { type: "walk", x: 1, z: -2 });
  assert.match(vrSupportMessage(false, false), /Meta Quest browser/i);
  assert.match(vrSupportMessage(true, false), /Phone SBS/i);
  assert.match(vrSupportMessage(true, true), /ready/i);
});

import { phoneHeadLook, startHeadLook, applyHeadLook, shiftHeadLook } from "../src/lib/gardenVr.ts";

test("phone head tracking maps phone motion to look and calibrates to the start view", () => {
  assert.equal(phoneHeadLook({ alpha: null, beta: 10, gamma: 0 }), null);
  assert.equal(phoneHeadLook({ alpha: Number.NaN, beta: 10, gamma: 0 }), null);
  const front = phoneHeadLook({ alpha: 0, beta: 90, gamma: 0 }, 0);
  assert.ok(front && Math.abs(front.yaw) < 1e-6 && Math.abs(front.pitch) < 1e-6, "upright phone looks straight ahead");
  const turned = phoneHeadLook({ alpha: 90, beta: 90, gamma: 0 }, 0);
  assert.ok(turned && Math.abs(turned.yaw - Math.PI / 2) < 1e-6, "turning phone 90 degrees turns view 90 degrees");
  const tilted = phoneHeadLook({ alpha: 0, beta: 60, gamma: 0 }, 0);
  assert.ok(tilted && Math.abs(tilted.pitch + Math.PI / 6) < 1e-6, "tilting phone 30 degrees looks 30 degrees down");
  const base = { yaw: 0.4, pitch: -0.1 };
  const cal = startHeadLook(base, front);
  const moved = applyHeadLook(cal, turned);
  assert.ok(Math.abs(moved.yaw - (base.yaw + Math.PI / 2)) < 1e-6, "head movement adds to the start view");
  assert.ok(Math.abs(moved.pitch - base.pitch) < 1e-6);
  const wrapped = applyHeadLook(startHeadLook(base, { yaw: Math.PI - 0.1, pitch: 0 }), { yaw: -Math.PI + 0.1, pitch: 0 });
  assert.ok(Math.abs(wrapped.yaw - (base.yaw + 0.2)) < 1e-6, "yaw wraps across the half turn");
  const shifted = shiftHeadLook(cal, 0.3, 5);
  assert.ok(Math.abs(shifted.base.yaw - 0.7) < 1e-9);
  assert.equal(shifted.base.pitch, 1.2, "drag pitch stays clamped");
  assert.ok(Math.abs(applyHeadLook(shifted, front).yaw - 0.7) < 1e-6);
});
