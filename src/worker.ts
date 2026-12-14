import { Simulation, hz } from "./sim/core";
import type { Settings } from "./gen/world";
let sim: Simulation,
  speed = 1,
  last = 0,
  credit = 0,
  layer = -1,
  selected = 0,
  dirty = true,
  posted = 0,
  sentTick = -1;
function send() {
  const ants = new Float32Array(sim.ants.length * 10);
  let j = 0;
  const { n } = sim.world;
  for (const a of sim.ants) {
    if (a.below || (a.role === 2 && sim.colonies[a.colony].excavation >= 16.5))
      continue;
    const x = a.pos % n,
      y = Math.floor(a.pos / n);
    ants[j++] = a.id;
    ants[j++] = a.colony;
    ants[j++] = x + ((a.next % n) - x) * a.progress;
    ants[j++] = y + (Math.floor(a.next / n) - y) * a.progress;
    ants[j++] = Math.atan2(a.dy, a.dx);
    ants[j++] = a.role;
    ants[j++] = a.state;
    ants[j++] = Number(a.carrying);
    ants[j++] = a.energy;
    ants[j++] = a.hp;
  }
  const colonies = sim.colonies.map((c, k) => ({
    queen: sim.underground.queens[k],
    count: c.count,
    workers: c.workers,
    soldiers: c.soldiers,
    excavation: c.excavation,
    brood: c.brood,
    births: c.births,
    laying: c.laying,
    arrivals: c.arrivals,
    store: c.store,
    delivered: c.delivered,
    alive: c.alive,
    trip: c.trips.reduce((a, b) => a + b, 0) / (c.trips.length || 1),
  }));
  self.postMessage(
    {
      ants: ants.subarray(0, j),
      junctions: sim.underground.junctions,
      guards: sim.underground.guards(),
      offsets: sim.underground.offsets,
      colonies,
      tick: sim.tick,
      world: dirty ? sim.world : null,
      food: sim.world.food,
      field: sim.colonies[selected].fields[layer],
    },
    { transfer: [ants.buffer] },
  );
  sentTick = sim.tick;
  dirty = false;
  posted = performance.now();
}
self.onmessage = ({ data: m }) => {
  if (m.settings) {
    sim = new Simulation(m.settings as Settings);
    last = performance.now();
    credit = 0;
    selected = 0;
    dirty = true;
  }
  if (m.speed != null) speed = m.speed;
  if (m.tool) {
    sim.edit(m.tool, m.p, m.k);
    dirty = m.tool !== "Spawn" && m.tool !== "Food";
  }

  if (m.laying != null) sim.colonies[m.k].laying = m.laying;
  if (m.policies) sim.settings.policies = m.policies;
  if (m.layer != null) {
    layer = m.layer;
    selected = m.k;
  }
  send();
};
setInterval(() => {
  if (!sim) return;
  const now = performance.now();
  credit += (Math.min(250, now - last) * speed * hz) / 1000;
  last = now;
  while (credit >= 1) {
    sim.step();
    credit--;
  }
  if (speed && sim.tick !== sentTick && now - posted >= 25) send();
}, 8);
