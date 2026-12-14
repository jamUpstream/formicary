import { passage } from "../sim/underground";
import * as T from "three";
import { BEDROCK, Burrow } from "../gen/burrow";
import { batch, colors, stamp, shadows } from "./land";
import type { Frame } from "./view";
import { hz } from "../sim/core";

let scale = 1,
  goal = 1,
  last = 0,
  extent = 17;
const center = new T.Vector2(),
  anchor = new T.Vector2();
let followQueen = false;
const motion = new Map<
  number,
  { tick: number; x: number; z: number; fromX: number; fromZ: number }
>();
function queenView(frame: Frame, k: number, tick: number) {
  const q = frame.colonies[k].queen;
  const last = motion.get(k);
  if (!last || last.tick !== frame.tick) {
    motion.set(k, {
      tick: frame.tick,
      x: q.x,
      z: q.z,
      fromX: last?.x ?? q.x,
      fromZ: last?.z ?? q.z,
    });
  }
  const p = motion.get(k)!;
  const f = clamp(tick - frame.tick, 0, 1);
  if (q.target === q.room) return q;
  return {
    ...q,
    x: T.MathUtils.lerp(p.fromX, q.x, f),
    z: T.MathUtils.lerp(p.fromZ, q.z, f),
  };
}
export function watchQueen() {
  followQueen = true;
}
export function nestControls(panel: HTMLElement) {
  overview = panel.querySelector("canvas")!;
  overview.onpointerdown = (e) => {
    followQueen = false;
    const box = overview.getBoundingClientRect();
    center.set(
      mapLeft + ((e.clientX - box.left) * overview.width) / box.width / mapZoom,
      mapTop + ((e.clientY - box.top) * overview.height) / box.height / mapZoom,
    );
  };
  window.addEventListener("keydown", (e) => {
    if (panel.hidden) return;
    if (e.key.startsWith("Arrow") || e.key === "Home") followQueen = false;
    if (e.key === "Home") {
      center.set(home, 0);
      goal = scale = 1;
    }
    if (e.key === "ArrowLeft") center.x -= 3 / scale;
    if (e.key === "ArrowRight") center.x += 3 / scale;
    if (e.key === "ArrowUp") center.y -= 3 / scale;
    if (e.key === "ArrowDown") center.y += 3 / scale;
  });
  const pointers = new Map<number, T.Vector2>();
  function magnify(f: number, x: number, y: number) {
    goal = T.MathUtils.clamp(goal * f, 0.42, 5);
    anchor.set(
      ((x - innerWidth / 2) * 2) / innerHeight,
      ((y - innerHeight / 2) * 2) / innerHeight,
    );
  }
  panel.addEventListener(
    "wheel",
    (e) => {
      e.preventDefault();
      magnify(
        Math.exp(
          clamp(
            -e.deltaY * (e.deltaMode ? 0.04 : e.ctrlKey ? 0.009 : 0.002),
            -0.5,
            0.5,
          ),
        ),
        e.clientX,
        e.clientY,
      );
    },
    { passive: false },
  );
  panel.addEventListener("pointerdown", (e) => {
    if ((e.target as HTMLElement).closest("button,canvas")) return;
    followQueen = false;

    panel.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, new T.Vector2(e.clientX, e.clientY));
  });
  panel.addEventListener("pointermove", (e) => {
    const p = pointers.get(e.pointerId);
    if (!p) return;
    const [a, b] = pointers.values(),
      dist = b ? a.distanceTo(b) : 0;
    if (!b) {
      const units = (extent * 2) / innerHeight / scale;
      center.x -= (e.clientX - p.x) * units;
      center.y -= (e.clientY - p.y) * units;
    }
    p.set(e.clientX, e.clientY);
    if (dist > 8)
      magnify(a.distanceTo(b) / dist, (a.x + b.x) / 2, (a.y + b.y) / 2);
  });
  panel.addEventListener("lostpointercapture", (e) =>
    pointers.delete(e.pointerId),
  );
}
type Route = {
  path: T.Vector3[];
  start: number;
  end: number;
  room: number;
  parent: number;
};
const width = 320,
  depth = 210;
let step = 0.3,
  ox = 0,
  oz = 0,
  seedValue = 0,
  home = 0;
