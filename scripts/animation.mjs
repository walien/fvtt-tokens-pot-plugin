const POT = (id, side) => {
  const body = "M30 62 C4 96 10 168 50 178 L130 178 C170 168 176 96 150 62 Z";
  return side === "back"
    ? `<svg viewBox="0 0 180 190"><ellipse cx="90" cy="50" rx="66" ry="17" fill="#1b100b"/><ellipse cx="90" cy="50" rx="66" ry="17" fill="none" stroke="#8f4f2c" stroke-width="7"/></svg>`
    : `<svg viewBox="0 0 180 190"><defs><linearGradient id="${id}" x1="0" x2="1"><stop offset="0" stop-color="#6f351c"/><stop offset=".35" stop-color="#c67a48"/><stop offset=".6" stop-color="#a95d33"/><stop offset="1" stop-color="#52240f"/></linearGradient></defs>
       <path d="${body}" fill="url(#${id})"/><path d="M24 50 A66 17 0 0 0 156 50 L153 64 A64 17 0 0 1 27 64 Z" fill="#b96d3f"/>
       <path d="M14 106 Q90 132 166 106 M12 122 Q90 148 168 122" fill="none" stroke="#efcf9a" stroke-width="3" opacity=".75"/>
       <path d="M24 117 l10 -5 8 11 10 -6 8 11 11 -7 9 10 10 -10 11 7 8 -11 10 6 8 -11 10 5" fill="none" stroke="#efcf9a" stroke-width="2.5" opacity=".75"/></svg>`;
};

let queue = Promise.resolve();
let waiting = 0;
let uid = 0;

export const canAnimate = () =>
  !document.hidden && waiting < 3 && !matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Les animations se suivent, elles ne se superposent pas. */
export function playDraw(data) {
  waiting++;
  const run = queue.then(() => Promise.race([
    animate(data),
    new Promise((r) => setTimeout(r, 6000))
  ])).catch((e) => console.error("pot-de-jetons |", e)).finally(() => {
    waiting--;
    document.querySelectorAll(".pdj-overlay").forEach((n) => n.remove());
  });
  queue = run;
  return run;
}

async function animate({ value, name }) {
  const n = ++uid;
  const el = document.createElement("div");
  el.className = `pdj-overlay${value === 20 ? " pdj-max" : value === 1 ? " pdj-min" : ""}`;
  el.innerHTML = `<div class="pdj-stage">
    <div class="pdj-name"></div>
    <div class="pdj-pot pdj-source pdj-back">${POT("", "back")}</div>
    <div class="pdj-pot pdj-discard pdj-back">${POT("", "back")}</div>
    <div class="pdj-glow"></div>
    <div class="pdj-token"><div class="pdj-coin"><div class="pdj-face pdj-verso">?</div><div class="pdj-face pdj-recto">${Number(value)}</div></div></div>
    <div class="pdj-pot pdj-source pdj-front">${POT(`pdjA${n}`, "front")}</div>
    <div class="pdj-pot pdj-discard pdj-front">${POT(`pdjB${n}`, "front")}</div>
  </div>`;
  el.querySelector(".pdj-name").textContent = name;
  document.body.append(el);
  const $ = (s) => el.querySelector(s);
  const go = (node, frames, opts) => node.animate(frames, { fill: "forwards", easing: "ease-in-out", ...opts }).finished;
  const token = $(".pdj-token");
  const coin = $(".pdj-coin");
  const at = (x, y, s) => ({ transform: `translate(${x}px, ${y}px) scale(${s})` });

  await go(el, [{ opacity: 0 }, { opacity: 1 }], { duration: 200 });
  await Promise.all([...el.querySelectorAll(".pdj-source")].map((p) => go(p,
    [0, -7, 6, -6, 7, -4, 3, 0].map((d) => ({ transform: `rotate(${d}deg)` })), { duration: 650 })));
  // Le jeton sort du pot, se retourne et s'agrandit au centre.
  await Promise.all([
    go(token, [at(-170, 110, 0.7), { ...at(-165, -60, 0.9), offset: 0.4 }, at(0, -50, 1.9)], { duration: 950 }),
    go(coin, [{ transform: "rotateY(0deg)" }, { transform: "rotateY(900deg)" }], { duration: 950, easing: "ease-out" })
  ]);
  go($(".pdj-glow"), [{ opacity: 0, transform: "scale(.4)" }, { opacity: 1, transform: "scale(1)" }], { duration: 250 });
  await new Promise((r) => setTimeout(r, 1000));
  go($(".pdj-glow"), [{ opacity: 1 }, { opacity: 0 }], { duration: 200 });
  // Puis il tombe dans la défausse.
  await go(token, [at(0, -50, 1.9), { ...at(165, -75, 0.9), offset: 0.6 }, at(170, 110, 0.7)], { duration: 600 });
  await go(el, [{ opacity: 1 }, { opacity: 0 }], { duration: 250 });
}
