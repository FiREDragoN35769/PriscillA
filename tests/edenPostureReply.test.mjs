import test from "node:test";
import assert from "node:assert/strict";
import { readEdenReply } from "../src/lib/sin-chat-controls.ts";

test("PriscillA executes posture control tags without speaking internal tokens", () => {
  for (const action of ["kneel", "crouch", "sit", "stand"]) {
    const parsed = readEdenReply(`Okay, moving. [MOTION: ${action}]`);
    assert.deepEqual(parsed.actions, [action]);
    assert.equal(parsed.text, "Okay, moving.");
  }
});

test("unrelated movement tags cannot override the requested posture", () => {
  assert.deepEqual(readEdenReply("[MOTION: kneel + walk]").actions, ["kneel"]);
  assert.deepEqual(readEdenReply("[MOTION: stand + sit]").actions, ["stand"]);
});

test("gesture control tags execute without speaking internal tokens", () => {
  assert.deepEqual(readEdenReply("Hi! [MOTION: wave]").actions, ["wave"]);
  assert.equal(readEdenReply("Hi! [MOTION: wave]").text, "Hi!");
  assert.deepEqual(readEdenReply("[MOTION: dance]").actions, ["dance"]);
});
