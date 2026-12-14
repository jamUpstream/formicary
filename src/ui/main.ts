import "./style.css";
import {
  dig,
  underground,
  nestControls,
  focusContact,
  watchQueen,
} from "../render/nest";
import { nestAt } from "../render/view";
import {
  createIcons,
  Clock3,
  Pause,
  Settings,
  ChartNoAxesCombined,
  ChevronUp,
  Plus,
  Minus,
  Scan,
  X,
  MousePointer2,
  Apple,
  Mountain,
  Waves,
  Eraser,
  Bug,
  Waypoints,
  Wheat,
  SlidersHorizontal,
  Play,
} from "lucide";
import { defaults, type Settings as Config } from "../gen/world";
import { states, hz } from "../sim/core";
import { names, colors } from "../render/land";
import {
  receive,
  draw,
  reset,
  zoom,
  focusAnt,
  project,
  pick,
  renderer,
  controls,
  type Frame,
} from "../render/view";
const icons = () =>
  createIcons({
    icons: {
      Clock3,
      Pause,
      Settings,
      ChartNoAxesCombined,
      ChevronUp,
      Plus,
      Minus,
      Scan,
      X,
      MousePointer2,
      Apple,
      Mountain,
      Waves,
      Eraser,
      Bug,
      Waypoints,
      Wheat,
      SlidersHorizontal,
      Play,
    },
  });
const el = (id: string) => document.getElementById(id)!;
const input = (id: string) => el(id) as HTMLInputElement;
const worker = new Worker(new URL("../worker.ts", import.meta.url), {
  type: "module",
});
const send = (message: object) => worker.postMessage(message);
let settings = structuredClone(defaults),
  tool = "Inspect",
  speed = 1,
  paused = false,
  follow = 0,
  k = 0,
  layer = -1,
  fresh = true,
  frame: Frame,
  nests: number[] = [],
  panel = -1,
  fps = 0;
const dot = (i: number) =>
  '<i class="dot" style="--c:' + colors[i] + '"></i>' + names[i];
const icon = (name: string) => '<i data-lucide="' + name + '"></i>';
const tools = ["Inspect", "Food", "Rock", "Water", "Erase", "Spawn", "Trails"];
el("tools").innerHTML = tools
  .map(
    (name, i) =>
      (i === 6 ? '<span class="divider"></span>' : "") +
      '<button id="' +
      name +
      '">' +
      icon(
        [
          "mouse-pointer-2",
          "apple",
          "mountain",
          "waves",
          "eraser",
          "bug",
          "waypoints",
        ][i],
      ) +
      name +
      "</button>",
  )
  .join("");
function updateTools() {
  for (const t of tools)
    el(t).classList.toggle("active", t === "Trails" ? layer >= 0 : tool === t);
  const show = layer >= 0 || tool === "Spawn";
  el("layer").hidden = !show;
  el("hint").textContent =
    show || tool === "Inspect"
      ? ""
      : tool === "Erase"
        ? "Tap to clear food, rock or water"
        : "Tap to place " + tool.toLowerCase();
  if (show) {
    el("layer").innerHTML =
      (tool === "Spawn" ? "+10 ants " : "") +
      '<select aria-label="Colony" id="col">' +
      names
        .slice(0, settings.nests)
        .map((n) => "<option>" + n + "</option>")
        .join("") +
      "</select>" +
      (layer >= 0
        ? '<select aria-label="Trail type" id="type"><option>To home</option><option>To food</option><option>Alarm</option></select>'
        : "");
    const select = el("col") as HTMLSelectElement;
    select.selectedIndex = k;
    select.onchange = () => {
      k = select.selectedIndex;
      send({ k, layer });
    };
    if (layer >= 0) {
      const type = el("type") as HTMLSelectElement;
      type.selectedIndex = layer;
      type.onchange = () => {
        layer = type.selectedIndex;
        send({ k, layer });
      };
    }
  }
}
for (const t of tools)
  el(t).onclick = () => {
    if (t === "Trails") {
      layer = layer < 0 ? 1 : -1;
      send({ k, layer });
    } else {
      tool = t;
      follow = 0;
    }
    updateTools();
  };
