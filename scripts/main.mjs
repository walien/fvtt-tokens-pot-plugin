import { SIZE, keyOf, remainingOf, drawChip, parseCommand } from "./pot.mjs";
import { playDraw, canAnimate } from "./animation.mjs";

const ID = "fvtt-tokens-pot-plugin";
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const setting = (k) => game.settings.get(ID, k);
const signed = (n) => (n < 0 ? `- ${-n}` : `+ ${n}`);

/* ---------- GM side: the only place where pots are modified ---------- */

let lock = Promise.resolve();
/** Runs changes one at a time so that simultaneous draws cannot overwrite each other. */
function exclusive(fn) {
  const run = lock.then(fn);
  lock = run.catch(() => {});
  return run;
}

async function savePots(mutate) {
  const pots = foundry.utils.deepClone(setting("pots"));
  const result = mutate(pots);
  await game.settings.set(ID, "pots", pots);
  return result;
}

async function handleDraw({ actorUuid, modifier, secret }, { user } = {}) {
  if (!game.user.isActiveGM || !user) return { error: "Request denied." };
  const actor = await fromUuid(String(actorUuid));
  if (actor?.documentName !== "Actor") return { error: "Character not found." };
  // Permissions are checked here, not on the player's client.
  if (!actor.testUserPermission(user, "OWNER")) return { error: `You do not control ${actor.name}.` };
  const mod = Number.isSafeInteger(modifier) ? modifier : 0;

  return exclusive(async () => {
    const key = keyOf(actor.uuid);
    const name = actor.token?.name ?? actor.name;
    const current = setting("pots")[key]?.drawn ?? [];
    const res = drawChip(current, { mode: setting("resetMode"), threshold: setting("threshold") });
    if (!res) return { error: `${name}'s pot is empty. The GM must reset it.` };
    await savePots((pots) => {
      pots[key] = { uuid: actor.uuid, name, img: actor.token?.texture?.src ?? actor.img, drawn: res.drawn };
    });
    await postCard(actor, name, user, res, mod, !!secret);
    return { ok: true };
  });
}

async function handleReset({ key }, { user } = {}) {
  if (!game.user.isActiveGM || !user?.isGM) return { error: "Only the GM can reset pots." };
  return exclusive(() => savePots((pots) => {
    for (const k of key ? [key] : Object.keys(pots)) if (pots[k]) pots[k].drawn = [];
    return { ok: true };
  }));
}

async function postCard(actor, name, user, res, mod, secret) {
  const cls = CONFIG.ChatMessage.documentClass;
  const tone = res.value === SIZE ? " tpot-max" : res.value === 1 ? " tpot-min" : "";
  const info = [];
  if (res.refilled) info.push("Pot refilled");
  else if (setting("showRemaining")) info.push(`${res.remaining} chip${res.remaining === 1 ? "" : "s"} left in the pot`);
  const content = `<div class="tpot-card${tone}"><div class="tpot-result">
    <span class="tpot-chip">${res.value}</span>
    ${mod ? `<span class="tpot-mod">${signed(mod)} =</span><strong class="tpot-total">${res.value + mod}</strong>` : ""}
    </div><div class="tpot-info">${esc(info.join(" · "))}</div></div>`;
  const data = {
    author: game.user.id,
    speaker: { ...cls.getSpeaker({ actor, token: actor.token ?? undefined }), alias: name },
    flavor: `Chip draw (${esc(user.name)})`,
    content,
    flags: { [ID]: { value: res.value, name } }
  };
  if (CONFIG.sounds?.dice) data.sound = CONFIG.sounds.dice;
  if (secret) data.whisper = [...new Set([...game.users.filter((u) => u.isGM).map((u) => u.id), user.id])];
  await cls.create(data);
}

/** Removes the pots of a deleted token, actor or scene. */
function purge(doc) {
  if (!game.user.isActiveGM) return;
  const match = (p) => p.uuid === doc.uuid || p.uuid.startsWith(`${doc.uuid}.`);
  if (!Object.values(setting("pots")).some(match)) return;
  exclusive(() => savePots((pots) => {
    for (const [k, p] of Object.entries(pots)) if (match(p)) delete pots[k];
  }));
}

/* ---------- Player side: players ask, the GM client executes ---------- */

async function ask(action, data) {
  const gm = game.users.activeGM;
  if (!gm) return void ui.notifications.warn("No GM is connected: pots are unavailable.");
  try {
    const res = gm.id === game.user.id
      ? await (action === "draw" ? handleDraw : handleReset)(data, { user: game.user })
      : await gm.query(`${ID}.${action}`, data, { timeout: 10000 });
    if (res?.error) ui.notifications.warn(res.error);
    return res;
  } catch (err) {
    console.error(`${ID} |`, err);
    ui.notifications.error("The GM client did not answer the request.");
  }
}

function currentActor() {
  const selected = canvas?.tokens?.controlled ?? [];
  if (selected.length > 1) return void ui.notifications.warn("Select a single token.");
  const actor = selected[0]?.actor ?? game.user.character;
  if (!actor) ui.notifications.warn("Select a token, or assign a character to your user.");
  return actor;
}

async function draw({ actor = currentActor(), modifier = 0, secret = false } = {}) {
  if (actor) return ask("draw", { actorUuid: actor.uuid, modifier, secret });
}

async function resetAll() {
  const ok = await foundry.applications.api.DialogV2.confirm({
    window: { title: "Reset pots" },
    content: "<p>Put every chip back into every pot?</p>"
  });
  if (ok) return ask("reset", {});
}

