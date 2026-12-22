import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { CHRISTMAS_SCENES, christmasSceneSequence } from "../../src/themes/christmas/scene";

const ids = Array.from({ length: 1000 }, (_, index) => String(1000000 + index));
const scenes = christmasSceneSequence(ids);
assert.deepEqual(christmasSceneSequence([]), []);
assert.deepEqual(scenes, christmasSceneSequence(ids));
assert.deepEqual(scenes.slice(0, 61), christmasSceneSequence(ids.slice(0, 61)));
for (let i = 0; i < ids.length; i++) {
    if (i % 10 === 0) assert.deepEqual(new Set(scenes.slice(i, i + 10)), new Set(CHRISTMAS_SCENES));
    assert.ok(!scenes.slice(Math.max(0, i - 6), i).includes(scenes[i]));
}
const css = (name: string) => readFileSync(new URL("../../src/themes/christmas/" + name + ".css", import.meta.url), "utf8");
const art = css("art");
for (const scene of CHRISTMAS_SCENES) {
    assert.ok(art.includes('[data-christmas-scene="' + scene + '"]'));
}
assert.doesNotMatch(css("finish"), /\.quest-ui-graphics-(fill|track)\b/);
console.log("Christmas artwork coverage, deterministic decks, spacing and Graphics isolation PASS");
