/** Logique pure du pot : aucune dépendance à Foundry, testable avec Node. */
export const SIZE = 20;

export const keyOf = (uuid) => uuid.replaceAll(".", "-");

export function remainingOf(drawn) {
  const out = new Set(drawn);
  return Array.from({ length: SIZE }, (_, i) => i + 1).filter((n) => !out.has(n));
}

/** Entier uniforme dans [0, max[, sans biais de modulo. */
export function randomIndex(max) {
  const limit = Math.floor(0x100000000 / max) * max;
  const buf = new Uint32Array(1);
  do crypto.getRandomValues(buf); while (buf[0] >= limit);
  return buf[0] % max;
}

/**
 * Tire un jeton. Renvoie null si le pot est vide.
 * mode : "manual" | "empty" | "threshold" ; le pot se reconstitue juste après le tirage.
 */
export function drawToken(drawn, { mode = "empty", threshold = 5, random = randomIndex } = {}) {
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

/** Analyse la saisie du chat. Renvoie null si ce n'est pas une commande /pot. */
export function parseCommand(text) {
  const m = text.trim().match(/^\/pot(?:\s+(.*))?$/is);
  if (!m) return null;
  let rest = (m[1] ?? "").trim().toLowerCase();
  if (rest === "reset") return { action: "reset" };
  if (/^reset\s+(tous|tout|all)$/.test(rest)) return { action: "resetAll" };
  if (rest === "gestion") return { action: "manage" };
  const secret = /(^|\s)(mj|gm)(?=\s|$)/.test(rest);
  rest = rest.replace(/(^|\s)(mj|gm)(?=\s|$)/g, " ").replace(/\s+/g, "");
  if (rest && !/^([+-]\d{1,4})+$/.test(rest)) return { action: "help" };
  const modifier = (rest.match(/[+-]\d+/g) ?? []).reduce((s, n) => s + Number(n), 0);
  return { action: "draw", modifier, secret };
}