function runCommand(cmd) {
  if (cmd.action === "draw") return draw(cmd);
  if (cmd.action === "help") return ui.notifications.info("Usage: /pot, /pot +5, /pot gm, /pot reset, /pot reset all, /pot manage");
  if (!game.user.isGM) return ui.notifications.warn("This command is for the GM only.");
  if (cmd.action === "manage") return openManager();
  if (cmd.action === "resetAll") return resetAll();
  const actor = currentActor();
  if (actor) return ask("reset", { key: keyOf(actor.uuid) })
    .then((r) => r?.ok && ui.notifications.info(`${actor.name}'s pot has been reset.`));
}

/* ---------- GM window ---------- */

let manager;
let PotManager;
function openManager() {
  manager ??= new PotManager();
  return manager.render({ force: true });
}

function defineManager() {
  PotManager = class extends foundry.applications.api.ApplicationV2 {
    static DEFAULT_OPTIONS = {
      id: "tpot-manager",
      classes: ["tpot-manager"],
      window: { title: "Chip pots", icon: "fa-solid fa-jar", resizable: true },
      position: { width: 480, height: 560 },
      actions: {
        resetPot: (_event, target) => ask("reset", { key: target.dataset.key }),
        resetAll: () => resetAll()
      }
    };

    async _renderHTML() {
      const rows = Object.entries(setting("pots")).sort((a, b) => a[1].name.localeCompare(b[1].name)).map(([key, pot]) => {
        const left = new Set(remainingOf(pot.drawn));
        const chips = Array.from({ length: SIZE }, (_, i) => `<span class="tpot-mini${left.has(i + 1) ? "" : " tpot-out"}">${i + 1}</span>`).join("");
        return `<section class="tpot-row"><header><img src="${esc(pot.img)}" alt=""><strong>${esc(pot.name)}</strong><span>${left.size}/${SIZE}</span>
          <button type="button" data-action="resetPot" data-key="${esc(key)}">Reset</button></header><div class="tpot-minis">${chips}</div></section>`;
      });
      return rows.length
        ? `${rows.join("")}<button type="button" data-action="resetAll">Reset all</button>`
        : "<p>No pots yet. A pot is created on a character's first draw.</p>";
    }

    _replaceHTML(result, content) {
      const top = content.scrollTop;
      content.innerHTML = result;
      content.scrollTop = top;
    }
  };
}

/* ---------- Foundry hooks ---------- */

Hooks.once("init", () => {
  defineManager();
  const world = (key, data) => game.settings.register(ID, key, { scope: "world", config: true, ...data });
  // World-scoped setting: the server rejects any write coming from a player.
  world("pots", { config: false, type: Object, default: {}, onChange: () => manager?.rendered && manager.render() });
  world("resetMode", {
    name: "Pot refill", type: String, default: "empty",
    choices: { manual: "Manual, by the GM", empty: "When the pot is empty", threshold: "When N chips are left" }
  });
  world("threshold", {
    name: "Threshold N", hint: "Only used with the \"When N chips are left\" option.",
    type: Number, default: 5, range: { min: 1, max: 19, step: 1 }
  });
  world("showRemaining", { name: "Show the number of chips left in chat", type: Boolean, default: true });
  game.settings.register(ID, "animate", { name: "Show the draw animation", scope: "client", config: true, type: Boolean, default: true });

  CONFIG.queries[`${ID}.draw`] = handleDraw;
  CONFIG.queries[`${ID}.reset`] = handleReset;
  // For macros: game.modules.get("fvtt-tokens-pot-plugin").api.draw({ modifier: 5 })
  game.modules.get(ID).api = { draw, openManager };
});

Hooks.on("chatMessage", (_log, message) => {
  // In v14 the input may arrive as HTML (<p>/pot</p>).
  const text = new DOMParser().parseFromString(message, "text/html").body.textContent;
  const cmd = parseCommand(text);
  if (!cmd) return;
  runCommand(cmd);
  return false;
});

Hooks.on("getSceneControlButtons", (controls) => {
  const tools = controls.tokens?.tools;
  if (!tools) return;
  const order = Object.keys(tools).length;
  tools.tpotDraw = { name: "tpotDraw", title: "Draw a chip", icon: "fa-solid fa-coins", button: true, order, onChange: () => draw() };
  if (game.user.isGM) tools.tpotManage = { name: "tpotManage", title: "Manage pots", icon: "fa-solid fa-jar", button: true, order: order + 1, onChange: () => openManager() };
});

const pending = new Set();
const elementsOf = (id) => document.querySelectorAll(`[data-message-id="${id}"]`);

Hooks.on("createChatMessage", async (message) => {
  const flag = message.flags?.[ID];
  // Genuine cards are authored by a GM: a card forged by a player is not animated.
  if (!flag || !message.author?.isGM || !message.visible || !setting("animate") || !canAnimate()) return;
  pending.add(message.id);
  elementsOf(message.id).forEach((n) => n.classList.add("tpot-pending"));
  await playDraw(flag);
  pending.delete(message.id);
  elementsOf(message.id).forEach((n) => n.classList.remove("tpot-pending"));
});

Hooks.on("renderChatMessageHTML", (message, html) => {
  if (pending.has(message.id)) html.classList.add("tpot-pending");
  if (message.flags?.[ID] && !message.author?.isGM) html.classList.add("tpot-forged");
});

for (const type of ["Token", "Actor", "Scene"]) Hooks.on(`delete${type}`, purge);
