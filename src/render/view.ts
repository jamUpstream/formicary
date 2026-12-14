import * as T from "three";
import { MapControls } from "three/addons/controls/MapControls.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { colors, landscape, batch, stamp, shadows, elevation } from "./land";
import { limit } from "../sim/core";
import type { World } from "../gen/world";
import type { Guard, Junction } from "../sim/underground";
export type Frame = {
  junctions: Junction[];
  guards: Guard[];
  offsets: number[];
  ants: Float32Array;
  world: World | null;
  tick: number;
  field?: Float32Array;
  food: Uint32Array;
  colonies: {
    count: number;
    workers: number;
    soldiers: number;
    excavation: number;
    queen: import("../sim/underground").QueenPosition;
    laying: boolean;
    brood: number[];
    births: number;
    arrivals: number[];
    store: number;
    alive: boolean;
    trip: number;
    delivered: number;
  }[];
};
export const renderer = new T.WebGLRenderer({ antialias: true });
document.body.prepend(renderer.domElement);
const scene = new T.Scene(),
  camera = new T.OrthographicCamera(-1, 1, 1, -1, 0.1, 500);
scene.background = new T.Color("#e8d8af");
const sun = new T.DirectionalLight(0xfff2d6, 1.95);
sun.position.set(-35, 55, 20);
scene.add(new T.HemisphereLight(0xfff9ec, 0xc6b59c, 1.88), sun);
export const controls = new MapControls(camera, renderer.domElement);
controls.minZoom = 0.27;
controls.maxZoom = 15;
controls.maxPolarAngle = 1.19;
controls.minPolarAngle = 0.05;
controls.screenSpacePanning = false;
controls.enableZoom = false;
let goal = 1,
  lastZoom = 0;
const anchor = new T.Vector2(),
  shift = new T.Vector3(),
  direction = new T.Vector3();
const canvas = renderer.domElement;
canvas.addEventListener(
  "wheel",
  (e) => {
    e.preventDefault();
    const pixels =
      e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? innerHeight : 1);
    zoom(
      Math.exp(
        -T.MathUtils.clamp(pixels * (e.ctrlKey ? 0.009 : 0.0018), -0.42, 0.42),
      ),
      e.clientX,
      e.clientY,
    );
  },
  { passive: false },
);
const fingers = new Map<number, T.Vector2>();
canvas.addEventListener("pointerdown", (e) => {
  if (e.pointerType === "touch")
    fingers.set(e.pointerId, new T.Vector2(e.clientX, e.clientY));
});
canvas.addEventListener("pointermove", (e) => {
  const p = fingers.get(e.pointerId);
  if (!p) return;
  const [a, b] = fingers.values(),
    distance = b ? a.distanceTo(b) : 0;
  p.set(e.clientX, e.clientY);
  if (distance > 8 && fingers.size === 2)
    zoom(a.distanceTo(b) / distance, (a.x + b.x) / 2, (a.y + b.y) / 2);
});
for (const event of [
  "pointerup",
  "pointercancel",
  "lostpointercapture",
] as const)
  canvas.addEventListener(event, (e) => fingers.delete(e.pointerId));
function easeZoom(now: number, following: boolean) {
  const dt = Math.min(0.05, Math.max(0, (now - lastZoom) / 1000));
  lastZoom = now;
  if (camera.zoom === goal) return;
  const before = camera.zoom;
  camera.zoom =
    Math.abs(Math.log(goal / before)) < 0.0005
      ? goal
      : Math.exp(T.MathUtils.damp(Math.log(before), Math.log(goal), 15, dt));
  camera.updateProjectionMatrix();
  if (following) return;
  const factor = 1 / before - 1 / camera.zoom;
  shift
    .set(anchor.x * camera.right * factor, anchor.y * camera.top * factor, 0)
    .applyQuaternion(camera.quaternion);
  camera.getWorldDirection(direction);
  shift.addScaledVector(direction, -shift.y / direction.y);
  camera.position.add(shift);
  controls.target.add(shift);
}
export function nestAt(x: number, y: number) {
  const radius = Math.max(
    12,
    (1.85 * innerWidth * camera.zoom) / (camera.right - camera.left),
  );
  return world.nests.findIndex((p) => {
    const v = screen
      .set(p % world.n, world.height[p] + 0.55, Math.floor(p / world.n))
      .project(camera);
    return (
      Math.hypot(
        ((1 + v.x) * innerWidth) / 2 - x,
        ((1 - v.y) * innerHeight) / 2 - y,
      ) <= radius
    );
  });
}
let world: World,
  land: ReturnType<typeof landscape>,
  data: Frame,
  arrival = 0;
