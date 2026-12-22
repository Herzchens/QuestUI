import assert from "node:assert/strict";

import { advance, createDepth, deposit, type Drift, type Flake, lip, sweep } from "../../src/themes/christmas/ultra/snow";

const edge: Drift = { x: 10, y: 80, width: 300, height: 120, cap: 10, inset: 10, depth: createDepth(300, 10), inList: true };
const flakes: Flake[] = [];
assert.equal(lip(edge, 0), 10);
assert.equal(lip(edge, 150), 0);
assert.equal(sweep(edge, 100, 80, 1, 0, .02, flakes), false);
assert.equal(sweep(edge, 300, 180, 290, 0, .02, flakes), false);
assert.ok(sweep(edge, 300, 80, 290, 0, .02, flakes));
assert.ok(flakes.length > 0 && flakes.length <= 420);
assert.ok(edge.depth[50] < 1);
const particle = flakes[0];
assert.ok(particle.vy < 0);
for (let i = 0; i < 60; i++) advance(particle, 1 / 60, 0);
assert.ok(particle.vy > 0);
for (let i = 0; i < 100; i++) deposit(edge, 50, .5);
assert.ok(edge.depth[50] > 1 && edge.depth.every(n => n >= 0 && n <= edge.cap));
console.log("Snow lip, slow input, swipe, gravity and bounded settling PASS");

const full = Array<Flake>(420).fill({ ...particle, x: -100 });
const original = edge.depth.slice();
assert.equal(sweep(edge, 300, 80, 290, 0, .01, full), false);
assert.deepEqual(edge.depth, original);
const clumps: Flake[] = [];
assert.ok(sweep(edge, 300, 80, 290, 0, .01, clumps));
const cleared = original.reduce((sum, n, i) => sum + (n - edge.depth[i]) * 3, 0);
const flying = clumps.reduce((sum, f) => sum + Math.PI * f.size ** 2, 0);
assert.ok(Math.abs(cleared - flying) < .001);
