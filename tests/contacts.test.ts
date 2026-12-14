import { expect, test } from "vitest";
import { Simulation, hz } from "../src/sim/core";
import { defaults } from "../src/gen/world";

test("rivals dig, connect and fight without a view being opened", () => {
  const s = new Simulation(defaults);
  let contact = 0,
    combat = 0;
  const fought = new Set<number>();
  for (let j = 1; j <= 120 * hz; j++) {
    s.step();
    const link = s.underground.junctions[0];
    if (!link) continue;
    if (!contact) contact = j;
    if (link.fighting && !combat) {
      combat = j;
      const guards = s.underground.guards().filter((g) => g.fighting);
      expect(guards.length).toBe(2);
      for (const g of guards) {
        expect(Math.hypot(g.x - link.x, g.z - link.z)).toBeLessThan(1);
        const ant = s.ants.find((a) => a.below && a.colony === g.k)!;
        expect(ant.role).toBe(1);
        fought.add(ant.id);
      }
    }
  }
  const [link] = s.underground.junctions;
  console.log({
    contact: contact / hz,
    combat: combat / hz,
    hits: link.hits,
    losses: link.losses,
  });
  expect(contact).toBeGreaterThan(0);
  expect(combat).toBeGreaterThan(contact);
  expect(link.losses).toBeGreaterThan(0);
  expect(s.ants.filter((a) => fought.has(a.id)).length).toBeLessThan(2);
  s.colonies.forEach((c, k) =>
    expect(c.soldiers).toBe(
      s.ants.filter((a) => a.colony === k && a.role === 1).length,
    ),
  );
});

test("peaceful neighbors share a junction without underground losses", () => {
  const s = new Simulation({
    ...defaults,
    policies: defaults.policies.map((p) => ({ ...p, aggression: 0 })),
  });
  for (let i = 0; i < hz * 120; i++) s.step();
  expect(s.underground.guards()).toHaveLength(2);
  expect(s.underground.junctions[0]).toMatchObject({
    hits: 0,
    losses: 0,
    fighting: false,
  });
});

test("a solo colony builds without underground rivals", () => {
  const s = new Simulation({ ...defaults, nests: 1 });
  for (let i = 0; i < 300; i++) s.step();
  expect(s.colonies[0].excavation).toBeGreaterThan(0);
  expect(s.underground.junctions).toHaveLength(0);
  expect(s.ants.some((a) => a.below)).toBe(false);
});

test("four colonies have distinct positions and maintain one contact per pair", () => {
  const s = new Simulation({ ...defaults, nests: 4 });
  for (let j = 0; j < 180 * hz; j++) s.step();
  expect(new Set(s.underground.offsets).size).toBe(4);
  const pairs = s.underground.junctions.map(({ a, b }) =>
    [a, b].sort().join("-"),
  );
  expect(pairs.length).toBeGreaterThanOrEqual(3);
  expect(new Set(pairs).size).toBe(pairs.length);
  expect(s.underground.guards().length).toBeLessThanOrEqual(12);
});
