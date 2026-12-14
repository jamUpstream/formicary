import { Burrow } from "../gen/burrow";
import { random, type Settings } from "../gen/world";
import type { Ant, Colony } from "./core";

export type Point = { x: number; z: number };
type Sample = Point & {
  k: number;
  index: number;
  step: number;
  radius: number;
};
export type Junction = Point & {
  a: number;
  b: number;
  fighting: boolean;
  hits: number;
  losses: number;
};
type Patrol = { ant: Ant; path: Point[]; at: number };
export type Guard = Point & {
  k: number;
  angle: number;
  hp: number;
  fighting: boolean;
};

// A side view preserves left-to-right entrance order and spaces adjacent nests apart.
export function entrances(nests: number[], n: number) {
  const sorted = [...nests].sort((a, b) => (a % n) - (b % n) || a - b);
  return nests.map((p) => sorted.indexOf(p) * 39);
}
export function passage(
  layout: Burrow,
  index: number,
  offset: number,
): Point[] {
  const { parent, x, z, bend } = layout.rooms[index];
  const from = layout.rooms[parent] ?? { x: 0, z: -13 };
  const dx = x - from.x,
    dz = z - from.z,
    len = Math.hypot(dx, dz);
  const steps = Math.ceil(len / 0.16);
  return Array.from({ length: steps + 1 }, (_, j) => {
    const f = j / steps,
      curve = Math.sin(f * Math.PI * 2) * bend * Math.min(1, len / 12) * 0.73;
    return {
      x: offset + from.x + dx * f - (dz / len) * curve,
      z: from.z + dz * f + (dx / len) * curve,
    };
  });
}

