import {
  generate,
  random,
  Rock,
  Water,
  type Settings,
  type World,
} from "../gen/world";
export const hz = 12,
  limit = 5000;
export const states = [
  "Explore",
  "Follow trail",
  "Carry food",
  "Return",
  "Fight",
  "Flee",
  "Lay eggs",
];
import { Underground, entrances } from "./underground";
export class Ant {
  below = false;
  next: number;
  progress = 0;
  path: number[] = [];
  state = 0;
  carrying = false;
  steps = 0;
  back = 0;
  energy = 1200;
  hp = 4;
  dx = 0;
  dy = 0;
  constructor(
    public id: number,
    public colony: number,
    public pos: number,
    public role: number,
  ) {
    this.next = pos;
    this.hp = [4, 12, 240][role];
    if (role === 2) this.state = 6;
  }
}
function colony(home: number, n: number) {
  return {
    home,
    alive: true,
    store: 150,
    count: 0,
    delivered: 0,
    arrivals: [] as number[],
    brood: [hz * 3, hz * 6, hz * 9],
    laying: true,
    raidUntil: -1,
    excavation: 0,
    workers: 0,
    soldiers: 0,
    births: 0,
    trips: [] as number[],
    totalLength: 0,
    fields: Array.from({ length: 3 }, () => new Float32Array(n * n)),
  };
}
export type Colony = ReturnType<typeof colony>;
export class Simulation {
  underground: Underground;
  tick = 0;
  serial = 0;
  ants: Ant[] = [];
  colonies: Colony[];
  rand: () => number;
  near: number[][] = [];
  scratch: Float32Array<ArrayBuffer>;
  occupants: Int32Array;
  links = new Int32Array(limit);
  constructor(
    public settings: Settings,
    public world: World = generate(settings),
  ) {
    const { n, nests } = world;
    this.underground = new Underground(settings, entrances(nests, n));
    this.rand = random(settings.seed + "ants");
    this.colonies = nests.map((h) => colony(h, n));
    this.scratch = new Float32Array(n * n);
    this.occupants = new Int32Array(n * n);
    this.reconnect();
    nests.forEach((p, k) => {
      this.spawn(k, p, 2);
      for (let j = 1; j < settings.population; j++) this.spawn(k, p);
    });
  }
  reconnect() {
    const { n, ground: g } = this.world;
    for (let i = 0; i < n * n; i++) {
      const list: number[] = [];
      for (let x = -1; x <= 1; x++)
        for (let y = -1; y <= 1; y++) {
          const q = i + x + y * n;
          if (
            (x || y) &&
            (i % n) + x >= 0 &&
            (i % n) + x < n &&
            g[q] < Rock &&
            (!x || !y || (g[i + x] < Rock && g[i + y * n] < Rock))
          )
            list.push(q);
        }
      this.near[i] = list;
    }
  }
  spawn(
    k: number,
    p: number,
    role = this.rand() * 100 < this.settings.policies[k].soldiers ? 1 : 0,
  ) {
    const c = this.colonies[k];
    if (!c.alive || this.ants.length >= limit || this.world.ground[p] >= Rock)
      return;
    const a = new Ant(++this.serial, k, p, role);
    this.ants.push(a);
    if (p === c.home) this.underground.enlist(a);
    c.count++;
    if (role === 0) c.workers++;
    if (role === 1) c.soldiers++;
  }
  // Only adjacent cells and the ant's own outbound history are available here.
  choose(a: Ant, enemy?: Ant) {
    const { n, food, ground } = this.world,
      p = a.pos,
      c = this.colonies[a.colony],
      policy = this.settings.policies[a.colony];
    const [home, trail, alarm] = c.fields,
      options = this.near[p];
    const returning = a.carrying || a.energy < 410 || a.steps > 95;
    const scout = this.rand() * 100 < policy.exploration / (1 + trail[p] * 2);
    const prev = a.path.at(-1);
    let best = -Infinity,
      target = p;
    a.state = enemy ? 5 : a.carrying ? 2 : returning ? 3 : 0;
    for (const q of options) {
      const dx = (q % n) - (p % n),
        dy = Math.floor(q / n) - Math.floor(p / n);
      const straight =
        (dx * a.dx + dy * a.dy) /
        Math.sqrt((dx * dx + dy * dy) * (a.dx * a.dx + a.dy * a.dy) || 1);
      let score =
        this.rand() * 1.9 + straight * 1.15 - (ground[q] === 2 ? 0.3 : 0);
      if (enemy) {
        score +=
          3 *
          (dx * ((p % n) - (enemy.pos % n)) +
            dy * (Math.floor(p / n) - Math.floor(enemy.pos / n)));
      } else if (returning) {
        score += home[q] * 8 + (q === prev ? 13 : 0) + (q === c.home ? 100 : 0);
      } else {
        if (food[q] && !a.role) score += 100;
        if (!scout) {
          score += trail[q] * 7;
          if (a.role) score += alarm[q] * policy.aggression * 0.16;
        }
        if (a.path.includes(q)) score -= 12;
      }
      if (score > best) {
        best = score;
        target = q;
      }
    }
    if (!returning && !enemy && !scout && trail[target] > 0.08) a.state = 1;
    if (returning) {
      if (target === prev) a.path.pop();
      else a.path.length = 0;
    } else {
      const loop = a.path.indexOf(target);
      if (loop >= 0) a.path.length = loop;
      else a.path.push(p);
    }
    a.dx = (target % n) - (p % n);
    a.dy = Math.floor(target / n) - Math.floor(p / n);
    a.next = target;
  }
  diffuse() {
    for (const c of this.colonies)
      for (let k = 0; k < 3; k++) {
        const src = c.fields[k],
          dst = this.scratch;
        for (let i = 0; i < src.length; i++) {
          if (this.world.ground[i] >= Rock) {
            dst[i] = 0;
            continue;
          }
          const ns = this.near[i];
          let sum = 0;
          for (let j = 0; j < ns.length; j++) sum += src[ns[j]];
          const v =
            src[i] * (k === 2 ? 0.77 : 0.945) +
            (0.029 * sum) / (ns.length || 1);
          dst[i] = v > 0.002 ? v : 0;
        }
        this.scratch = src;
        c.fields[k] = dst;
      }
  }
  act(a: Ant) {
    const c = this.colonies[a.colony],
      p = a.pos,
      { food } = this.world;
    const [home, trail, alarm] = c.fields;
    if (this.world.ground[p] >= Rock) {
      this.choose(a);
      return;
    }
    if (p === c.home) {
      if (a.carrying) {
        c.store++;
        c.delivered++;
        c.arrivals.push(this.tick);
        if (c.arrivals.length > 32) c.arrivals.shift();
        c.totalLength += a.steps;
        c.trips.push(a.steps);
        if (c.trips.length > 100) c.trips.shift();
        a.carrying = false;
      }
      this.underground.enlist(a);
      if (a.below) return;
      a.steps = a.back = a.path.length = 0;
      if (a.energy < 950 && c.store >= 0.2) {
        c.store -= 0.2;
        a.energy = 1200;
      }
    } else if (!a.role && !a.carrying && food[p]) {
      food[p]--;
      a.carrying = true;
      a.back = 0;
    }
    if (a.carrying) {
      const strength =
        (2 * Math.exp(-0.075 * a.back++)) / (1 + a.steps * 0.012);
      trail[p] = Math.min(3, Math.max(trail[p], strength) + 0.08 * strength);
    } else if (a.steps <= 95 && a.energy >= 410)
      home[p] = Math.max(home[p], 2 * Math.exp(-0.065 * a.path.length));
    let enemy: Ant | undefined;
    if (this.colonies.length > 1) {
      const ns = this.near[p];

      outer: for (let j = -1; j < ns.length; j++) {
        for (
          let i = this.occupants[j < 0 ? p : ns[j]];
          i >= 0;
          i = this.links[i]
        ) {
          const e = this.ants[i];
          if (
            !e.below &&
            e.colony !== a.colony &&
            e.hp > 0 &&
            (a.role || e.role === 1)
          ) {
            enemy = e;
            break outer;
          }
        }
      }
    }
    if (enemy) {
      alarm[p] = 3;
      if (
        a.role &&
        this.rand() * 110 < this.settings.policies[a.colony].aggression + 10
      ) {
        a.state = 4;
        // A queen sheltered away from the original chamber is harder to
        // injure through an entrance raid. Food remains exposed.
        const queen = this.underground.queens[enemy.colony];
        enemy.hp -= enemy.role === 2 && queen.room !== 1 ? 1 : 2;
        const rival = this.colonies[enemy.colony];
        if (enemy.role === 2 && rival.store >= 1) {
          rival.store--;
          a.carrying = true;
        }
        return;
      }
    }
    this.choose(a, enemy);
  }

