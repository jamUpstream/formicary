export function random(seed: string) {
  let h = 2166136261;
  for (const c of seed) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return () => {
    h = (h + 0x6d2b79f5) | 0;
    let t = Math.imul(h ^ (h >>> 15), 1 | h);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const defaults = {
  seed: "Meadow",
  size: 72,
  water: 18,
  rocks: 8,
  food: 50,
  nests: 2,
  population: 120,
  policies: Array.from({ length: 4 }, () => ({
    soldiers: 15,
    aggression: 45,
    exploration: 18,
  })),
};
export type Settings = typeof defaults;
export const Grass = 0,
  Soil = 1,
  Sand = 2,
  Rock = 3,
  Water = 4;
export function generate(s: Settings) {
  const n = s.size,
    r = random(s.seed),
    ground = new Uint8Array(n * n),
    height = new Float32Array(n * n),
    food = new Uint32Array(n * n);
  const phase = () => r() * 6.28,
    a = phase(),
    b = phase(),
    c = phase(),
    d = phase();
  const nests = [
    [0.29, 0.56],
    [0.71, 0.44],
    [0.41, 0.24],
    [0.59, 0.76],
  ]
    .slice(0, s.nests)
    .map(([x, y]) => Math.floor(x * n) + Math.floor(y * n) * n);
  for (let i = 0; i < n * n; i++) {
    const x = i % n,
      y = Math.floor(i / n),
      u = x / n,
      v = y / n;
    const shore =
      Math.abs(
        v -
          0.5 -
          0.32 * Math.cos(5 * u + 0.3 + a * 0.15) -
          0.055 * Math.sin(15 * u + b) +
          0.015 * r(),
      ) -
      s.water / 210;
    const h =
      Math.sin(x * 0.17 + b) +
      Math.cos(y * 0.2 + c) +
      0.48 * Math.sin(x * 0.36 + y * 0.29 + d);
    const patch =
      Math.sin(x * 0.32 + a) +
      Math.cos(y * 0.31 + b) +
      Math.cos((x - y) * 0.21 + c);
    height[i] = Math.max(
      0,
      Math.min(1, shore * 17) * (1.1 + h * 0.39) + r() * 0.09,
    );
    ground[i] =
      s.water && shore < 0
        ? Water
        : s.water && shore < 0.037
          ? Sand
          : patch + r() * 0.7 > 1.55
            ? Soil
            : Grass;
    if (ground[i] != Water && r() < s.rocks * 0.003 * (patch < -1.5 ? 6 : 1))
      ground[i] = Rock;
  }
  // Reserve a winding strip of dry ground towards a starter patch.
  for (const p of nests) {
    const dir = p % n < n / 2 ? 1 : -1;
    let q = p;
    for (let j = 0; j <= Math.floor(n * 0.14); j++) {
      q = p + j * dir + Math.round(Math.sin(j * 0.4) * 2) * n;
      for (let x = -2; x <= 2; x++)
        for (let y = -2; y <= 2; y++) {
          const i = q + x + y * n;
          if (!j || ground[i] >= Rock) ground[i] = j ? Grass : Soil;
          height[i] = Math.max(0.42, height[i]);
        }
    }
    food[q] = Math.round(500 + s.food * 20);
  }
  for (let j = 0; j < (s.food * n * n) / 18000; j++) {
    const i = Math.floor(r() * n * n);
    if (
      ground[i] < Rock &&
      nests.every(
        (p) =>
          Math.hypot((i % n) - (p % n), Math.floor(i / n) - Math.floor(p / n)) >
          6,
      ) &&
      !food[i]
    )
      food[i] = 60 + Math.floor(r() * 340);
  }
  return { n, ground, height, food, nests };
}
export type World = ReturnType<typeof generate>;
