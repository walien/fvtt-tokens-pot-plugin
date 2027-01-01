import test from "node:test";
import assert from "node:assert/strict";
import { drawChip, parseCommand, remainingOf, randomIndex } from "../scripts/pot.mjs";

test("20 draws yield 20 different chips", () => {
  for (let run = 0; run < 200; run++) {
    let drawn = []; const seen = new Set();
    for (let i = 0; i < 20; i++) { const r = drawChip(drawn, { mode: "manual" }); seen.add(r.value); drawn = r.drawn; }
    assert.equal(seen.size, 20);
    assert.equal(drawChip(drawn, { mode: "manual" }), null);
  }
});
test("automatic refill", () => {
  const nineteen = remainingOf([7]);
  assert.deepEqual(drawChip(nineteen, { mode: "empty" }), { value: 7, drawn: [], remaining: 20, refilled: true });
  const r = drawChip([...Array(14)].map((_, i) => i + 1), { mode: "threshold", threshold: 5 });
  assert.equal(r.refilled, true);
});
test("uniform draw", () => {
  const n = Array(20).fill(0);
  for (let i = 0; i < 200000; i++) n[randomIndex(20)]++;
  for (const c of n) assert.ok(Math.abs(c - 10000) < 600, String(c));
});
test("commands", () => {
  assert.equal(parseCommand("/potion"), null);
  assert.equal(parseCommand("hello"), null);
  assert.deepEqual(parseCommand("/pot"), { action: "draw", modifier: 0, secret: false });
  assert.deepEqual(parseCommand("/pot + 5 -2 gm"), { action: "draw", modifier: 3, secret: true });
  assert.equal(parseCommand("/pot reset all").action, "resetAll");
  assert.equal(parseCommand("/pot whatever").action, "help");
});
