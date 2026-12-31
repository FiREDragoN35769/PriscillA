import test from "node:test";
import assert from "node:assert/strict";
import { clipFromChat, edenClipLabel, setEdenAnimationClips } from "../src/lib/edenClipLibrary.ts";

test("named GardeN clips play by the name the owner gave them", () => {
  const clips = ["holiday-animations.glb / Wave hello", "my pack.glb / my pack.glb / Dance", "EdeN Walk"];
  assert.equal(clipFromChat("play the Wave hello animation", clips), "holiday-animations.glb / Wave hello");
  assert.equal(clipFromChat("Show me your wave hello clip", clips), "holiday-animations.glb / Wave hello");
  assert.equal(clipFromChat("Wave hello animation", clips), "holiday-animations.glb / Wave hello");
  assert.equal(clipFromChat("Can you play Dance?", clips), "my pack.glb / my pack.glb / Dance");
  assert.equal(clipFromChat("Do a little dance", clips), "my pack.glb / my pack.glb / Dance");
  assert.equal(clipFromChat("EdeN Walk", clips), "EdeN Walk");
});

test("built-in body commands and ordinary sentences are not taken over", () => {
  const clips = ["Dance", "wave"];
  assert.equal(clipFromChat("Can you dance?", clips), null);
  assert.equal(clipFromChat("walk to me", clips), null);
  assert.equal(clipFromChat("Wave at me", clips), null);
  assert.equal(clipFromChat("The wing animation looks beautiful", ["wing"]), null);
  assert.equal(clipFromChat("Explain how the dance animation works", clips), null);
  assert.equal(clipFromChat("Don't play dance", clips), null);
  assert.equal(clipFromChat("", clips), null);
});

test("clip labels use the last part of an imported pack name", () => {
  assert.equal(edenClipLabel("pack.glb / pack.glb / Wave hello"), "Wave hello");
  assert.equal(edenClipLabel("Wave hello"), "Wave hello");
  assert.equal(edenClipLabel("a / b / c"), "c");
});

test("the installed clip registry follows the latest loaded clips", () => {
  setEdenAnimationClips(["A / One", "", "B / Two"]);
  assert.equal(clipFromChat("One", []), null);
  assert.equal(clipFromChat("play Two"), "B / Two");
  setEdenAnimationClips([]);
  assert.equal(clipFromChat("play Two"), null);
});
