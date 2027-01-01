import { SIZE, keyOf, remainingOf, drawToken, parseCommand } from "./pot.mjs";
import { playDraw, canAnimate } from "./animation.mjs";

const ID = "pot-de-jetons";
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const setting = (k) => game.settings.get(ID, k);
const signed = (n) => (n < 0 ? `- ${-n}` : `+ ${n}`);

/* ---------- Côté MJ : seul endroit où les pots sont modifiés ---------- */

let lock = Promise.resolve();
/** Exécute les modifications une par une : deux tirages simultanés ne se marchent pas dessus. */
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
  if (!game.user.isActiveGM || !user) return { error: "Demande refusée." };
  const actor = await fromUuid(String(actorUuid));
  if (actor?.documentName !== "Actor") return { error: "Personnage introuvable." };
  // Le contrôle des droits se fait ici, pas chez le joueur.
  if (!actor.testUserPermission(user, "OWNER")) return { error: `Tu ne contrôles pas ${actor.name}.` };
  const mod = Number.isSafeInteger(modifier) ? modifier : 0;

  return exclusive(async () => {
    const key = keyOf(actor.uuid);
    const name = actor.token?.name ?? actor.name;
    const current = setting("pots")[key]?.drawn ?? [];
    const res = drawToken(current, { mode: setting("resetMode"), threshold: setting("threshold") });
    if (!res) return { error: `Le pot de ${name} est vide. Le MJ doit le réinitialiser.` };
    await savePots((pots) => {
      pots[key] = { uuid: actor.uuid, name, img: actor.token?.texture?.src ?? actor.img, drawn: res.drawn };
    });
    await postCard(actor, name, user, res, mod, !!secret);
    return { ok: true };
  });
}

async function handleReset({ key }, { user } = {}) {
  if (!game.user.isActiveGM || !user?.isGM) return { error: "Seul le MJ peut réinitialiser les pots." };
  return exclusive(() => savePots((pots) => {
    for (const k of key ? [key] : Object.keys(pots)) if (pots[k]) pots[k].drawn = [];
    return { ok: true };
  }));
}

async function postCard(actor, name, user, res, mod, secret) {
  const cls = CONFIG.ChatMessage.documentClass;
  const tone = res.value === SIZE ? " pdj-max" : res.value === 1 ? " pdj-min" : "";
  const info = [];
  if (res.refilled) info.push("Pot reconstitué");
  else if (setting("showRemaining")) info.push(`${res.remaining} jeton${res.remaining > 1 ? "s" : ""} dans le pot`);
  const content = `<div class="pdj-card${tone}"><div class="pdj-result">
    <span class="pdj-chip">${res.value}</span>
    ${mod ? `<span class="pdj-mod">${signed(mod)} =</span><strong class="pdj-total">${res.value + mod}</strong>` : ""}
    </div><div class="pdj-info">${esc(info.join(" · "))}</div></div>`;
  const data = {
    author: game.user.id,
    speaker: { ...cls.getSpeaker({ actor, token: actor.token ?? undefined }), alias: name },
    flavor: `Tirage d'un jeton (${esc(user.name)})`,
    content,
    flags: { [ID]: { value: res.value, name } }
  };
  if (CONFIG.sounds?.dice) data.sound = CONFIG.sounds.dice;
  if (secret) data.whisper = [...new Set([...game.users.filter((u) => u.isGM).map((u) => u.id), user.id])];
  await cls.create(data);
}

/** Supprime les pots d'un token, d'un acteur ou d'une scène effacés. */
function purge(doc) {
  if (!game.user.isActiveGM) return;
  const match = (p) => p.uuid === doc.uuid || p.uuid.startsWith(`${doc.uuid}.`);
  if (!Object.values(setting("pots")).some(match)) return;
  exclusive(() => savePots((pots) => {
    for (const [k, p] of Object.entries(pots)) if (match(p)) delete pots[k];
  }));
}

/* ---------- Côté joueur : on demande, le MJ exécute ---------- */

async function ask(action, data) {
  const gm = game.users.activeGM;
  if (!gm) return void ui.notifications.warn("Aucun MJ connecté : le tirage est impossible.");
  try {
    const res = gm.id === game.user.id
      ? await (action === "draw" ? handleDraw : handleReset)(data, { user: game.user })
      : await gm.query(`${ID}.${action}`, data, { timeout: 10000 });
    if (res?.error) ui.notifications.warn(res.error);
    return res;
  } catch (err) {
    console.error(`${ID} |`, err);
    ui.notifications.error("Le MJ n'a pas répondu à la demande.");
  }
}

function currentActor() {
  const selected = canvas?.tokens?.controlled ?? [];
  if (selected.length > 1) return void ui.notifications.warn("Sélectionne un seul token.");
  const actor = selected[0]?.actor ?? game.user.character;
  if (!actor) ui.notifications.warn("Sélectionne un token, ou associe un personnage à ton utilisateur.");
  return actor;
}

async function draw({ actor = currentActor(), modifier = 0, secret = false } = {}) {
  if (actor) return ask("draw", { actorUuid: actor.uuid, modifier, secret });
}

async function resetAll() {
  const ok = await foundry.applications.api.DialogV2.confirm({
    window: { title: "Réinitialiser les pots" },
    content: "<p>Remettre tous les jetons dans tous les pots ?</p>"
  });
  if (ok) return ask("reset", {});
}

