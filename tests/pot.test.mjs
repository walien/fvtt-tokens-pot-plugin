import test from "node:test";
import assert from "node:assert/strict";
import { drawToken, parseCommand, remainingOf, randomIndex } from "../scripts/pot.mjs";

test("20 tirages donnent 20 jetons différents", () => {
  for (let run = 0; run < 200; run++) {
    let drawn = []; const seen = new Set();
    for (let i = 0; i < 20; i++) { const r = drawToken(drawn, { mode: "manual" }); seen.add(r.value); drawn = r.drawn; }
    assert.equal(seen.size, 20);
    assert.equal(drawToken(drawn, { mode: "manual" }), null);
  }
});
test("reconstitution automatique", () => {
  const nineteen = remainingOf([7]);
  assert.deepEqual(drawToken(nineteen, { mode: "empty" }), { value: 7, drawn: [], remaining: 20, refilled: true });
  const r = drawToken([...Array(14)].map((_, i) => i + 1), { mode: "threshold", threshold: 5 });
  assert.equal(r.refilled, true);
});
test("tirage uniforme", () => {
  const n = Array(20).fill(0);
  for (let i = 0; i < 200000; i++) n[randomIndex(20)]++;
  for (const c of n) assert.ok(Math.abs(c - 10000) < 600, String(c));
});
test("commandes", () => {
  assert.equal(parseCommand("/potion"), null);
  assert.equal(parseCommand("bonjour"), null);
  assert.deepEqual(parseCommand("/pot"), { action: "draw", modifier: 0, secret: false });
  assert.deepEqual(parseCommand("/pot + 5 -2 mj"), { action: "draw", modifier: 3, secret: true });
  assert.equal(parseCommand("/pot reset tous").action, "resetAll");
  assert.equal(parseCommand("/pot blabla").action, "help");
});