export type QueenPosition = Point & {
  alert: string;
  room: number;
  target: number;
  angle: number;
};
function canSettle(index: number, end: number, time: number, current: number) {
  return (index === 1 || index >= 4) && index !== current && time >= end + 3.5;
}
export class Underground {
  readonly queens: QueenPosition[] = [];
  private journeys: { path: Point[]; at: number }[] = [];
  readonly layouts: Burrow[];
  readonly junctions: Junction[] = [];
  private rng: () => number;
  private grid = new Map<string, Sample[]>();
  private paths: Point[][][] = [];
  private cursors: number[][] = [];
  private pending: number[][] = [];
  private patrols = new Map<number, Patrol>();
  private contacts = new Map<number, Sample>();
  constructor(
    private settings: Settings,
    readonly offsets: number[],
  ) {
    this.rng = random(settings.seed + "::patrols");
    this.layouts = offsets.map((_, i) => new Burrow(settings.seed, i));
    offsets.forEach((offset, k) => {
      const start = this.layouts[k].rooms[1];
      this.queens.push({
        x: offset + start.x,
        z: start.z,
        alert: "",
        room: 1,
        target: 1,
        angle: 0,
      });
      this.journeys.push({ path: [], at: 0 });
    });
    for (const _ of offsets) {
      this.paths.push([]);
      this.cursors.push([]);
      this.pending.push([]);
    }
  }
  private insert(p: Sample) {
    const x = Math.floor(p.x / 9),
      z = Math.floor(p.z / 9);
    for (let a = x - 1; a <= x + 1; a++)
      for (let b = z - 1; b <= z + 1; b++) {
        for (const q of this.grid.get(a + "," + b) ?? []) {
          if (q.k === p.k || this.contacts.has(p.k * 4 + q.k)) continue;
          if (
            Math.hypot(p.x - q.x, (p.z - q.z) * 1.13) >
            p.radius + q.radius - 0.45
          )
            continue;
          this.contacts.set(p.k * 4 + q.k, p);
          this.contacts.set(q.k * 4 + p.k, q);
          const f = p.radius / (p.radius + q.radius);
          this.junctions.push({
            a: p.k,
            b: q.k,
            x: p.x + (q.x - p.x) * f,
            z: p.z + (q.z - p.z) * f,
            fighting: false,
            hits: 0,
            losses: 0,
          });
        }
      }
    const key = x + "," + z;
    if (!this.grid.has(key)) this.grid.set(key, []);
    this.grid.get(key)!.push(p);
  }
  private grow(k: number, t: number) {
    const layout = this.layouts[k],
      paths = this.paths[k];
    layout.advance(t);
    while (paths.length < layout.rooms.length) {
      this.pending[k].push(paths.length);
      this.cursors[k].push(0);
      paths.push(passage(layout, paths.length, this.offsets[k]));
    }
    this.pending[k] = this.pending[k].filter((index) => {
      const room = layout.rooms[index],
        path = paths[index];
      let j = this.cursors[k][index];
      while (
        j < path.length &&
        room.start + ((room.end - room.start) * j) / (path.length - 1) <= t
      ) {
        this.insert({ ...path[j], k, index, step: j, radius: 1.33 });
        j += 3;
      }
      this.cursors[k][index] = j;
      if (t < room.end + 3.5) return true;
      this.insert({
        ...path.at(-1)!,
        k,
        index,
        step: path.length - 1,
        radius: room.radius,
      });
      return false;
    });
  }
  // Reserve at most one soldier per rival, only when physically at home.
  enlist(ant: Ant) {
    if (ant.role !== 1 || ant.carrying) return;
    for (let other = 0; other < this.offsets.length; other++) {
      const key = ant.colony * 4 + other;
      if (other === ant.colony || this.patrols.has(key)) continue;
      ant.below = true;
      this.patrols.set(key, { ant, at: 0, path: [] });
      return;
    }
  }
  private deploy(k: number, other: number, link: Junction) {
    const key = k * 4 + other,
      p = this.patrols.get(key);
    if (!p) return;
    if (!p.path.length) {
      const contact = this.contacts.get(key)!;
      const ids: number[] = [];
      for (let j = contact.index; j >= 0; j = this.layouts[k].rooms[j].parent)
        ids.unshift(j);
      for (const id of ids) {
        const path = this.paths[k][id];
        p.path.push(
          ...(id === contact.index ? path.slice(0, contact.step + 1) : path),
        );
      }
      const last = p.path.at(-1)!;
      const distance = Math.hypot(link.x - last.x, link.z - last.z);
      const steps = Math.ceil(distance / 0.16);
      for (let j = 1; j <= steps; j++)
        p.path.push({
          x: last.x + ((link.x - last.x) * j) / steps,
          z: last.z + ((link.z - last.z) * j) / steps,
        });
    }
    p.at = Math.min(p.path.length - 1, p.at + 2);
    return p.at === p.path.length - 1 ? p.ant : undefined;
  }
  private escape(k: number, c: Colony, tick: number) {
    const queen = this.queens[k];
    queen.alert = "";
    if (!c.alive || c.excavation < 16.5) return;
    const gate = { x: this.offsets[k], z: -13 };
    const threats: Point[] = this.junctions.filter(
      (link) => link.fighting && (link.a === k || link.b === k),
    );
    const raid = c.raidUntil >= tick;
    if (raid) threats.push(gate);
    if (!threats.length) return;
    const distance = (p: Point) =>
      Math.min(...threats.map((d) => Math.hypot(p.x - d.x, p.z - d.z)));
    const current = distance(queen);
    if (current > 24) return;
    queen.alert = raid ? "Entrance raid" : "Tunnel fight";
    const layout = this.layouts[k];
    layout.advance(c.excavation);
    // Favor short escapes with a significant increase in separation. Do not
    // lead the queen through a contested junction to reach a distant room.
    const options = layout.rooms
      .flatMap((r, id) => {
        if (!canSettle(id, r.end, c.excavation, queen.room)) return [];
        const p = { x: this.offsets[k] + r.x, z: r.z };
        const safety = distance(p);
        if (safety < current + 4) return [];
        return [
          {
            id,
            score:
              Math.min(32, safety) -
              0.2 * Math.hypot(p.x - queen.x, p.z - queen.z),
          },
        ];
      })
      .sort((a, b) => b.score - a.score);
    for (const { id } of options) {
      const path = this.route(k, id);
      if (path.some((p) => distance(p) < Math.min(4, current))) continue;
      this.journeys[k] = { path, at: 0 };
      queen.target = id;
      return;
    }
  }
  private route(k: number, target: number) {
    const queen = this.queens[k],
      layout = this.layouts[k];

    // Walk up to the common branch and down the destination's own tunnels.
    const ancestors = (id: number) => {
      const chain: number[] = [];
      for (; id >= 0; id = layout.rooms[id].parent) chain.push(id);
      return chain;
    };
    const up = ancestors(queen.room),
      down = ancestors(target);
    while (up.length && down.length && up.at(-1) === down.at(-1)) {
      up.pop();
      down.pop();
    }
    const path: Point[] = [];
    for (const id of up)
      path.push(...passage(layout, id, this.offsets[k]).reverse().slice(1));
    for (const id of down.reverse())
      path.push(...passage(layout, id, this.offsets[k]).slice(1));
    return path;
  }
  step(colonies: Colony[], tick: number, hz: number) {
    this.queens.forEach((q, k) => {
      if (!colonies[k].alive) return;
      if (q.room === q.target && tick % hz === 0)
        this.escape(k, colonies[k], tick);
      if (q.room === q.target) return;
      const route = this.journeys[k];
      const next = route.path[route.at++];
      q.angle = Math.atan2(next.z - q.z, next.x - q.x);
      q.x = next.x;
      q.z = next.z;
      if (route.at === route.path.length) {
        q.room = q.target;
        q.alert = "";
        route.path = [];
      }
    });
    const n = colonies.length;
    if (n === 1) return;
    if (this.junctions.length < (n * (n - 1)) / 2) {
      for (let k = 0; k < n; k++) this.grow(k, colonies[k].excavation);
    } else this.grid.clear();
    for (const p of this.patrols.values()) {
      const c = colonies[p.ant.colony];

      if (p.ant.energy < 950 && c.store >= 0.2) {
        p.ant.energy = 1200;
        c.store -= 0.2;
      }
    }
    for (const link of this.junctions) {
      const { a, b } = link;
      link.fighting = false;
      if (!colonies[a].alive || !colonies[b].alive) continue;
      const left = this.deploy(a, b, link),
        right = this.deploy(b, a, link);
      if (!left || !right) continue;
      const u = this.settings.policies[a].aggression,
        v = this.settings.policies[b].aggression;
      link.fighting = u + v > 0;
      if (tick % hz !== 0 || this.rng() * 100 >= Math.max(u, v)) continue;
      const target = this.rng() * (u + v) < u ? right : left;
      target.hp -= 2;
      link.hits++;
      if (target.hp <= 0) {
        link.losses++;
        link.fighting = false;
      }
    }
  }
  cleanup(colonies: Colony[]) {
    for (const [key, p] of this.patrols) {
      if (!colonies[p.ant.colony].alive || p.ant.hp <= 0 || p.ant.energy <= 0)
        this.patrols.delete(key);
    }
    for (const link of this.junctions) {
      if (
        !this.patrols.has(link.a * 4 + link.b) ||
        !this.patrols.has(link.b * 4 + link.a)
      )
        link.fighting = false;
    }
  }
  guards(): Guard[] {
    const list: Guard[] = [];
    for (const [key, p] of this.patrols) {
      const k = p.ant.colony;
      if (p.ant.hp <= 0 || !p.path.length) continue;
      const here = p.path[p.at],
        prev = p.path[Math.max(0, p.at - 2)];
      const link = this.junctions.find(
        (l) => (l.a === k && l.b === key % 4) || (l.b === k && l.a === key % 4),
      );
      const arrived = p.at === p.path.length - 1;
      list.push({
        x: here.x + (arrived ? (k < key % 4 ? -0.8 : 0.8) : 0),
        z: here.z,
        k,
        hp: p.ant.hp,
        angle: arrived
          ? k < key % 4
            ? 0
            : Math.PI
          : Math.atan2(here.z - prev.z, here.x - prev.x),
        fighting: arrived && !!link?.fighting,
      });
    }
    return list;
  }
}