  step() {
    // All colonies advance here, even when the renderer is on the surface.
    for (const c of this.colonies)
      if (c.alive && c.workers) {
        c.excavation += Math.min(1.65, Math.sqrt(c.workers / 100)) / hz;
      }
    this.tick++;
    this.underground.step(this.colonies, this.tick, hz);
    if (this.tick % 6 === 0) this.diffuse();
    const { ground, food, n } = this.world;
    if (this.tick % (hz * 12) === 0 && this.settings.food) {
      const i = Math.floor(this.rand() * n * n);
      if (
        ground[i] < Rock &&
        !food[i] &&
        !this.world.nests.includes(i) &&
        this.rand() * 100 < this.settings.food
      )
        food[i] = Math.floor(80 + this.rand() * 240);
    }
    this.occupants.fill(-1);
    for (let i = 0; i < this.ants.length; i++) {
      if (this.ants[i].below) continue;
      const a = this.ants[i],
        p = a.pos;
      // Detect a breach before combat so it is independent of ant update order.
      if (a.role === 1 && a.hp > 0 && this.colonies.length > 1) {
        for (const rival of this.colonies) {
          if (
            rival !== this.colonies[a.colony] &&
            rival.alive &&
            (p === rival.home || this.near[p].includes(rival.home))
          )
            rival.raidUntil = this.tick + hz * 8;
        }
      }
      this.links[i] = this.occupants[p];
      this.occupants[p] = i;
    }
    for (const a of this.ants) {
      const c = this.colonies[a.colony];
      if (a.hp <= 0) continue;
      a.energy--;
      if (a.below) continue;
      if (a.role === 2) {
        if (this.tick % hz === 0 && c.store >= 0.1) {
          c.store -= 0.1;
          a.energy = 1200;
        }
        // A developing brood needs food. Mature pupae wait when the world is full.
        if (c.store > 10) {
          for (let i = 0; i < c.brood.length; i++)
            c.brood[i] = Math.max(0, c.brood[i] - 1);
          if (c.brood[0] === 0 && this.ants.length < limit) {
            c.brood.shift();
            c.store -= 2;
            this.spawn(a.colony, a.pos);
            c.births++;
          }
          if (c.laying && this.tick % (3 * hz) === 0 && c.brood.length < 3)
            c.brood.push(9 * hz);
        }
        continue;
      }
      a.progress +=
        [0.32, 0.38, 0.24, 0.32, 0.32][ground[a.next]] /
        (a.dx && a.dy ? 1.414 : 1);
      if (a.progress >= 1 || (a.pos === a.next && a.state !== 4)) {
        if (a.pos !== a.next) a.steps++;
        a.progress = Math.max(0, a.progress - 1);
        a.pos = a.next;
        this.act(a);
      }
    }
    for (const a of this.ants)
      if (a.role === 2 && (a.hp <= 0 || a.energy <= 0))
        this.colonies[a.colony].alive = false;
    let count = 0;
    for (const a of this.ants) {
      const c = this.colonies[a.colony];
      if (a.energy <= 0 || a.hp <= 0 || !c.alive) {
        c.count--;
        if (a.role === 0) c.workers--;
        if (a.role === 1) c.soldiers--;
      } else this.ants[count++] = a;
    }
    this.ants.length = count;
    this.underground.cleanup(this.colonies);
  }
  edit(tool: string, p: number, k: number) {
    const { n, ground, food, nests } = this.world;
    if (p < 0 || p >= n * n) return;
    if (tool === "Spawn") {
      for (let i = 0; i < 10; i++) this.spawn(k, p);
      return;
    }
    if (nests.includes(p)) return;
    if (tool === "Food") {
      if (ground[p] < Rock) food[p] += 200;
      return;
    }
    if (tool === "Erase") {
      ground[p] = 0;
      food[p] = 0;
    } else {
      // Reverse an in-flight step continuously when its destination is covered.
      for (const a of this.ants)
        if (a.next === p && a.pos !== p) {
          a.next = a.pos;
          a.pos = p;
          a.progress = 1 - a.progress;
          a.dx *= -1;
          a.dy *= -1;
        }
      ground[p] = tool === "Water" ? Water : Rock;
      food[p] = 0;
      for (const c of this.colonies) for (const field of c.fields) field[p] = 0;
    }
    this.reconnect();
  }
}
