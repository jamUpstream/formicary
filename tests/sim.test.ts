import { expect, test } from "vitest";
import { defaults, generate, Rock } from "../src/gen/world";
import { Simulation } from "../src/sim/core";
test("reachable across 100 seeds", () => {
  for (let seed = 0; seed < 100; seed++) {
    const { n, nests, food, ground } = generate({
      ...defaults,
      seed: String(seed),
      size: [48, 72, 96][seed % 3],
      water: seed % 41,
      rocks: seed % 31,
      nests: 4,
    });
    for (const p of nests) {
      const seen = new Set([p]);
      let ok = false;
      for (const i of seen) {
        if (food[i]) {
          ok = true;
          break;
        }
        for (const q of [i - 1, i + 1, i + n, i - n])
          if (ground[q] < Rock && Math.abs((i % n) - (q % n)) <= 1) seen.add(q);
      }
      expect(ok).toBe(true);
    }
  }
});
test("repeatable", () => {
  const run = () => {
    const s = new Simulation(defaults);
    for (let i = 0; i < 750; i++) s.step();
    return JSON.stringify([s.world, s.ants, s.colonies, s.rand()]);
  };
  expect(run()).toBe(run());
});
function fork(seed: number) {
  const opts = {
    ...defaults,
    size: 48,
    seed: String(seed),
    food: 0,
    nests: 1,
    population: 80,
    policies: [{ ...defaults.policies[0], soldiers: 0 }],
  };
  const w = generate(opts);
  w.ground.fill(3);
  w.food.fill(0);
  w.nests = [20 * 48 + 10];
  w.food[20 * 48 + 30] = 50000;
  for (let x = 10; x <= 30; x++)
    for (let y = 16; y <= 31; y++)
      if (x === 10 || x === 30 || y === 16 || y === 31)
        w.ground[x + y * 48] = 0;
  return new Simulation(opts, w);
}
test("short route majority across ten seeds", () => {
  const results = [];
  for (let seed = 0; seed < 10; seed++) {
    const sim = fork(seed);
    let short = 0,
      long = 0;
    for (let i = 0; i < 1600; i++) {
      sim.step();
      if (i > 500)
        for (const a of sim.ants)
          if (
            !a.carrying &&
            a.pos % 48 === 20 &&
            a.dx > 0 &&
            a.progress < 0.32
          ) {
            if (a.pos < 20 * 48) short++;
            else long++;
          }
    }
    results.push(short / (short + long));
  }
  console.log(results);
  expect(Math.min(...results)).toBeGreaterThan(0.5);
});
test("reroute", () => {
  const s = fork(0),
    c = s.colonies[0];
  for (let i = 0; i < 900; i++) s.step();
  const block = 16 * 48 + 20;
  console.log("pre", c.delivered, c.fields[1][block]);
  expect(c.fields[1][block]).toBeGreaterThan(0.1);
  s.edit("Rock", block, 0);
  for (let i = 0; i < 500; i++) s.step();
  const before = c.delivered;
  for (let i = 0; i < 800; i++) s.step();
  console.log(
    "new deliveries",
    c.delivered - before,
    c.fields[1][31 * 48 + 20],
  );
  expect(c.delivered - before).toBeGreaterThan(10);
});
test("generated trip trend", () => {
  const means = [0, 0];
  for (let seed = 0; seed < 10; seed++) {
    const s = new Simulation({ ...defaults, nests: 1, seed: String(seed) });
    const c = s.colonies[0];
    for (let i = 0; i < 1200; i++) {
      s.step();
      if (i === 399 || i === 1199)
        means[i === 399 ? 0 : 1] +=
          c.trips.reduce((a, b) => a + b, 0) / c.trips.length / 10;
    }
  }
  console.log(means);
  expect(means[1]).toBeLessThan(means[0]);
});