function resize() {
  const half = (world?.n ?? 72) * 0.44;
  camera.left = -half;
  camera.right = half;
  camera.top = (half * innerHeight) / innerWidth;
  camera.bottom = -camera.top;
  camera.updateProjectionMatrix();
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
  renderer.setSize(innerWidth, innerHeight);
}
window.addEventListener("resize", resize);
export function reset() {
  const m = (world.n - 1) / 2;
  controls.target.set(m, 0, m);
  camera.position.set(m, 108, m + 76);
  goal = camera.zoom = 1;
  resize();
  controls.update();
}
export function focusAnt() {
  zoom(Math.max(3, goal) / goal);
}
export function zoom(f: number, x = innerWidth / 2, y = innerHeight / 2) {
  goal = T.MathUtils.clamp(goal * f, controls.minZoom, controls.maxZoom);
  anchor.set((2 * x) / innerWidth - 1, 1 - (2 * y) / innerHeight);
}
const bodies = batch(
  scene,
  mergeGeometries(
    [
      [-0.19, 0.18, 0.126],
      [0, 0.11, 0.088],
      [0.163, 0.119, 0.11],
    ].map(([x, w, d]) =>
      new T.IcosahedronGeometry().scale(w, d, d).translate(x, 0, 0),
    ),
  ),
  limit,
);
const helmets = batch(scene, new T.DodecahedronGeometry(), limit);
const mandibles = batch(
  scene,
  mergeGeometries(
    [-1, 1].map((sign) =>
      new T.ConeGeometry(0.062, 0.24, 5)
        .toNonIndexed()
        .rotateZ(-Math.PI / 2)
        .rotateY(sign * 0.34)
        .translate(0.4, 0, sign * 0.085),
    ),
  ),
  limit,
);
const ivory = new T.Color("#fff1c0");
const tails = batch(scene, new T.IcosahedronGeometry(), limit);
const legs = batch(
  scene,
  mergeGeometries(
    [-1, 1].flatMap((s) =>
      [-1, 0, 1].flatMap((i) =>
        (i === 0 ? 1 : -1) === s
          ? [
              new T.BoxGeometry(0.029, 0.028, 0.185)
                .toNonIndexed()
                .rotateX(-s * 0.52)
                .rotateY(s * i * 0.6)
                .translate(i * 0.12, 0.025, s * 0.14),
              new T.BoxGeometry(0.025, 0.026, 0.26)
                .toNonIndexed()
                .rotateX(s * 1.03)
                .rotateY(s * i * 0.6)
                .translate(i * 0.2, -0.045, s * 0.26),
            ]
          : [],
      ),
    ),
  ),
  limit,
);
const otherLegs = batch(scene, legs.geometry.clone().rotateY(Math.PI), limit);
const loads = batch(scene, new T.OctahedronGeometry(), limit),
  shadow = shadows(scene, limit);
const stems = batch(scene, new T.CylinderGeometry(0.105, 0.15, 0.67, 6), 10000),
  caps = batch(
    scene,
    new T.SphereGeometry(1, 8, 4, 0, Math.PI * 2, 0, 1.75),
    10000,
  ),
  spots = batch(scene, new T.IcosahedronGeometry(), 30000),
  foodShade = shadows(scene, 10000);
const scent = batch(
  scene,
  new T.CircleGeometry(0.86, 8).rotateX(-Math.PI / 2),
  10000,
  new T.MeshBasicMaterial({
    transparent: true,
    opacity: 0.55,
    depthWrite: false,
  }),
);
const ring = new T.Mesh(
  new T.RingGeometry(0.54, 0.62, 32).rotateX(-Math.PI / 2),
  new T.MeshBasicMaterial({
    color: 0xfff6ac,
    depthTest: false,
    transparent: true,
  }),
);
ring.renderOrder = 10;
scene.add(ring);
function upload(...meshes: T.InstancedMesh[]) {
  for (const m of meshes) {
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
  }
}
let previous: Float32Array | undefined,
  interval = 83;
