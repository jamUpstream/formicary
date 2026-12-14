import { test, expect } from "vitest";
import { Simulation, hz } from "../src/sim/core";
import { defaults } from "../src/gen/world";
import { passage } from "../src/sim/underground";

test("peaceful queens stay in place, even with many available rooms", () => {
  const s = new Simulation({ ...defaults, nests: 1 });
  for (let t = 0; t < 180 * hz; t++) s.step();
  expect(s.underground.queens[0]).toMatchObject({
    room: 1,
    target: 1,
    alert: "",
  });
});

test("an entrance raid triggers an independent retreat through finished passages", () => {
  const s = new Simulation(defaults),
    u = s.underground,
    c = s.colonies[0],
    q = u.queens[0];
  c.excavation = 110;
  s.spawn(1, c.home, 1);
  for (let i = 0; i < hz; i++) s.step();
  expect(q.alert).toBe("Entrance raid");
  expect(q.target).toBeGreaterThanOrEqual(4);
  expect(u.queens[1].target).toBe(1);
  const layout = u.layouts[0],
    target = q.target,
    room = layout.rooms[target];
  expect(room.end + 3.5).toBeLessThanOrEqual(c.excavation);
  const depth = (p: { x: number; z: number }) => Math.hypot(p.x, p.z + 13);
  expect(depth(room)).toBeGreaterThanOrEqual(depth(layout.rooms[1]) + 4);
  const points = layout.rooms.flatMap((r, index) =>
    r.end + 3.5 <= c.excavation ? passage(layout, index, u.offsets[0]) : [],
  );
  for (let j = 0; j < 1500 && q.room !== target; j++) {
    const { x, z } = q;
    s.step();
    expect(Math.hypot(q.x - x, q.z - z)).toBeLessThan(0.32);
    expect(points.some((p) => p.x === q.x && p.z === q.z)).toBe(true);
  }
  expect(q.room).toBe(target);
  expect(q.x).toBeCloseTo(u.offsets[0] + room.x);
  expect(q.z).toBeCloseTo(room.z);
});
test("a queen waits for shelter instead of entering unfinished rooms", () => {
  const s = new Simulation({ ...defaults, nests: 1 }),
    c = s.colonies[0],
    q = s.underground.queens[0];
  c.excavation = 17;
  c.raidUntil = 60 * hz;
  for (let i = 0; i < hz; i++) s.step();
  expect(q).toMatchObject({ room: 1, target: 1, alert: "Entrance raid" });
  for (let i = 0; i < 42 * hz; i++) s.step();
  expect(q.target).not.toBe(1);
});
test("nearby underground battles cause escape without player actions", () => {
  const s = new Simulation(defaults);
  const moved = new Set<number>();
  for (let i = 0; i < 120 * hz; i++) {
    s.step();
    s.underground.queens.forEach((q, k) => {
      if (q.alert === "Tunnel fight" && q.room !== q.target) moved.add(k);
    });
  }
  console.log("fleeing colonies", Array.from(moved));
  expect(moved.size).toBeGreaterThan(0);
});
