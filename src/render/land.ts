import * as T from "three";
import { random, Rock, Water, Grass, type World } from "../gen/world";
export const colors = ["#ff6544", "#50baff", "#ba82ff", "#ffd247"];
export const names = ["Ember", "Azure", "Iris", "Honey"];
export function elevation(w: World, x: number, y: number) {
  const i = Math.floor(x),
    j = Math.floor(y),
    h = (u: number, v: number) =>
      w.height[
        Math.max(0, Math.min(w.n - 1, u)) +
          w.n * Math.max(0, Math.min(w.n - 1, v))
      ];
  const a = x - i,
    b = y - j;
  return (
    ((1 - a) * h(i, j) + a * h(i + 1, j)) * (1 - b) +
    ((1 - a) * h(i, j + 1) + a * h(i + 1, j + 1)) * b
  );
}
const obj = new T.Object3D();
export function stamp(
  mesh: T.InstancedMesh,
  x: number,
  h: number,
  z: number,
  w: number,
  y: number,
  d: number,
  color: T.ColorRepresentation,
  angle = 0,
  lean = 0,
) {
  const i = mesh.count++;
  obj.position.set(x, h, z);
  obj.scale.set(w, y, d);
  obj.rotation.set(0, angle, lean, "YXZ");
  obj.updateMatrix();
  mesh.setMatrixAt(i, obj.matrix);
  mesh.setColorAt(i, new T.Color(color));
}
export function batch(
  parent: T.Object3D,
  geo: T.BufferGeometry,
  num: number,
  material: T.Material = new T.MeshLambertMaterial({ flatShading: true }),
) {
  const m = new T.InstancedMesh(geo, material, num);
  m.count = 0;
  m.frustumCulled = false;
  parent.add(m);
  return m;
}
export function shadows(parent: T.Object3D, num: number) {
  const cv = document.createElement("canvas");
  cv.width = cv.height = 64;
  const ctx = cv.getContext("2d")!,
    grad = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, "#25180989");
  grad.addColorStop(0.6, "#35210942");
  grad.addColorStop(1, "#35210900");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);
  return batch(
    parent,
    new T.PlaneGeometry(2, 2).rotateX(-Math.PI / 2),
    num,
    new T.MeshBasicMaterial({
      map: new T.CanvasTexture(cv),
      transparent: true,
      depthWrite: false,
    }),
  );
}
export function landscape(w: World, seed: string) {
  const { ground: g, n } = w,
    r = random(seed + "land"),
    group = new T.Group(),
    positions: number[] = [],
    tints: number[] = [];
  const stones = batch(group, new T.DodecahedronGeometry(), n * n * 3),
    blades = batch(group, new T.ConeGeometry(1, 1, 4), n * n * 6);
  const shade = shadows(group, n * n * 2),
    rings = batch(group, new T.CylinderGeometry(1, 1, 1, 12), 64);
  const grid: T.Vector3[] = [];
  for (let y = 0; y <= n; y++)
    for (let x = 0; x <= n; x++) {
      const u = x - 0.5 + (r() - 0.5) * 0.45,
        v = y - 0.5 + (r() - 0.5) * 0.45;
      grid.push(new T.Vector3(u, elevation(w, u, v), v));
    }
  const pal = [
    ["#b6bb65", "#86a752"],
    ["#c28a53", "#ebb773"],
    ["#efd097", "#f9dc9c"],
    ["#bdac73", "#a6966d"],
    ["#4ebcb4", "#287f91"],
  ];
  for (let i = 0; i < n * n; i++) {
    const r = random(seed + ":" + i);
    const x = i % n,
      z = Math.floor(i / n),
      j = x + z * (n + 1),
      kind = g[i],
      h = w.height[i];
    const tone =
      0.5 +
      0.22 * Math.sin(x * 0.38 + z * 0.22) +
      0.2 * Math.cos(z * 0.56) +
      r() * 0.15;
    const base = new T.Color(pal[kind][0]).lerp(
      new T.Color(pal[kind][1]),
      tone,
    );
    const tri = (a: number, b: number, c: number) => {
      const col = base.clone().multiplyScalar(0.92 + r() * 0.14);
      for (const k of [a, b, c]) {
        const p = grid[k];
        positions.push(p.x, p.y, p.z);
        tints.push(col.r, col.g, col.b);
      }
    };
    tri(j, j + n + 1, j + 1);
    tri(j + 1, j + n + 1, j + n + 2);
    if (kind === Rock) {
      const size = 0.42 + r() * 0.47;
      stamp(
        shade,
        x + 0.2,
        h + 0.09,
        z + 0.1,
        size * 1.55,
        1,
        size * 1.4,
        0xffffff,
      );
      stamp(
        stones,
        x,
        h + 0.16,
        z,
        size,
        size * (0.52 + r() * 0.66),
        size * 0.84,
        r() < 0.5 ? "#827967" : "#999182",
        r() * 6,
        r() * 0.5,
      );
      for (let b = 0; b < 3; b++)
        stamp(
          stones,
          x + r() - 0.5,
          h + 0.05,
          z + r() - 0.5,
          0.21,
          0.18,
          0.25,
          "#ab9d82",
          r() * 6,
        );
    } else if (kind === Water) {
      if (r() < 0.24)
        stamp(
          stones,
          x,
          h + 0.052,
          z,
          0.15 + r() * 0.5,
          0.015,
          0.034,
          "#a0e5d5",
        );
    } else if (kind === Grass && r() < 0.31) {
      const size = 0.26 + r() ** 3 * 0.59,
        angle = r() * 6;
      stamp(shade, x, h + 0.055, z, size, 1, size, 0xaaaaaa);
      for (let b = 0; b < 6; b++) {
        const t = angle + b * 2.4;
        stamp(
          blades,
          x + Math.cos(t) * size * 0.25,
          h + size * 0.23,
          z - Math.sin(t) * size * 0.25,
          size * 0.155,
          size * (0.58 + r() * 0.63),
          size * 0.1,
          b % 2 ? "#54762d" : "#88a634",
          t,
          -r() * 1.15,
        );
      }
      if (r() < 0.14)
        for (let b = 0; b < 3; b++)
          stamp(
            stones,
            x + r() * 0.45,
            h + size * 0.59,
            z + r() * 0.45,
            0.095,
            0.09,
            0.095,
            b ? "#fff5d1" : "#ffc135",
          );
    } else if (r() < 0.15)
      stamp(stones, x, h + 0.04, z, 0.11, 0.07, 0.085, "#ccb481");
  }
  w.nests.forEach((p, k) => {
    const x = p % n,
      z = Math.floor(p / n),
      h = w.height[p];
    stamp(shade, x + 0.2, h + 0.09, z, 2.8, 1, 2.6, 0xffffff);
    for (let b = 0; b < 5; b++)
      stamp(
        rings,
        x,
        h + b * 0.16,
        z,
        1.72 - b * 0.22,
        0.24,
        1.72 - b * 0.22,
        ["#a8673a", "#91522c", "#ac6632", "#b9743c", "#c58648"][b],
        b,
      );
    stamp(rings, x, h + 0.77, z, 0.54, 0.07, 0.54, "#301d17");
    for (let b = 0; b < 25; b++) {
      const t = b * 2.4,
        d = 1.1 + r(),
        s = r() * 0.26 + 0.12;
      stamp(
        stones,
        x + d * Math.cos(t),
        h + 0.12 + (2 - d) * 0.39,
        z + d * Math.sin(t),
        s,
        s * 0.68,
        s,
        b % 2 ? "#ab6631" : "#d38d49",
      );
    }
    stamp(rings, x - 0.8, h + 1.47, z - 0.23, 0.047, 2.6, 0.047, "#503421");
    stamp(rings, x - 0.31, h + 2.42, z - 0.23, 0.56, 0.67, 0.06, colors[k]);
  });
  // Stitch the irregular perimeter to the diorama base.
  const edge = (a: number, b: number) => {
    const p = grid[a],
      q = grid[b];
    positions.push(
      p.x,
      p.y,
      p.z,
      q.x,
      q.y,
      q.z,
      p.x,
      -0.02,
      p.z,
      q.x,
      q.y,
      q.z,
      q.x,
      -0.02,
      q.z,
      p.x,
      -0.02,
      p.z,
    );
    for (let i = 0; i < 6; i++) tints.push(0.28, 0.13, 0.063);
  };
  for (let i = 0; i < n; i++) {
    const end = n * (n + 1) + i,
      j = i * (n + 1);
    edge(i, i + 1);
    edge(end + 1, end);
    edge(j + n + 1, j);
    edge(j + n, j + 2 * n + 1);
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
  geo.setAttribute("color", new T.Float32BufferAttribute(tints, 3));
  geo.computeVertexNormals();
  const floor = new T.Mesh(
    geo,
    new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide }),
  );
  group.add(floor);
  const slab = new T.Mesh(
    new T.BoxGeometry(n, 3, n),
    new T.MeshLambertMaterial({ color: "#875938" }),
  );
  slab.position.set(n / 2 - 0.5, -1.51, n / 2 - 0.5);
  group.add(slab);
  return { group, floor };
}
