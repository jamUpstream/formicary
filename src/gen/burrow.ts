import { random } from "./world";
// Entrance is at z = -13. Allow the largest branch chamber to fit above rock.
export const BEDROCK = 27;
const maxCenter = BEDROCK - 4.3;
export type Chamber = {
  x: number;
  z: number;
  start: number;
  end: number;
  radius: number;
  parent: number;
  bend: number;
};

// Keep the layout independent of frame frequency, camera motion and surface RNG.
export class Burrow {
  readonly rooms: Chamber[] = [];
  private readonly rng: () => number;
  private buckets = new Map<string, number[]>();
  private left = 0;
  private right = 0;
  private next = 0;
  constructor(seed: string, colony: number) {
    this.rng = random(seed + "::nest::" + colony);
    const r = this.rng,
      side = r() < 0.5 ? -1 : 1;
    this.add(-1, r() * 5 - 2.5, -8 + r() * 2, 0, 5, 2.4);
    this.add(0, r() * 10 - 5, 2 + r() * 4, 5, 8, 4.6);
    for (const sign of [side, -side]) {
      const parent = r() < 0.5 ? 0 : 1;
      const x = sign * (12 + r() * 4),
        z = -7 + r() * 6;
      const start = Math.max(this.rooms[parent].end, sign === side ? 7 : 10);
      this.add(parent, x, z, start, 10 + r() * 4, 3.8 + r() * 0.6);
    }
    this.next = 15;
  }
  private add(
    parent: number,
    x: number,
    z: number,
    start: number,
    duration: number,
    radius: number,
  ) {
    const id = this.rooms.length;
    this.rooms.push({
      parent,
      x,
      z,
      start,
      end: start + duration,
      radius,
      bend: (this.rng() - 0.5) * 5,
    });
    if (x < this.rooms[this.left].x) this.left = id;
    if (x > this.rooms[this.right].x) this.right = id;
    const key = Math.floor(x / 12) + "," + Math.floor(z / 12);
    if (!this.buckets.has(key)) this.buckets.set(key, []);
    this.buckets.get(key)!.push(id);
  }
  private clear(x: number, z: number) {
    for (let a = -1; a <= 1; a++)
      for (let b = -1; b <= 1; b++) {
        const key = Math.floor(x / 12) + a + "," + (Math.floor(z / 12) + b);
        for (const id of this.buckets.get(key) ?? []) {
          const p = this.rooms[id];
          if (Math.hypot(p.x - x, p.z - z) < 9.6) return false;
        }
      }
    return true;
  }
  advance(time: number) {
    const r = this.rng,
      rooms = this.rooms;
    while (this.next <= time) {
      let parent = 0,
        x = 0,
        z = 0;
      for (let attempt = 0; ; attempt++) {
        // A lateral extension beyond either extreme always has room.
        if (attempt === 64) {
          const sign = r() < 0.5 ? -1 : 1;
          parent = sign < 0 ? this.left : this.right;
          x = rooms[parent].x + sign * 12;
          z = Math.max(-8, Math.min(maxCenter, rooms[parent].z + r() * 6 - 3));
          break;
        }
        const window = r() < 0.6 ? Math.min(rooms.length, 16) : rooms.length;
        parent = rooms.length - 1 - Math.floor(r() * window);
        const p = rooms[parent];
        if (p.end > this.next) continue;
        const a = r() * Math.PI * 2,
          d = 10 + r() * 5;
        x = p.x + d * Math.cos(a);
        z = p.z + d * Math.sin(a);
        if (z >= -8 && z <= maxCenter && this.clear(x, z)) break;
      }
      const start = Math.max(this.next, rooms[parent].end);
      this.add(parent, x, z, start, 9 + r() * 5, 2.4 + r() * 1.9);
      this.next = start + 4 + r() * 3;
    }
  }
}
