// SPDX-License-Identifier: MIT
// scene_demo.mjs — an animation page for a fitted SSR scene.
//
//   node storm/tools/scene_demo.mjs <scene_model.js> <fitted.scene> <out.html> [title]
//
// The page carries the scene model compiled from Ranger (EvgSceneModel.rgr)
// and the fitted scene text; the sliders change rig parameters and the
// model rebuilds the drawing, so the page draws with the same code the
// fitter used.
import { readFileSync, writeFileSync } from "node:fs";

const [modelPath, scenePath, outPath, title = "SSR"] = process.argv.slice(2);
if (!outPath) {
  console.error("usage: scene_demo.mjs <scene_model.js> <fitted.scene> <out.html> [title]");
  process.exit(1);
}
const model = readFileSync(modelPath, "utf8");
const sceneText = readFileSync(scenePath, "utf8");

const html = `<!doctype html>
<html lang="fi">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title} rig</title>
<style>
  :root { --bg: #f6f5f2; --fg: #1d1d1f; --muted: #6b6b70; --card: #ffffff; --line: #e2e0dc; --accent: #2a5bd7; }
  @media (prefers-color-scheme: dark) {
    :root:not([data-theme="light"]) { --bg: #161618; --fg: #ececee; --muted: #9a9aa2; --card: #212124; --line: #333338; --accent: #7aa2ff; }
  }
  :root[data-theme="dark"] { --bg: #161618; --fg: #ececee; --muted: #9a9aa2; --card: #212124; --line: #333338; --accent: #7aa2ff; }
  * { box-sizing: border-box; }
  body { margin: 0; background: var(--bg); color: var(--fg); font: 15px/1.45 system-ui, -apple-system, "Segoe UI", sans-serif; }
  main { max-width: 900px; margin: 0 auto; padding: 20px 16px 40px; }
  h1 { font-size: 20px; margin: 0 0 4px; }
  p.lead { margin: 0 0 16px; color: var(--muted); }
  .wrap { display: grid; grid-template-columns: minmax(0, 1fr) 280px; gap: 16px; align-items: start; }
  @media (max-width: 720px) { .wrap { grid-template-columns: 1fr; } }
  .stage { background: var(--card); border: 1px solid var(--line); border-radius: 12px; padding: 12px; }
  .stage svg { width: 100%; height: auto; display: block; }
  .stage.structure g:not(#structure) path { fill-opacity: 0.55; }
  .panel { background: var(--card); border: 1px solid var(--line); border-radius: 12px; padding: 14px; }
  label { display: block; margin: 0 0 12px; font-size: 13px; color: var(--muted); }
  label span { color: var(--fg); float: right; font-variant-numeric: tabular-nums; }
  input[type=range] { width: 100%; accent-color: var(--accent); }
  .buttons { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 4px; }
  button { font: inherit; font-size: 13px; padding: 6px 12px; border-radius: 8px; border: 1px solid var(--line); background: var(--bg); color: var(--fg); cursor: pointer; }
  button.on { background: var(--accent); color: #fff; border-color: var(--accent); }
  details { margin-top: 16px; }
  pre { white-space: pre-wrap; word-break: break-word; font-size: 12px; background: var(--card); border: 1px solid var(--line); border-radius: 8px; padding: 10px; overflow-x: auto; }
</style>
</head>
<body>
<main>
  <h1>${title}</h1>
  <p class="lead">Semantic Stroke Reconstruction: the drawing is a program of named objects. The sliders change rig parameters and the scene model rebuilds the picture; the detail slider paints only the first primitives of the progressive order.</p>
  <div class="wrap">
    <div class="stage" id="stage"></div>
    <div class="panel" id="panel"></div>
  </div>
  <details><summary>Scene program</summary><pre id="src"></pre></details>
</main>
<script>
${model}
</script>
<script>
const SCENE_TEXT = ${JSON.stringify(sceneText)};
const scene = EvgScene.parse(SCENE_TEXT);
const SCALE = 4;
scene.buildAll(SCALE);
const stage = document.getElementById("stage");
const panel = document.getElementById("panel");
document.getElementById("src").textContent = SCENE_TEXT;

const byType = (t) => scene.objects.filter((o) => o.type === t);
const base = new Map();
for (const o of scene.objects) {
  const m = {};
  o.keys.forEach((k, i) => (m[k] = o.vals[i]));
  base.set(o.name, m);
}
const SPINE = new Set(["ear", "tail", "wing", "limb", "leaf", "beak"]);
const eyes = byType("eye"), ears = scene.objects.filter((o) => SPINE.has(o.type)), mouths = scene.objects.filter((o) => o.type === "mouth" || o.type === "muzzle"), brows = byType("brow");
const head = scene.objects.find((o) => o.type === "head");

// the primitive budget: all painted parts of the progressive order
scene.budget = -1;
scene.buildAll(SCALE);
const FULL = scene.visibleCount();
const REST = { open: 1, gazeX: 0, gazeY: 0, smile: 0, mouth: 1, ears: 0, brows: 0, tilt: 0, shade: 1, budget: FULL, walk: 0, step: 0 };
const state = { ...REST };
function apply() {
  // the walk cycle is read from the structure (EvgScene.walkPose): legs
  // lift, the body sways and bobs, arms and tail swing, surfaces sway
  scene.restPose();
  for (const e of eyes) {
    const b = base.get(e.name);
    e.put("open", state.open);
    e.put("gazeX", Math.max(-1, Math.min(1, b.gazeX + state.gazeX)));
    e.put("gazeY", Math.max(-1, Math.min(1, b.gazeY + state.gazeY)));
  }
  for (const m of mouths) {
    const b = base.get(m.name);
    m.put("smile", state.smile);
    m.put("open", state.mouth);
  }
  for (const e of ears) {
    // ears on the left of the head swing the other way
    const left = head ? e.get("p0x") < head.get("cx") : true;
    e.put("swing", left ? state.ears : -state.ears);
  }
  for (const b of brows) b.put("lift", state.brows);
  if (head) head.put("rot", state.tilt);
  scene.shadeStrength = state.shade;
  scene.budget = state.budget >= FULL ? -1 : Math.round(state.budget);
  if (state.step > 0) scene.walkPose(state.walk, state.step);
  scene.buildAll(SCALE);
  let svg = scene.toSvg(false);
  if (structure) svg = svg.replace("</svg>", scene.structureSvg() + "</svg>");
  stage.innerHTML = svg;
}
let structure = false;

const sliders = [
  ["open", "Silmät auki", 0, 1, 0.01],
  ["gazeX", "Katse sivulle", -1, 1, 0.01],
  ["gazeY", "Katse ylös/alas", -1, 1, 0.01],
  ["smile", "Hymy", -2, 4, 0.1],
  ["mouth", "Suu auki", 0.05, 1.5, 0.01],
  ["ears", "Korvat", -25, 25, 0.5],
  ["brows", "Kulmat", -2, 3, 0.1],
  ["tilt", "Pään kallistus", -15, 15, 0.5],
  ["shade", "Varjostus", 0, 1, 0.01],
  ["budget", "Tarkkuus (primitiivejä)", 1, FULL, 1],
  ["walk", "Kävelyvaihe", 0, 1, 0.01],
  ["step", "Askeleen koko", 0, 1.6, 0.05],
];
const inputs = {};
for (const [key, label, min, max, step] of sliders) {
  const l = document.createElement("label");
  l.innerHTML = label + ' <span id="v_' + key + '"></span><input type="range">';
  const inp = l.querySelector("input");
  Object.assign(inp, { min, max, step, value: state[key] });
  inp.addEventListener("input", () => { state[key] = +inp.value; show(); apply(); });
  inputs[key] = inp;
  panel.appendChild(l);
}
function show() {
  for (const k in inputs) {
    inputs[k].value = state[k];
    document.getElementById("v_" + k).textContent = k === "budget" ? String(Math.round(state[k])) : (+state[k]).toFixed(2);
  }
}
const btns = document.createElement("div");
btns.className = "buttons";
panel.appendChild(btns);
function button(text, fn) {
  const b = document.createElement("button");
  b.textContent = text;
  b.addEventListener("click", () => fn(b));
  btns.appendChild(b);
  return b;
}
let blinking = false;
function blink() {
  if (blinking) return;
  blinking = true;
  const keep = state.open, t0 = performance.now();
  (function step(t) {
    const u = Math.min(1, (t - t0) / 220);
    state.open = keep * Math.abs(1 - 2 * u);
    apply();
    if (u < 1) requestAnimationFrame(step); else { state.open = keep; apply(); show(); blinking = false; }
  })(t0);
}
button("Räpäytä", blink);
button("Piirrä uudelleen", () => { stage.innerHTML = scene.toSvg(true); });
button("Piirrosmainen varjostus", (b) => { scene.shadeSoftStyle = !scene.shadeSoftStyle; b.classList.toggle("on", !scene.shadeSoftStyle); apply(); });
button("Rakenne", (b) => { structure = !structure; stage.classList.toggle("structure", structure); b.classList.toggle("on", structure); apply(); });
let alive = null;
button("Elävä", (b) => {
  b.classList.toggle("on");
  if (alive) { cancelAnimationFrame(alive); alive = null; return; }
  const t0 = performance.now();
  let nextBlink = t0 + 1500;
  (function tick(t) {
    const s = (t - t0) / 1000;
    state.gazeX = 0.35 * Math.sin(s * 0.7);
    state.gazeY = 0.2 * Math.sin(s * 0.45 + 1);
    state.ears = 6 * Math.sin(s * 1.3);
    state.tilt = 4 * Math.sin(s * 0.5);
    state.smile = 1 + Math.sin(s * 0.9);
    if (t > nextBlink) { blink(); nextBlink = t + 2000 + Math.random() * 2500; }
    if (!blinking) apply();
    show();
    alive = requestAnimationFrame(tick);
  })(t0);
});
let walking = null;
button("Kävele", (b) => {
  b.classList.toggle("on");
  if (walking) { cancelAnimationFrame(walking); walking = null; state.step = 0; apply(); show(); return; }
  const t0 = performance.now();
  if (state.step === 0) state.step = 1;
  (function tick(t) {
    state.walk = (((t - t0) / 1000) / 1.1) % 1;
    apply();
    show();
    walking = requestAnimationFrame(tick);
  })(t0);
});
button("Nollaa", () => { Object.assign(state, REST); show(); apply(); });
show();
apply();
</script>
</body>
</html>
`;
writeFileSync(outPath, html);
console.log("wrote " + outPath);