function timing() {
  send({ speed: paused ? 0 : speed });
  el("pause").innerHTML = icon(paused ? "play" : "pause");
  icons();
  document
    .querySelectorAll<HTMLElement>("[data-speed]")
    .forEach((b) =>
      b.classList.toggle(
        "active",
        !paused && Number(b.dataset.speed) === speed,
      ),
    );
}
el("pause").onclick = () => {
  paused = !paused;
  timing();
};
document.querySelectorAll<HTMLElement>("[data-speed]").forEach(
  (b) =>
    (b.onclick = () => {
      speed = Number(b.dataset.speed);
      paused = false;
      timing();
    }),
);
el("plus").onclick = () => zoom(1.3);
el("minus").onclick = () => zoom(1 / 1.3);
el("center").onclick = () => {
  follow = 0;
  reset();
};
const canvas = renderer.domElement;
let startX = 0,
  startY = 0,
  moved = false;
controls.addEventListener("start", () => {
  follow = 0;
});
canvas.addEventListener("pointerdown", (e) => {
  startX = e.clientX;
  startY = e.clientY;
  moved = !e.isPrimary || e.button !== 0;
});
canvas.addEventListener("pointermove", (e) => {
  if (Math.hypot(e.clientX - startX, e.clientY - startY) > 5) moved = true;
});
canvas.addEventListener("pointerup", (e) => {
  if (moved || !frame) return;
  if (tool === "Inspect") {
    const nest = nestAt(e.clientX, e.clientY);
    if (nest >= 0) {
      enter(nest);
      return;
    }
    follow = pick(e.clientX, e.clientY, true);
    if (follow) focusAnt();
  } else send({ tool, p: pick(e.clientX, e.clientY, false), k });
});
el("inspect").onclick = () => (follow = 0);
const range = (id: string, label: string, max = 100) =>
  "<label>" +
  label +
  '<input type="range" id="' +
  id +
  '" max="' +
  max +
  '"><output></output></label>';
function bind(id: string, value: number, change?: (v: number) => void) {
  const node = input(id);
  node.value = String(value);
  const display = () =>
    (node.nextElementSibling!.textContent = node.value + "%");
  display();
  node.oninput = () => {
    display();
    change?.(+node.value);
  };
}
el("ranges").innerHTML =
  range("water", "Water", 40) +
  range("rocks", "Rock density", 30) +
  range("food", "Food abundance");
const dialog = document.querySelector("dialog")!;
const fields = [
  "water",
  "rocks",
  "food",
  "size",
  "nests",
  "population",
] as const;
let draft: Config;
function populate(config: Config) {
  draft = structuredClone(config);
  input("seed").value = config.seed;
  for (const id of fields)
    if (input(id).type === "range") bind(id, config[id]);
    else input(id).value = String(config[id]);
}
function config() {
  draft.seed = input("seed").value;
  for (const id of fields) draft[id] = Number(input(id).value);
  return draft;
}
el("settings").onclick = () => {
  populate(settings);
  el("status").textContent = "";
  dialog.showModal();
};
el("close").onclick = () => dialog.close();
el("save").onclick = () => {
  if (!document.querySelector("form")!.reportValidity()) return;
  try {
    localStorage.setItem("formicary-v1", JSON.stringify(config()));
    el("status").textContent = "Settings saved locally.";
  } catch {
    el("status").textContent = "Storage unavailable.";
  }
};
el("load").onclick = () => {
  try {
    const saved = JSON.parse(localStorage.getItem("formicary-v1") || "null");
    if (!saved) throw Error();
    populate(saved);
    el("status").textContent = "Settings loaded. Generate to restart.";
  } catch {
    el("status").textContent = "No saved settings available.";
  }
};
document.querySelector("form")!.onsubmit = (e) => {
  e.preventDefault();
  settings = config();
  dialog.close();
  init();
};
window.onkeydown = (e) => {
  if (dialog.open) return;
  if (e.code === "Space" && !(e.target instanceof HTMLSelectElement)) {
    e.preventDefault();
    el("pause").click();
  }
  if (e.key === "Escape") {
    if (inside >= 0) {
      exitNest();
      return;
    }
    follow = 0;
    tool = "Inspect";
    updateTools();
    detail(-1);
  }
};
const history: number[][][] = [[], [], [], []];
function detail(i: number) {
  panel = i;
  const box = el("detail");
  box.hidden = i < 0;
  if (i < 0) return;
  box.innerHTML =
    '<div class="row"><b>' +
    (i === 4 ? "Live graphs" : dot(i)) +
    '</b><button id="back" title="Close">' +
    icon("x") +
    "</button></div>";
  if (i === 4) {
    box.innerHTML +=
      "<p>" +
      names
        .slice(0, settings.nests)
        .map((_, j) => dot(j))
        .join(" &nbsp; ") +
      "</p>" +
      ["Population", "Food stored", "Mean trip · steps", "FPS"]
        .map(
          (label, j) =>
            label +
            ' <small id="value' +
            j +
            '"></small><canvas width="480" height="104" id="graph' +
            j +
            '"></canvas>',
        )
        .join("");
    graph();
  } else {
    box.innerHTML +=
      range("soldiers", "Soldier ratio") +
      range("aggression", "Aggression") +
      range("exploration", "Exploration") +
      '<div class="roles"><i class="workerMark"></i> Worker <i class="soldierMark"></i> Soldier</div><small id="summary"></small><button id="lay"></button>';
    const lay = el("lay");
    lay.textContent = frame.colonies[i].laying
      ? "Pause egg laying"
      : "Resume egg laying";
    lay.onclick = () => {
      const laying = !frame.colonies[i].laying;
      send({ k: i, laying });
      lay.textContent = laying ? "Pause egg laying" : "Resume egg laying";
    };
    const policy = settings.policies[i];
    for (const id of Object.keys(policy) as (keyof typeof policy)[])
      bind(id, policy[id], (v) => {
        policy[id] = v;
        send({ policies: settings.policies });
      });
  }
  el("back").onclick = () => detail(-1);
  icons();
}
function graph() {
  history.forEach((rows, j) => {
    const ctx = (el("graph" + j) as HTMLCanvasElement).getContext("2d")!;
    ctx.clearRect(0, 0, 480, 104);
    const max = Math.max(1, ...rows.flat());
    el("value" + j).textContent =
      rows
        .at(-1)
        ?.map((x) => x.toFixed(j === 2 ? 1 : 0))
        .join(" / ") ?? "";
    rows[0]?.forEach((_, i) => {
      ctx.beginPath();
      ctx.strokeStyle = j === 3 ? "#ffca58" : colors[i];
      ctx.lineWidth = 4;
      rows.forEach((r, t) => ctx.lineTo(t * 4, 100 - (94 * r[i]) / max));
      ctx.stroke();
    });
  });
}
el("stats").onclick = () => detail(4);
el("collapse").onclick = () => {
  el("list").hidden = !el("list").hidden;
  el("collapse").style.transform = el("list").hidden ? "rotate(180deg)" : "";
};
let inside = -1,
  received = 0,
  lastPaint = 0;