const networks: {
  layout: Burrow;
  offset: number;
  routes: Route[];
  ready: Float32Array;
}[] = [];
export function focusContact(x: number, z: number) {
  followQueen = false;
  center.set(x, z);
  goal = Math.max(scale, 1.55);
  anchor.set(0, 0);
}
let overview: HTMLCanvasElement,
  mapLeft = 0,
  mapTop = 0,
  mapZoom = 1;
const soil = new T.PlaneGeometry(
  width * step,
  depth * step,
  width,
  depth,
).rotateX(-Math.PI / 2);
const positions = soil.getAttribute("position");
const tint = new T.BufferAttribute(new Float32Array(positions.count * 3), 3);
soil.setAttribute("color", tint);
const scene = new T.Scene(),
  camera = new T.OrthographicCamera(-32, 32, 18, -18, 0.1, 200);
const lamp = new T.DirectionalLight(0xffefd1, 2.1);
lamp.position.set(-10, 18, 4);
scene.background = new T.Color("#66371f");
scene.add(
  new T.HemisphereLight(0xffeed6, 0xb08172, 1.67),
  lamp,
  new T.Mesh(
    soil,
    new T.MeshLambertMaterial({ vertexColors: true, flatShading: true }),
  ),
);
const clashes = batch(
  scene,
  new T.RingGeometry(0.93, 1, 40).rotateX(-Math.PI / 2),
  6,
  new T.MeshBasicMaterial({
    transparent: true,
    opacity: 0.86,
    depthTest: false,
  }),
);
clashes.renderOrder = 10;

const bedrock = batch(scene, new T.DodecahedronGeometry(), 2400);
const pebbles = batch(scene, new T.DodecahedronGeometry(), 3600);
const grass = batch(scene, new T.ConeGeometry(1, 1, 4), 2800);
const shells = batch(scene, new T.DodecahedronGeometry(), 4300);
const joints = batch(scene, new T.CylinderGeometry(1, 1, 1, 5), 2200);
const shade = shadows(scene, 320);
const rockColor = new Float32Array(positions.count * 3),
  base = new Float32Array(positions.count);
