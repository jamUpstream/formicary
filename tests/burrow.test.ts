import { expect, test } from "vitest";
import { BEDROCK, Burrow } from "../src/gen/burrow";

test("a return visit reconstructs the same branches regardless of time sampling", () => {
  const continuous = new Burrow("Meadow", 0);
  const late = new Burrow("Meadow", 0);
  for (let t = 0; t <= 3600; t += 3) continuous.advance(t);
  late.advance(3600);
  expect(late.rooms).toEqual(continuous.rooms);
  const other = new Burrow("Meadow", 1),
    alternate = new Burrow("Fern", 0);
  for (const layout of [other, alternate]) {
    layout.advance(3600);
    expect(layout.rooms.map((r) => r.parent)).not.toEqual(
      late.rooms.map((r) => r.parent),
    );
  }
});
test("tunnels continue past the original view and always join an existing chamber", () => {
  const sizes = [];
  for (let seed = 0; seed < 25; seed++) {
    const nest = new Burrow(String(seed), seed % 4);
    nest.advance(100);
    const initial = nest.rooms.length;
    nest.advance(3600);
    const mid = nest.rooms.length;
    nest.advance(7200);
    const all = nest.rooms;
    sizes.push(all.length);
    expect(mid).toBeGreaterThan(initial);
    expect(all.length).toBeGreaterThan(mid + 450);
    expect(all.some((r) => Math.abs(r.x) > 48)).toBe(true);
    expect(
      all
        .slice(1)
        .every(
          (r, i) =>
            r.parent >= 0 &&
            r.parent <= i &&
            all[r.parent].end <= r.start &&
            r.z >= -8 &&
            r.end > r.start,
        ),
    ).toBe(true);
  }
  console.log(
    "Chambers at 7200 excavation seconds",
    Math.min(...sizes),
    Math.max(...sizes),
  );
});

import { passage } from "../src/sim/underground";
test("bedrock stops rooms and curved passages without stopping lateral growth", () => {
  let rooms = 0,
    deepest = -Infinity;
  for (let i = 0; i < 40; i++) {
    const layout = new Burrow("rock" + i, i % 4);
    layout.advance(1200);
    const reach = () => Math.max(...layout.rooms.map((p) => Math.abs(p.x)));
    const initial = reach();
    layout.advance(3600);
    expect(reach()).toBeGreaterThan(initial);
    let bottom = -Infinity;
    layout.rooms.forEach((room, index) => {
      rooms++;
      bottom = Math.max(bottom, room.z + room.radius);
      for (const p of passage(layout, index, 0))
        bottom = Math.max(bottom, p.z + 1.55);
    });
    expect(bottom).toBeLessThanOrEqual(BEDROCK);
    deepest = Math.max(deepest, bottom);
  }
  console.log({ rooms, deepest, bedrock: BEDROCK });
});