const burrow = document.createElement("div");
burrow.id = "burrow";
burrow.hidden = true;
burrow.innerHTML = `<button id="surface" class="panel">← Back</button>
<button id="followQueen" class="panel">Follow queen</button><div id="queenHint" class="panel" hidden></div>
<div id="identity" class="panel"><b id="nestTitle"></b><span id="stage"></span></div>
<div id="junctions"></div><canvas id="overview" width="360" height="214" title="Click to move · Home to recenter" aria-label="Nest overview. Click to move to a tunnel"></canvas><div id="census" class="panel"><span><i class="workerMark"></i><strong id="workers"></strong> Workers</span><span><i class="soldierMark"></i><strong id="soldiers"></strong> Soldiers</span></div>`;
document.body.append(burrow);
el("followQueen").onclick = watchQueen;
nestControls(burrow);
function enter(i: number) {
  if (!frame || fresh) return;
  inside = i;

  follow = 0;
  detail(-1);

  dig(settings.seed, i, frame.offsets);
  el("nestTitle").innerHTML = dot(i) + " colony";
  burrow.hidden = false;
  controls.enabled = false;
  lastPaint = 0;
  paintNest(performance.now());
  el("surface").focus({ preventScroll: true });
}
function exitNest() {
  inside = -1;
  burrow.hidden = true;
  controls.enabled = true;
}
el("surface").onclick = exitNest;
function paintNest(now: number) {
  if (now - lastPaint < 1000 / 65) return;
  lastPaint = now;
  const s = frame.colonies[inside];
  const tick =
    frame.tick +
    (paused
      ? 0
      : Math.min(1, Math.max(0, ((now - received) * hz * speed) / 1000)));
  const moving = s.queen.room !== s.queen.target;
  const completed = underground(renderer, frame, inside, tick);
  el("followQueen").hidden = !s.alive || s.excavation < 16.5;
  el("queenHint").hidden = !s.alive || !s.queen.alert;
  el("queenHint").textContent =
    s.queen.alert +
    (moving ? " · Queen retreating" : " · No safer chamber") +
    (paused ? " · Paused" : "");
  el("workers").textContent = String(s.workers);
  el("soldiers").textContent = String(s.soldiers);
  const links = frame.junctions.filter((j) => j.a === inside || j.b === inside);
  const bar = el("junctions");
  while (bar.childElementCount > links.length) bar.lastElementChild!.remove();
  links.forEach((j, index) => {
    const opponent = j.a === inside ? j.b : j.a;
    let button = bar.children[index] as HTMLButtonElement;
    if (!button) {
      button = document.createElement("button");
      button.className = "panel";
      button.title = "Go to tunnel junction";
      bar.append(button);
    }
    button.classList.toggle("battle", j.fighting);
    const state = !frame.colonies[opponent].alive
      ? "Abandoned"
      : j.fighting
        ? "Fighting"
        : "Connected";
    const value = dot(opponent) + " · " + state + " ↗";
    if (button.dataset.content !== value) {
      button.innerHTML = value;
      button.dataset.content = value;
    }
    button.onclick = () => focusContact(j.x, j.z);
  });
  const progress = s.excavation;
  el("stage").textContent = !s.alive
    ? "Extinct"
    : paused
      ? "Paused · Space to resume"
      : !s.workers
        ? "No workers"
        : progress < 5
          ? "Opening shaft"
          : progress < 15
            ? "Queen’s chamber"
            : progress < 25
              ? "Food store & nursery"
              : completed + " chambers · Digging";
}
function init() {
  exitNest();
  k = follow = 0;
  fresh = true;
  tool = "Inspect";
  layer = -1;
  detail(-1);
  updateTools();
  history.forEach((h) => (h.length = 0));
  el("list").innerHTML = el("labels").innerHTML = "";
  for (let i = 0; i < settings.nests; i++) {
    el("list").insertAdjacentHTML(
      "beforeend",
      '<button title="Adjust ' +
        names[i] +
        ' colony" id="c' +
        i +
        '"><span class="name">' +
        dot(i) +
        '</span><span title="Ants">' +
        icon("bug") +
        '<span id="count' +
        i +
        '"></span></span><span title="Food stored">' +
        icon("wheat") +
        '<span id="store' +
        i +
        '"></span></span></button>',
    );
    el("c" + i).onclick = () => detail(i);
    el("labels").insertAdjacentHTML(
      "beforeend",
      '<button class="tag" title="Enter nest" id="tag' +
        i +
        '">' +
        dot(i) +
        "</button>",
    );
    el("tag" + i).onclick = () => enter(i);
  }
  icons();
  send({ settings, layer, k });
}
worker.onmessage = ({ data }: MessageEvent<Frame>) => {
  if (fresh && !data.world) return;
  frame = data;
  received = performance.now();
  if (data.world) nests = data.world.nests;
  receive(frame, settings.seed, fresh, k);
  fresh = false;
};
let frames = 0,
  last = performance.now();