function runCommand(cmd) {
  if (cmd.action === "draw") return draw(cmd);
  if (cmd.action === "help") return ui.notifications.info("Usage : /pot, /pot +5, /pot mj, /pot reset, /pot reset tous, /pot gestion");
  if (!game.user.isGM) return ui.notifications.warn("Commande réservée au MJ.");
  if (cmd.action === "manage") return openManager();
  if (cmd.action === "resetAll") return resetAll();
  const actor = currentActor();
  if (actor) return ask("reset", { key: keyOf(actor.uuid) })
    .then((r) => r?.ok && ui.notifications.info(`Pot de ${actor.name} réinitialisé.`));
}

/* ---------- Fenêtre du MJ ---------- */

let manager;
let PotManager;
function openManager() {
  manager ??= new PotManager();
  return manager.render({ force: true });
}

function defineManager() {
  PotManager = class extends foundry.applications.api.ApplicationV2 {
    static DEFAULT_OPTIONS = {
      id: "pdj-manager",
      classes: ["pdj-manager"],
      window: { title: "Pots de jetons", icon: "fa-solid fa-jar", resizable: true },
      position: { width: 480, height: 560 },
      actions: {
        resetPot: (_event, target) => ask("reset", { key: target.dataset.key }),
        resetAll: () => resetAll()
      }
    };

    async _renderHTML() {
      const rows = Object.entries(setting("pots")).sort((a, b) => a[1].name.localeCompare(b[1].name)).map(([key, pot]) => {
        const left = new Set(remainingOf(pot.drawn));
        const chips = Array.from({ length: SIZE }, (_, i) => `<span class="pdj-mini${left.has(i + 1) ? "" : " pdj-out"}">${i + 1}</span>`).join("");
        return `<section class="pdj-row"><header><img src="${esc(pot.img)}" alt=""><strong>${esc(pot.name)}</strong><span>${left.size}/${SIZE}</span>
          <button type="button" data-action="resetPot" data-key="${esc(key)}">Réinitialiser</button></header><div class="pdj-minis">${chips}</div></section>`;
      });
      return rows.length
        ? `${rows.join("")}<button type="button" data-action="resetAll">Tout réinitialiser</button>`
        : "<p>Aucun pot pour l'instant. Il se crée au premier tirage d'un personnage.</p>";
    }

    _replaceHTML(result, content) {
      const top = content.scrollTop;
      content.innerHTML = result;
      content.scrollTop = top;
    }
  };
}

/* ---------- Branchements Foundry ---------- */

Hooks.once("init", () => {
  defineManager();
  const world = (key, data) => game.settings.register(ID, key, { scope: "world", config: true, ...data });
  // Réglage "monde" : le serveur refuse toute écriture venant d'un joueur.
  world("pots", { config: false, type: Object, default: {}, onChange: () => manager?.rendered && manager.render() });
  world("resetMode", {
    name: "Réinitialisation du pot", type: String, default: "empty",
    choices: { manual: "Manuelle, par le MJ", empty: "Quand le pot est vide", threshold: "Quand il reste N jetons" }
  });
  world("threshold", {
    name: "Seuil N", hint: "Utilisé seulement avec « Quand il reste N jetons ».",
    type: Number, default: 5, range: { min: 1, max: 19, step: 1 }
  });
  world("showRemaining", { name: "Afficher le nombre de jetons restants dans le chat", type: Boolean, default: true });
  game.settings.register(ID, "animate", { name: "Afficher l'animation", scope: "client", config: true, type: Boolean, default: true });

  CONFIG.queries[`${ID}.draw`] = handleDraw;
  CONFIG.queries[`${ID}.reset`] = handleReset;
  // Pour les macros : game.modules.get("pot-de-jetons").api.draw({ modifier: 5 })
  game.modules.get(ID).api = { draw, openManager };
});

Hooks.on("chatMessage", (_log, message) => {
  // En v14 la saisie peut arriver sous forme de HTML (<p>/pot</p>).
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
  tools.pdjDraw = { name: "pdjDraw", title: "Tirer un jeton", icon: "fa-solid fa-coins", button: true, order, onChange: () => draw() };
  if (game.user.isGM) tools.pdjManage = { name: "pdjManage", title: "Gérer les pots", icon: "fa-solid fa-jar", button: true, order: order + 1, onChange: () => openManager() };
});

const pending = new Set();
const elementsOf = (id) => document.querySelectorAll(`[data-message-id="${id}"]`);

Hooks.on("createChatMessage", async (message) => {
  const flag = message.flags?.[ID];
  // Les vraies cartes sont écrites par un MJ : une carte forgée par un joueur n'est pas animée.
  if (!flag || !message.author?.isGM || !message.visible || !setting("animate") || !canAnimate()) return;
  pending.add(message.id);
  elementsOf(message.id).forEach((n) => n.classList.add("pdj-pending"));
  await playDraw(flag);
  pending.delete(message.id);
  elementsOf(message.id).forEach((n) => n.classList.remove("pdj-pending"));
});

Hooks.on("renderChatMessageHTML", (message, html) => {
  if (pending.has(message.id)) html.classList.add("pdj-pending");
  if (message.flags?.[ID] && !message.author?.isGM) html.classList.add("pdj-forged");
});

for (const type of ["Token", "Actor", "Scene"]) Hooks.on(`delete${type}`, purge);
