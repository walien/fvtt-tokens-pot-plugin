/** Pure pot logic: no Foundry dependency, testable with Node. */
export const SIZE = 20;

export const keyOf = (uuid) => uuid.replaceAll(".", "-");

export function remainingOf(drawn) {
  const out = new Set(drawn);
  return Array.from({ length: SIZE }, (_, i) => i + 1).filter((n) => !out.has(n));
}

/** Uniform integer in [0, max), without modulo bias. */
export function randomIndex(max) {
  const limit = Math.floor(0x100000000 / max) * max;
  const buf = new Uint32Array(1);
  do crypto.getRandomValues(buf); while (buf[0] >= limit);
  return buf[0] % max;
}

/**
 * Draws a chip. Returns null when the pot is empty.
 * mode: "manual" | "empty" | "threshold"; the pot is refilled right after the draw.
 */
export function drawChip(drawn, { mode = "empty", threshold = 5, random = randomIndex } = {}) {
  let current = drawn;
  let left = remainingOf(current);
  if (!left.length) {
    if (mode === "manual") return null;
    current = [];
    left = remainingOf(current);
  }
  const value = left[random(left.length)];
  const next = [...current, value];
  const count = left.length - 1;
  const refill = (mode === "empty" && count === 0) || (mode === "threshold" && count <= threshold);
  return { value, drawn: refill ? [] : next, remaining: refill ? SIZE : count, refilled: refill };
}

/** Parses chat input. Returns null when it is not a /pot command. */
export function parseCommand(text) {
  const m = text.trim().match(/^\/pot(?:\s+(.*))?$/is);
  if (!m) return null;
  let rest = (m[1] ?? "").trim().toLowerCase();
  if (rest === "reset") return { action: "reset" };
  if (/^reset\s+all$/.test(rest)) return { action: "resetAll" };
  if (rest === "manage") return { action: "manage" };
  const secret = /(^|\s)gm(?=\s|$)/.test(rest);
  rest = rest.replace(/(^|\s)gm(?=\s|$)/g, " ").replace(/\s+/g, "");
  if (rest && !/^([+-]\d{1,4})+$/.test(rest)) return { action: "help" };
  const modifier = (rest.match(/[+-]\d+/g) ?? []).reduce((s, n) => s + Number(n), 0);
  return { action: "draw", modifier, secret };
}