const gravel: {
  x: number;
  z: number;
  s: number;
  key: number;
  angle: number;
  col: string;
}[] = [];
let updateAt = -1;
soil.boundingSphere = new T.Sphere(new T.Vector3(), Infinity);
function noise(x: number, z: number) {
  let h = Math.imul(x, 374761393) ^ Math.imul(z, 668265263) ^ seedValue;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
const clamp = T.MathUtils.clamp;
function mark(
  ready: Float32Array,
  x: number,
  z: number,
  r: number,
  when: number,
  delay: number,
) {
  const cx = width / 2 + (x - ox) / step,
    cz = depth / 2 + (z - oz) / step,
    range = Math.ceil(r / step) + 2;
  for (let j = Math.floor(cz - range); j <= cz + range; j++)
    for (let i = Math.floor(cx - range); i <= cx + range; i++) {
      if (i < 0 || j < 0 || i > width || j > depth) continue;
      const k = j * (width + 1) + i;
      if (positions.getZ(k) >= BEDROCK) continue;
      const d = Math.hypot(
        positions.getX(k) - x,
        (positions.getZ(k) - z) * 1.13,
      );
      if (d < r) ready[k] = Math.min(ready[k], when + (delay * d) / r);
    }
}
function imprint(ready: Float32Array, r: Route) {
  const { path, start, room, end } = r,
    duration = end - start,
    last = path.at(-1)!;
  if (
    Math.abs(last.x - ox) > (width * step) / 2 + 24 ||
    Math.abs(last.z - oz) > (depth * step) / 2 + 24
  )
    return;
  path.forEach((p, j) =>
    mark(
      ready,
      p.x,
      p.z,
      1.46 + 0.09 * Math.sin(j * 0.25),
      start + (duration * j) / (path.length - 1) - 0.6,
      0.46,
    ),
  );
  if (room) mark(ready, last.x, last.z, room, end - 1.5, 4.4);
}
function refresh(m: T.InstancedMesh) {
  m.instanceMatrix.needsUpdate = true;
  if (m.instanceColor) m.instanceColor.needsUpdate = true;
}
export function dig(seed: string, i: number, offsets: number[]) {
  followQueen = false;
  motion.clear();
  home = offsets[i];
  center.set(home, 0);
  scale = goal = 1;
  seedValue = 0;
  for (const ch of seed)
    seedValue = Math.imul(seedValue ^ ch.charCodeAt(0), 16777619);
  networks.length = 0;
  offsets.forEach((offset, k) =>
    networks.push({
      offset,
      layout: new Burrow(seed, k),
      routes: [],
      ready: new Float32Array(positions.count).fill(Infinity),
    }),
  );
  updateAt = -1;
}
function extend(frame: Frame) {
  networks.forEach(({ layout, routes, offset, ready }, k) => {
    layout.advance(frame.colonies[k].excavation);
    while (routes.length < layout.rooms.length) {
      const index = routes.length;
      const { start, end, radius, parent } = layout.rooms[index];
      const path = passage(layout, index, offset).map(
        (p) => new T.Vector3(p.x, 0, p.z),
      );
      const route = { start, end, room: radius, parent, path };
      routes.push(route);
      imprint(ready, route);
    }
  });
}
// Reuse a camera-sized soil mesh. Global sample coordinates keep details stable
// when dragging back across an area or returning to the same nest.
function rebuild(unit: number) {
  step = unit;
  const ix = Math.round(center.x / step),
    iz = Math.round(center.y / step);
  ox = ix * step;
  oz = iz * step;

  gravel.length = 0;
  grass.count = 0;
  const c = new T.Color();
  for (let j = 0; j <= depth; j++)
    for (let x = 0; x <= width; x++) {
      const k = j * (width + 1) + x,
        a = ix + x - width / 2,
        b = iz + j - depth / 2;
      const n = noise(a, b),
        m = noise(b + 97, a - 12);
      const u = (a + (n - 0.5) * 0.55) * step,
        z = (b + (m - 0.5) * 0.55) * step;
      positions.setXYZ(k, u, 0, z);
      const layer =
        z +
        0.54 * Math.sin(u * 0.42 + z * 0.27) +
        0.34 * Math.cos(u * 0.69) +
        n * 0.28;
      c.set(
        layer < -13.55
          ? "#8aa143"
          : layer < -12.9
            ? "#586b2d"
            : layer < -10
              ? "#b66d38"
              : layer < -5
                ? "#99502c"
                : layer < 1
                  ? "#884427"
                  : layer < 7
                    ? "#7d4025"
                    : layer < 12
                      ? "#76391f"
                      : Math.sin(layer * 0.35) > 0.3
                        ? "#6d3721"
                        : "#60301f",
      );
      if (z >= BEDROCK) {
        const band = Math.floor(
          (z - BEDROCK + 0.35 * Math.sin(u * 0.45) + 0.18 * n) / 1.35,
        );
        c.set(
          band <= 0
            ? "#696264"
            : band === 1
              ? "#4d4c52"
              : band % 3 === 0
                ? "#37363e"
                : "#41404a",
        );
      }
      c.multiplyScalar(0.84 + m * 0.25 + 0.08 * Math.sin(layer * 2)).toArray(
        rockColor,
        k * 3,
      );
      base[k] = 1.05 + 0.12 * n + 0.15 * Math.sin(u * 0.54 + z * 0.48);
      positions.setY(k, base[k]);
      if (z >= BEDROCK || noise(a + 33, b - 77) > 0.035) continue;
      if (z < -13.8 && grass.count < 2800)
        stamp(
          grass,
          u,
          1.34,
          z,
          0.13,
          0.4 + n * 0.75,
          0.1,
          n < 0.5 ? "#699333" : "#b0bb4d",
          m * 6,
          n - 0.5,
        );
      else if (gravel.length < 3600)
        gravel.push({
          x: u,
          z,
          key: k,
          angle: n * 6,
          s: 0.045 + m ** 4 * 0.27,
          col: n < 0.52 ? "#62321f" : "#be7741",
        });
    }
  refresh(grass);
  // Interlocking ledges stay anchored to world coordinates while panning.
  bedrock.count = 0;
  const span = (width * step) / 2;
  for (let row = 0; row < 7; row++) {
    const z = BEDROCK + 0.85 + row * 1.55;
    if (Math.abs(z - oz) > (depth * step) / 2 + 2) continue;
    for (
      let col = Math.floor((ox - span) / 2.5) - 1;
      col <= (ox + span) / 2.5 + 1;
      col++
    ) {
      if (bedrock.count >= 2400) break;
      const v = noise(col, 400 + row),
        m = noise(col, 800 + row);
      const color = (
        row === 0
          ? ["#88807b", "#797475", "#686467"]
          : row <= 2
            ? ["#484957", "#565561", "#615e65"]
            : ["#34343c", "#45434b", "#393a44"]
      )[Math.floor(v * 3)];
      stamp(
        bedrock,
        col * 2.5 + (row % 2) * 1.25,
        1.08,
        z + 0.35 * m,
        1.58 + m * 0.58,
        0.55 + v * 0.62,
        0.92 + v * 0.44,
        color,
        m * 0.5 - 0.25,
        (v - 0.5) * 0.35,
      );
    }
  }
  refresh(bedrock);
  for (const { routes, ready, offset } of networks) {
    ready.fill(Infinity);
    mark(ready, offset, -13, 2, -2, 0);
    routes.forEach((r) => imprint(ready, r));
  }
  updateAt = -1;
}
function map(frame: Frame, half: number, aspect: number) {
  const ctx = overview.getContext("2d")!,
    w = overview.width,
    h = overview.height;
  let left = -34,
    right = 34,
    bottom = BEDROCK + 4;
  networks.forEach(({ layout, offset }, k) => {
    const t = frame.colonies[k].excavation;
    for (const p of layout.rooms) {
      if (p.start > t) continue;
      left = Math.min(left, offset + p.x - 6);
      right = Math.max(right, offset + p.x + 6);
      bottom = Math.max(bottom, p.z + 6);
    }
  });
  mapZoom = Math.min(w / (right - left), h / (bottom + 21));
  mapLeft = (left + right - w / mapZoom) / 2;
  mapTop = (bottom - 21 - h / mapZoom) / 2;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, w, h);
  ctx.setTransform(
    mapZoom,
    0,
    0,
    mapZoom,
    -mapLeft * mapZoom,
    -mapTop * mapZoom,
  );
  ctx.fillStyle = "#76737e";
  ctx.fillRect(mapLeft, BEDROCK, w / mapZoom, Math.max(4, 5 / mapZoom));
  ctx.lineCap = "round";
  networks.forEach(({ routes, offset }, k) => {
    const t = frame.colonies[k].excavation;
    for (const r of routes) {
      if (t < r.start) continue;
      const last = Math.floor(
        Math.min(1, (t - r.start) / (r.end - r.start)) * (r.path.length - 1),
      );
      ctx.strokeStyle = colors[k];
      ctx.lineWidth = Math.max(2.1, 1 / mapZoom);
      ctx.beginPath();
      for (let j = 0; j < last; j += 6) ctx.lineTo(r.path[j].x, r.path[j].z);
      const p = r.path[last];
      ctx.lineTo(p.x, p.z);
      ctx.stroke();
      ctx.fillStyle = t < r.end + 3 ? "#ffd544" : colors[k];
      ctx.beginPath();
      ctx.arc(
        p.x,
        p.z,
        Math.max(2 / mapZoom, t < r.end ? 1.7 : r.room * 0.86),
        0,
        Math.PI * 2,
      );
      ctx.fill();
    }
    ctx.fillStyle = "#fff";
    ctx.fillRect(offset - 1.5, -14.5, 3, 3);
    const { queen, alive } = frame.colonies[k];
    if (alive && t >= 16.5) {
      ctx.beginPath();
      ctx.arc(queen.x, queen.z, 5 / mapZoom, 0, Math.PI * 2);
      ctx.fillStyle = "#ffda55";
      ctx.fill();
      ctx.lineWidth = 2 / mapZoom;
      ctx.strokeStyle = "#251711";
      ctx.stroke();
    }
  });
  for (const p of frame.junctions) {
    ctx.beginPath();
    ctx.arc(p.x, p.z, 7 / mapZoom, 0, Math.PI * 2);
    ctx.fillStyle = p.fighting ? "#ff382c" : "#361c0f";
    ctx.fill();
    ctx.strokeStyle = "#fff";
    ctx.lineWidth = 2 / mapZoom;
    ctx.stroke();
  }
  ctx.strokeStyle = "white";
  ctx.lineWidth = 2 / mapZoom;
  ctx.strokeRect(
    center.x - half * aspect,
    center.y - half,
    2 * half * aspect,
    2 * half,
  );
}
function carve(frame: Frame) {
  const c = new T.Color(),
    floor = new T.Color("#d38a49"),
    wall = new T.Color("#542815");
  for (let j = 0; j < positions.count; j++) {
    let d = 0;
    for (let k = 0; k < networks.length; k++)
      d = Math.max(d, frame.colonies[k].excavation - networks[k].ready[j]);
    positions.setY(j, base[j] * (1 - Math.min(1, d * 1.75)));
  }
  for (let j = 0; j < positions.count; j++) {
    const y = positions.getY(j);
    c.fromArray(rockColor, j * 3);
    if (j > width && j < positions.count - width - 1 && y < 0.8) {
      const edge = Math.max(
        positions.getY(j - 1),
        positions.getY(j + 1),
        positions.getY(j - width - 1),
        positions.getY(j + width + 1),
      );
      c.copy(floor)
        .lerp(wall, clamp(edge * 0.78, 0, 1))
        .multiplyScalar(0.6 + 0.36 * base[j]);
    }
    tint.setXYZ(j, c.r, c.g, c.b);
  }
  positions.needsUpdate = tint.needsUpdate = true;
  soil.computeVertexNormals();
  pebbles.count = 0;
  for (const p of gravel) {
    const h = positions.getY(p.key);
    if (h > 0.8)
      stamp(pebbles, p.x, h, p.z, p.s * 1.5, p.s * 0.7, p.s, p.col, p.angle);
  }
  refresh(pebbles);
}

