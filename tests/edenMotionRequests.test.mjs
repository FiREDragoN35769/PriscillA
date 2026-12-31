import test from "node:test";
import assert from "node:assert/strict";
import { commandFromChat, requestsApproach } from "../src/lib/edenCommands.ts";
import { buildEdenSystemPrompt } from "../src/lib/edenPersonality.ts";

test("natural movement requests animate PriscillA instead of generating a text-only reply", () => {
  for (const phrase of [
    "Can you move?", "Can you actually move around?", "Try moving for me",
    "Show me how you move", "Please walk", "Move for me", "Why won't you move?",
  ]) {
    assert.equal(commandFromChat(phrase), "walk", phrase);
  }
});

test("wing motion and other distinct actions reach the corresponding controls", () => {
  assert.equal(commandFromChat("Flap your wings!"), "flap");
  assert.equal(commandFromChat("Can you move your wings?"), "flap");
  assert.equal(commandFromChat("Can you fold your wings?"), "fold");
  assert.equal(commandFromChat("Can you fly?"), "fly");
  assert.equal(commandFromChat("Wave at me"), "wave");
  assert.equal(commandFromChat("Stop moving"), "stop");
  assert.equal(commandFromChat("Can you dance?"), "dance");
});

test("arm and leg requests animate limbs instead of sliding the whole body", () => {
  for (const request of ["Move your arms", "Can you raise your arms?", "Swing your hands"]) {
    assert.equal(commandFromChat(request), "arms", request);
  }
  for (const request of ["Move your legs", "Can you kick your legs?", "Bend your knees"]) {
    assert.equal(commandFromChat(request), "legs", request);
  }
});

test("kneel, crouch, sit and stand requests reach skeleton pose controls", () => {
  const poses = new Map([
    ["Get down on your knees", "kneel"],
    ["Can you kneel?", "kneel"],
    ["Kneel down", "kneel"],
    ["Crouch", "crouch"],
    ["Can you squat?", "crouch"],
    ["Sit down", "sit"],
    ["Can you take a seat?", "sit"],
    ["Stand up", "stand"],
    ["Can you get back up?", "stand"],
    ["Rise to your feet", "stand"],
  ]);
  for (const [phrase, action] of poses) {
    assert.equal(commandFromChat(phrase), action, phrase);
  }
});

test("do not turn ordinary conversation into physical motion", () => {
  assert.equal(commandFromChat("The wing animation looks beautiful"), null);
  assert.equal(commandFromChat("Tell me about moving to a new town"), null);
  assert.equal(commandFromChat("Can you explain how the wing skeleton works?"), null);
  assert.equal(commandFromChat("Can you explain how to kneel?"), null);
});

test("addressed walk-to-viewer requests move the 3D body toward the owner", () => {
  for (const phrase of [
    "walk to me", "PriscillA walk to me", "EvE walk to me", "Eden walk to me",
    "come here", "come to me", "Can you come here?", "approach me",
    "Can you walk to me? I just had you rigged and I want to see if your body is working.",
  ]) {
    assert.equal(commandFromChat(phrase), "walk", phrase);
    assert.equal(requestsApproach(phrase), true, phrase);
  }
  assert.equal(requestsApproach("walk forward"), false);
  assert.equal(commandFromChat("stop moving"), "stop");
  assert.equal(requestsApproach("stop moving"), false);
});

test("system prompt describes the live rigged 3D body", () => {
  const prompt = buildEdenSystemPrompt();
  assert.match(prompt, /live interactive 3D body/i);
  assert.match(prompt, /Never say you do not have a body/i);
  assert.match(prompt, /\[MOTION: walk\]/);
});