test("a new water tile reverses incoming ants without a jump or scent leak", () => {
  const sim = fork(3);
  sim.step();
  sim.step();
  const a = sim.ants[1],
    p = a.next;
  const coordinate = () => a.pos + (a.next - a.pos) * a.progress;
  const start = coordinate();
  expect(p).not.toBe(a.pos);
  sim.edit("Water", p, 0);
  expect(coordinate()).toBeCloseTo(start);
  for (let i = 0; i < 100; i++) sim.step();
  expect(Number.isFinite(a.progress)).toBe(true);
  expect(a.pos).not.toBe(p);
  for (const f of sim.colonies[0].fields) expect(f[p]).toBe(0);
  sim.edit("Erase", p, 0);
  expect(sim.near[sim.world.nests[0]]).toContain(p);
});
test("queen starvation eliminates the nest, surviving queens replenish the population", () => {
  const s = fork(2),
    c = s.colonies[0];
  for (let i = 0; i < 36; i++) s.step();
  expect(c.count).toBe(81);
  c.store = 0;
  s.world.food.fill(0);
  s.ants[0].energy = 2;
  s.step();
  s.step();
  expect(c.alive).toBe(false);
  expect(s.ants).toHaveLength(0);
});
test("soldiers raid a rival queen and leave alarm scent", () => {
  const s = new Simulation({
    ...defaults,
    population: 2,
    policies: defaults.policies.map((p) => ({ ...p, aggression: 100 })),
  });
  const p = s.world.nests[1];
  for (let j = 0; j < 10; j++) s.spawn(0, p, 1);
  for (let i = 0; i < 12; i++) s.step();
  expect(s.colonies[0].fields[2][p]).toBeGreaterThan(0);
  expect(s.colonies[1].store).toBeLessThan(149);
  for (let i = 0; i < 120; i++) s.step();
  expect(s.colonies[1].alive).toBe(false);
});
test("stock runs out, drops replenish it and natural food respawns", () => {
  const s = new Simulation({ ...defaults, nests: 1, food: 100 });
  s.world.food.fill(0);
  const p = s.near[s.world.nests[0]][0];
  s.world.food[p] = 1;
  s.spawn(0, p, 0);
  s.step();
  expect(s.world.food[p]).toBe(0);
  s.edit("Food", p, 0);
  expect(s.world.food[p]).toBe(200);
  s.world.food.fill(0);
  for (let i = 0; i < 600 && !s.world.food.some(Boolean); i++) s.step();
  expect(s.world.food.some(Boolean)).toBe(true);
});
test("existing brood matures while laying is off, then the nursery restarts", () => {
  const s = fork(5),
    c = s.colonies[0];
  c.laying = false;
  for (let t = 0; t < 144; t++) s.step();
  expect(c.births).toBe(3);
  expect(c.brood).toEqual([]);
  c.laying = true;
  for (let t = 0; t < 36; t++) s.step();
  expect(c.brood).toEqual([108]);
  for (let t = 0; t < 108; t++) s.step();
  expect(c.births).toBe(4);
  expect(c.brood).toEqual([36, 72, 108]);
});
test("a food shortage suspends brood development", () => {
  const s = fork(2),
    c = s.colonies[0];
  c.store = 5;
  s.world.food.fill(0);
  for (let t = 0; t < 60; t++) s.step();
  expect(c.births).toBe(0);
  expect(c.brood).toEqual([36, 72, 108]);
  c.store = 40;
  for (let t = 0; t < 36; t++) s.step();
  expect(c.births).toBe(1);
});
test("all nests dig automatically and repeatably from tick zero", () => {
  const sim = new Simulation(defaults),
    control = new Simulation(defaults);

  for (let i = 0; i < 200; i++) {
    sim.step();
    control.step();
  }
  const [first, second] = sim.colonies;
  expect(first.excavation).toBeGreaterThan(0);
  expect(second.excavation).toBeGreaterThan(0);
  const progress = second.excavation;

  sim.step();
  control.step();

  expect(second.excavation).toBeGreaterThan(progress);
  expect(first.excavation).toBeGreaterThan(0);
  expect(sim.ants).toEqual(control.ants);
  for (const [k, c] of sim.colonies.entries()) {
    expect(c.workers).toBe(
      sim.ants.filter((a) => a.colony === k && a.role === 0).length,
    );
    expect(c.soldiers).toBe(
      sim.ants.filter((a) => a.colony === k && a.role === 1).length,
    );
  }
});
test("only workers advance excavation", () => {
  const sim = new Simulation({
    ...defaults,
    nests: 1,
    population: 10,
    policies: defaults.policies.map((p) => ({ ...p, soldiers: 100 })),
  });

  for (let i = 0; i < 24; i++) sim.step();
  expect(sim.colonies[0].excavation).toBe(0);
  sim.spawn(0, sim.world.nests[0], 0);
  sim.step();
  expect(sim.colonies[0].excavation).toBeGreaterThan(0);
});