function ant(
  x: number,
  z: number,
  angle: number,
  size: number,
  role: number,
  hue: string,
  t: number,
  load = "",
) {
  const sin = Math.sin(angle),
    cos = Math.cos(angle);
  function part(
    u: number,
    v: number,
    y: number,
    w: number,
    h: number,
    d: number,
    color: string,
    turn = 0,
  ) {
    stamp(
      shells,
      x + size * (u * cos - v * sin),
      size * y,
      z + size * (u * sin + v * cos),
      size * w,
      size * h,
      size * d,
      color,
      -angle - turn,
    );
  }
  stamp(shade, x, 0.035, z, size * 0.9, 1, size * 0.58, 0xffffff, -angle);
  const dark = "#251711";
  part(
    -0.38,
    0,
    0.29,
    role === 2 ? 0.59 : 0.36,
    0.26,
    role === 2 ? 0.44 : 0.29,
    hue,
  );
  part(0.06, 0, 0.25, 0.24, 0.21, 0.195, dark);
  const soldier = role === 1;
  part(
    0.4,
    0,
    0.3,
    soldier ? 0.38 : 0.25,
    soldier ? 0.33 : 0.23,
    soldier ? 0.4 : 0.24,
    dark,
  );
  for (const sign of [-1, 1]) {
    if (soldier)
      part(0.85, sign * 0.18, 0.3, 0.25, 0.067, 0.084, "#fff7d3", -sign * 0.46);
    part(
      0.5,
      sign * (soldier ? 0.32 : 0.18),
      0.44,
      0.056,
      0.05,
      0.05,
      "#100b09",
    );
    part(0.72, sign * 0.22, 0.35, 0.23, 0.026, 0.026, dark, sign * 0.6);
    for (let j = -1; j <= 1; j++) {
      const offset = 0.12 * sign * Math.sin(t + j * Math.PI);
      const u = j * 0.31 + offset,
        v = 0.37 * sign;
      stamp(
        joints,
        x + size * (u * cos - v * sin),
        0.18 * size,
        z + size * (u * sin + v * cos),
        0.042 * size,
        0.72 * size,
        0.042 * size,
        dark,
        -angle - Math.atan2(v, u - j * 0.12),
        1.23,
      );
    }
  }
  if (load) part(0.84, 0, 0.36, 0.23, 0.22, 0.22, load);
}
export function underground(
  renderer: T.WebGLRenderer,
  frame: Frame,
  i: number,
  tick: number,
) {
  const aspect = innerWidth / innerHeight;
  extent = Math.max(17, Math.min(26, 28 / aspect));
  const now = performance.now(),
    old = scale;
  scale = T.MathUtils.damp(
    scale,
    goal,
    15,
    Math.min(0.05, (now - last) / 1000),
  );
  last = now;
  center.addScaledVector(anchor, extent * (1 / old - 1 / scale));
  const half = extent / scale;
  const selected = queenView(frame, i, tick);
  if (followQueen) {
    center.set(selected.x, selected.z);
    if (selected.room === selected.target) followQueen = false;
  }
  // Leave the entrance visible at close zoom. When the entire depth fits,
  // lock vertical travel while keeping lateral panning unrestricted.
  const top = -13 + half - Math.max(2.5, half * (4 / 17));
  const bottom = BEDROCK - half * 0.69;
  center.y = top < bottom ? clamp(center.y, top, bottom) : (top + bottom) / 2;

  extend(frame);
  const unit = Math.max(
    0.3,
    Math.ceil(Math.max((half * aspect) / 128, half / 81) * 10) / 10,
  );
  if (
    updateAt < 0 ||
    unit > step ||
    unit < step * 0.72 ||
    Math.abs(center.x - ox) + half * aspect + 1 >= (width * step) / 2 ||
    Math.abs(center.y - oz) + half + 2 >= (depth * step) / 2
  )
    rebuild(unit);
  map(frame, half, aspect);
  const visible = (p: { x: number; z: number }, pad: number) =>
    Math.abs(p.x - center.x) < half * aspect + pad &&
    Math.abs(p.z - center.y) < half + pad;
  if (frame.tick !== updateAt) {
    carve(frame);
    updateAt = frame.tick;
  }
  shells.count = joints.count = shade.count = 0;
  clashes.count = 0;
  for (const link of frame.junctions)
    if (link.fighting) {
      const radius = 2.12 + 0.14 * Math.sin(tick * 0.6);
      stamp(clashes, link.x, 0.2, link.z, radius, 1, radius, "#ff4935");
    }
  refresh(clashes);
  const contested = (x: number, z: number) =>
    frame.junctions.some(
      (l) => l.fighting && Math.hypot(x - l.x, z - l.z) < 2.2,
    );
  for (const g of frame.guards) {
    const lunge = g.fighting ? 0.22 * Math.sin(tick * 0.95 + g.k) : 0;
    ant(
      g.x + lunge * Math.cos(g.angle),
      g.z,
      g.angle,
      1.14,
      1,
      colors[g.k],
      tick,
    );
    if (g.fighting) {
      for (let j = 0; j < 6; j++)
        stamp(
          shells,
          g.x + (j - 2.5) * 0.16,
          0.95,
          g.z - 0.66,
          0.075,
          0.05,
          0.065,
          j < g.hp / 2 ? colors[g.k] : 0x462713,
        );
    }
  }
  networks.forEach(({ routes, offset }, k) => {
    const s = frame.colonies[k],
      hue = colors[k],
      t = s.excavation,
      queen = queenView(frame, k, tick);
    const moving = queen.target !== queen.room;
    const guards = s.soldiers - frame.guards.filter((g) => g.k === k).length;
    let workers = s.alive ? s.workers : 0;
    if (s.alive) {
      for (let j = 0; j < Math.min(4, guards); j++) {
        const a = tick * 0.022 + j * 1.57;
        ant(
          offset + Math.cos(a) * 1.14,
          -13 + Math.sin(a) * 1.08,
          a + 1.57,
          0.82,
          1,
          hue,
          tick,
        );
      }
      if (t >= 16.5)
        ant(
          queen.x,
          queen.z,
          moving ? queen.angle : Math.sin(tick * 0.04) * 0.22,
          moving ? 1.53 : 1.9,
          2,
          hue,
          tick * (moving ? 1 : 0.12),
        );
      if (t > routes[2].end + 3)
        for (let j = 0; j < Math.min(68, Math.ceil(s.store / 8)); j++) {
          const a = j * 2.4,
            d = 0.29 * Math.sqrt(j),
            p = routes[2].path.at(-1)!;
          stamp(
            shells,
            p.x + Math.cos(a) * d,
            0.24 + (2.5 - d) * 0.18,
            p.z + Math.sin(a) * d,
            0.4,
            0.31,
            0.32,
            ["#ffc13b", "#aabb30", "#f25721"][j % 3],
            a,
          );
        }
      for (const k of [4, 6, 10]) {
        const r = routes[k];
        if (!r || k === queen.room || k === queen.target) continue;
        const p = r.path.at(-1)!;
        if (t < r.end + 3) continue;
        const units = clamp(Math.ceil((s.store - (k - 3) * 220) / 14), 0, 30);
        for (let j = 0; j < units; j++) {
          const a = j * 2.4,
            d = 0.31 * Math.sqrt(j);
          stamp(
            shells,
            p.x + Math.cos(a) * d,
            0.25,
            p.z + Math.sin(a) * d,
            0.39,
            0.33,
            0.31,
            j % 2 ? "#aabb30" : "#f3ad34",
            a,
          );
        }
      }
      if (t > routes[3].end + 3)
        s.brood.forEach((b, j) => {
          const p = routes[3].path.at(-1)!;
          stamp(
            shells,
            p.x + j * 1.4 - 1.4,
            0.36,
            p.z,
            b > 6 * hz ? 0.36 : 0.48,
            0.42,
            b > 3 * hz ? 0.61 : 0.87,
            b > 3 * hz ? "#fff5c8" : "#f5c276",
            0.3,
          );
        });
      const active = routes.filter(
        (r) => t >= r.start && t < r.end + (r.room ? 3 : 0),
      );
      for (const r of active) {
        if (workers <= 0) break;
        const fraction = clamp((t - r.start) / (r.end - r.start), 0, 1);
        const p = r.path[Math.floor(fraction * (r.path.length - 1))],
          before =
            r.path[Math.max(0, Math.floor(fraction * (r.path.length - 1)) - 1)];
        const widen = clamp((t - r.end) / 3, 0, 1),
          a = widen ? t * 3 : Math.atan2(p.z - before.z, p.x - before.x);
        const radius =
          widen * r.room * 0.7 - 0.35 + 0.095 * Math.sin(tick * 1.8);
        const x = p.x + Math.cos(a) * radius,
          z = p.z + Math.sin(a) * radius;
        if (contested(x, z)) continue;
        ant(x, z, a, 0.9, 0, hue, tick);
        workers--;
        for (let j = 0; j < 8; j++) {
          const f = (tick * 0.09 + j * 0.127) % 1;
          stamp(
            shells,
            x + Math.cos(a) * (0.7 - f) + ((j % 3) - 1) * 0.32,
            0.34 + Math.sin(f * Math.PI) * 0.88,
            z + Math.sin(a) * (0.7 - f) + ((j % 4) - 1.5) * 0.19,
            0.12,
            0.11,
            0.13,
            "#9b5027",
            tick + j,
          );
        }
      }
      for (let k = 0; k < routes.length && workers > 0; k++) {
        const r = routes[k];
        if (t < r.start + 0.8 || !visible(r.path.at(-1)!, 18)) continue;
        const length =
          Math.min(1, (t - r.start) / (r.end - r.start)) * (r.path.length - 1);
        for (
          let j = 0;
          j < Math.min(5, Math.ceil(length / 18)) && workers > 0;
          j++
        ) {
          const progress = (tick * 0.016 + j * 0.41 + k * 0.3) % 2,
            back = progress >= 1;
          const q = (back ? 2 - progress : progress) * length;
          const idx = Math.min(Math.floor(q), r.path.length - 2);
          const next = r.path[idx + 1],
            p = r.path[idx].clone().lerp(next, q - idx);
          const a =
            Math.atan2(next.z - p.z, next.x - p.x) + (back ? Math.PI : 0);
          const dirt = back && t < r.end + 3;
          const food =
            !back && k === 2 && s.arrivals.some((time) => tick - time < 36);
          if (contested(p.x, p.z) || !visible(p, 2) || shade.count >= 250)
            continue;
          ant(
            p.x - 0.38 * Math.sin(a),
            p.z + 0.38 * Math.cos(a),
            a,
            0.77,
            0,
            hue,
            tick + j,
            dirt ? "#a4552a" : food ? "#cde44d" : "",
          );
          workers--;
        }
      }
      for (let j = 0; j < Math.min(5, guards - 4); j++) {
        if (t < 16.5 || moving) break;
        const orbit = Math.min(2.85, routes[queen.room].room * 0.68);
        const a = tick * 0.023 + j * 1.257;
        ant(
          queen.x + Math.cos(a) * orbit,
          queen.z + Math.sin(a) * orbit * 0.86,
          a + 1.57,
          1.03,
          1,
          hue,
          tick,
        );
      }
    }
  });
  refresh(shells);
  refresh(joints);
  refresh(shade);
  camera.left = -half * aspect;
  camera.right = -camera.left;
  camera.top = half;
  camera.bottom = -half;
  camera.position.set(center.x, 80, 18 + center.y);
  camera.lookAt(center.x, 0, center.y);
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();

  renderer.render(scene, camera);
  return networks[i].layout.rooms.filter(
    (r) => frame.colonies[i].excavation >= r.end + 3,
  ).length;
}