let previousFood: Uint32Array | undefined;
export function receive(frame: Frame, seed: string, fresh: boolean, k: number) {
  if (
    fresh ||
    !data ||
    data.tick !== frame.tick ||
    data.ants.length !== frame.ants.length
  ) {
    previous = fresh ? undefined : data?.ants;
    const time = performance.now();
    interval = Math.min(95, Math.max(25, time - arrival));
    arrival = time;
  }
  data = frame;
  if (frame.world) {
    world = frame.world;
    if (land) {
      scene.remove(land.group);
      land.group.traverse((m) => {
        if (m instanceof T.Mesh) {
          m.geometry.dispose();
          m.material.map?.dispose();
          m.material.dispose();
          if (m instanceof T.InstancedMesh) m.dispose();
        }
      });
    }
    land = landscape(world, seed);
    scene.add(land.group);
    previousFood = undefined;
    if (fresh) reset();
  }
  const { food, field } = frame,
    { n } = world;
  if (
    !previousFood ||
    food.some(
      (v, i) => Math.ceil(v / 150) !== Math.ceil(previousFood![i] / 150),
    )
  ) {
    previousFood = food;
    stems.count = caps.count = spots.count = foodShade.count = 0;
    food.forEach((v, i) => {
      if (!v) return;
      for (let b = 0; b < Math.min(4, Math.ceil(v / 150) + 1); b++) {
        const x = (i % n) + (b ? Math.sin(b * 2.3) * 0.63 : 0),
          z = Math.floor(i / n) + (b ? Math.cos(b * 2.3) * 0.63 : 0),
          h = elevation(world, x, z),
          s = b ? 0.55 + b * 0.065 : 1.17;
        stamp(foodShade, x + 0.08, h + 0.06, z, s * 0.8, 1, s * 0.75, 0xffffff);
        stamp(stems, x, h + 0.31 * s, z, s, s, s, "#fff2c2");
        stamp(
          caps,
          x,
          h + 0.54 * s,
          z,
          s * 0.51,
          s * 0.41,
          s * 0.51,
          b ? "#fb6d25" : "#e23916",
        );
        for (let a = 0; a < 3; a++)
          stamp(
            spots,
            x + 0.23 * s * Math.cos(a * 2),
            h + 0.89 * s,
            z + 0.23 * s * Math.sin(a * 2),
            0.081 * s,
            0.046 * s,
            0.081 * s,
            "#fff2cc",
          );
      }
    });
    upload(stems, caps, spots, foodShade);
  }
  scent.count = 0;
  field?.forEach((v, i) => {
    if (v > 0.055 && world.ground[i] < 3)
      stamp(
        scent,
        i % n,
        world.height[i] + 0.16,
        Math.floor(i / n),
        Math.min(1, Math.sqrt(v)),
        1,
        Math.min(1, Math.sqrt(v)),
        colors[k],
      );
  });
  upload(scent);
}
const point = new T.Vector3(),
  delta = new T.Vector3(),
  screen = new T.Vector3();
export function project(i: number) {
  return screen
    .set(i % world.n, world.height[i] + 3.3, Math.floor(i / world.n))
    .project(camera);
}
const ray = new T.Raycaster();
export function pick(x: number, y: number, ant: boolean) {
  ray.setFromCamera(
    new T.Vector2((x / innerWidth) * 2 - 1, 1 - (y / innerHeight) * 2),
    camera,
  );
  if (ant) {
    let distance = 14,
      id = 0;
    for (let i = 0; i < bodies.count; i++) {
      point
        .setFromMatrixPosition(
          temp.fromArray(bodies.instanceMatrix.array, i * 16),
        )
        .project(camera);
      const d = Math.hypot(
        ((point.x + 1) * innerWidth) / 2 - x,
        ((1 - point.y) * innerHeight) / 2 - y,
      );
      if (d < distance) {
        distance = d;
        id = data.ants[i * 10];
      }
    }
    return id;
  }
  const hit = ray.intersectObject(land.floor)[0];
  return hit ? Math.round(hit.point.x) + Math.round(hit.point.z) * world.n : -1;
}
const temp = new T.Matrix4(),
  palette = colors.map((c) => new T.Color(c)),
  dark = new T.Color("#291b19"),
  white = new T.Color("white"),
  lime = new T.Color("#e6fa52");