function loop(now: number) {
  if (inside >= 0) paintNest(now);
  const index = inside >= 0 ? -1 : draw(now, follow, paused ? 0 : speed);
  if (frame && !fresh) {
    nests.forEach((p, i) => {
      const v = project(p),
        tag = el("tag" + i);
      tag.hidden = !frame.colonies[i].alive || follow !== 0;
      tag.style.left = (v.x + 1) * 50 + "%";
      tag.style.top = (1 - v.y) * 50 + "%";
    });
    const a = frame.ants;
    if (index < 0) follow = 0;
    el("inspect").hidden = index < 0;
    if (index >= 0)
      el("inspect").innerHTML =
        dot(a[index + 1]) +
        " · " +
        ["Worker", "Soldier", "Queen"][a[index + 5]] +
        " #" +
        follow +
        " · " +
        states[a[index + 6]] +
        " · " +
        Math.round(a[index + 8] / 12) +
        "% energy &nbsp; ×";
    frames++;
    if (now - last >= 500) {
      fps = (frames * 1000) / (now - last);
      last = now;
      frames = 0;
      const seconds = Math.floor(frame.tick / hz);
      document.querySelector("time")!.textContent = [
        Math.floor(seconds / 60),
        seconds % 60,
      ]
        .map((x) => String(x).padStart(2, "0"))
        .join(":");
      frame.colonies.forEach((c, i) => {
        el("count" + i).textContent = String(c.count);
        el("store" + i).textContent = c.alive
          ? String(Math.floor(c.store))
          : "Dead";
        if (panel === i)
          el("summary").textContent = c.alive
            ? c.delivered +
              " deliveries · " +
              c.trip.toFixed(1) +
              " steps per trip"
            : "Colony extinct";
      });
      history.forEach((h, j) => {
        h.push(
          j === 3
            ? [fps]
            : frame.colonies.map((c) => [c.count, c.store, c.trip][j]),
        );
        if (h.length > 120) h.shift();
      });
      if (panel === 4) graph();
    }
  }
  requestAnimationFrame(loop);
}
init();
requestAnimationFrame(loop);