function instance(
  m: T.InstancedMesh,
  x: number,
  h: number,
  z: number,
  angle: number,
  s: number,
  col: T.Color,
  w = 1,
  y = 1,
  d = 1,
) {
  temp.makeRotationY(-angle);
  temp.scale(delta.set(w * s, y * s, d * s));
  temp.setPosition(x, h, z);
  m.setMatrixAt(m.count, temp);
  m.setColorAt(m.count++, col);
}
export function draw(now: number, follow: number, speed: number) {
  if (!data) return -1;
  easeZoom(now, !!follow);
  const a = data.ants,
    n = world.n;
  let found = -1,
    old = 0;
  const mix = speed ? Math.min(1, (now - arrival) / interval) : 1;
  helmets.count =
    mandibles.count =
    bodies.count =
    legs.count =
    otherLegs.count =
    loads.count =
    shadow.count =
    tails.count =
      0;
  ring.visible = false;
  for (let i = 0; i < a.length; i += 10) {
    const id = a[i],
      role = a[i + 5],
      angle = a[i + 4],
      s = [1, 1.29, 2][role],
      col = palette[a[i + 1]];
    while (previous && old < previous.length && previous[old] < id) old += 10;
    const dx = previous?.[old] === id ? previous[old + 2] - a[i + 2] : 0;
    const dz = previous?.[old] === id ? previous[old + 3] - a[i + 3] : 0;
    const x = a[i + 2] + ((id % 11) - 5) * 0.037 + dx * (1 - mix),
      z = a[i + 3] + ((id % 7) - 3) * 0.052 + dz * (1 - mix);
    let h = elevation(world, x, z);
    const p = world.nests[a[i + 1]];
    h += Math.max(
      0,
      0.86 - Math.hypot(x - (p % n), z - Math.floor(p / n)) * 0.46,
    );
    instance(shadow, x, h + 0.045, z, angle, s, white, 0.52, 1, 0.3);
    h += s * 0.15;
    instance(bodies, x, h, z, angle, s, dark);
    if (role === 1) {
      instance(
        helmets,
        x + 0.19 * s * Math.cos(angle),
        h + 0.035,
        z + 0.19 * s * Math.sin(angle),
        angle,
        s,
        dark,
        0.19,
        0.161,
        0.202,
      );
      instance(mandibles, x, h + 0.045, z, angle, s, ivory);
    }
    instance(
      tails,
      x - 0.2 * s * Math.cos(angle),
      h + 0.048 * s,
      z - 0.2 * s * Math.sin(angle),
      angle,
      s,
      col,
      0.16,
      0.115,
      0.124,
    );
    if (a[i + 7])
      instance(
        loads,
        x + 0.28 * s * Math.cos(angle),
        h + 0.14,
        z + 0.28 * s * Math.sin(angle),
        angle,
        s,
        lime,
        0.125,
        0.14,
        0.114,
      );
    if (camera.zoom > 1.45) {
      const swing =
        role === 2 ? 0 : Math.sin((data.tick + mix) * 1.6 + id) * 0.21;
      instance(
        legs,
        x + swing * 0.35 * Math.cos(angle),
        h + Math.max(0, swing * 0.2),
        z + swing * 0.35 * Math.sin(angle),
        angle,
        s,
        dark,
      );
      instance(
        otherLegs,
        x - swing * 0.35 * Math.cos(angle),
        h + Math.max(0, -swing * 0.2),
        z - swing * 0.35 * Math.sin(angle),
        angle,
        s,
        dark,
      );
    }
    if (id === follow) {
      found = i;
      ring.visible = true;
      ring.position.set(x, h, z);
      ring.scale.setScalar(s);
      delta.set(x, h, z).sub(controls.target);
      controls.target.add(delta);
      camera.position.add(delta);
    }
  }
  upload(helmets, mandibles, bodies, tails, legs, otherLegs, loads, shadow);
  controls.update();
  renderer.render(scene, camera);
  return found;
}
