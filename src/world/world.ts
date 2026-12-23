import * as THREE from 'three';
import { Builder } from '../gfx/builder';
import { Flames, Rings } from '../gfx/fx';
import { damp, TAU } from '../core/util';
import type { Mats } from '../gfx/materials';
import type { Folk } from '../actors/folk';
import type { Chest, Token } from './finds';

export interface Lamp {
  p: THREE.Vector3;
  c: THREE.Color;
  i: number;
  r: number;
  flick?: number;
}
export type Collider =
  | { kind: 'c'; x: number; z: number; r: number; on?: boolean }
  | { kind: 'b'; x: number; z: number; hx: number; hz: number; c: number; s: number; on?: boolean };
export type EnemyKind = 'knight' | 'guard' | 'chorister' | 'hound';
export interface Spawn {
  kind: EnemyKind;
  x: number;
  z: number;
  yaw?: number;
  group?: string;
  hold?: boolean;
  /** The marked foe of a side quest. */
  elite?: boolean;
  /** Stands here only from this round of the journey on. */
  plus?: number;
}

export abstract class World {
  scene = new THREE.Scene();
  lamps: Lamp[] = [];
  colliders: Collider[] = [];
  flames: { p: THREE.Vector3; s: number; blue?: boolean }[] = [];
  spawns: Spawn[] = [];
  hearts: GlassHeart[] = [];
  bells: Bell[] = [];
  chests: Chest[] = [];
  tokens: Token[] = [];
  folk: Folk[] = [];
  updaters: ((dt: number, t: number, cam: THREE.Camera) => void)[] = [];
  sun = new THREE.DirectionalLight(0xffffff, 1);
  start = { x: 0, z: 0, yaw: 0 };
  abstract ground(x: number, z: number): number;
  abstract confine(p: THREE.Vector3): void;

  circle(x: number, z: number, r: number) {
    const c: Collider = { kind: 'c', x, z, r };
    this.colliders.push(c);
    return c;
  }
  obb(x: number, z: number, hx: number, hz: number, ry = 0) {
    const c: Collider = { kind: 'b', x, z, hx, hz, c: Math.cos(ry), s: Math.sin(ry) };
    this.colliders.push(c);
    return c;
  }

  /** Pushes a circle out of every collider. Returns true when something was touched. */
  collide(p: THREE.Vector3, r: number) {
    let hit = false;
    for (let pass = 0; pass < 2; pass++)
      for (const o of this.colliders) {
        if (o.on === false) continue;
        const dx = p.x - o.x,
          dz = p.z - o.z;
        if (o.kind === 'c') {
          const R = o.r + r,
            d2 = dx * dx + dz * dz;
          if (d2 < R * R) {
            const d = Math.sqrt(d2) || 0.001;
            p.x = o.x + (dx / d) * R;
            p.z = o.z + (dz / d) * R;
            hit = true;
          }
        } else {
          const lx = dx * o.c - dz * o.s,
            lz = dx * o.s + dz * o.c;
          if (Math.abs(lx) > o.hx + r || Math.abs(lz) > o.hz + r) continue;
          const cx = Math.max(-o.hx, Math.min(o.hx, lx)),
            cz = Math.max(-o.hz, Math.min(o.hz, lz));
          let nx = lx - cx,
            nz = lz - cz;
          const d = Math.hypot(nx, nz);
          let ox = lx,
            oz = lz;
          if (d > 0.0001) {
            if (d >= r) continue;
            ox = cx + (nx / d) * r;
            oz = cz + (nz / d) * r;
          } else if (o.hx - Math.abs(lx) < o.hz - Math.abs(lz)) ox = Math.sign(lx || 1) * (o.hx + r);
          else oz = Math.sign(lz || 1) * (o.hz + r);
          p.x = o.x + ox * o.c + oz * o.s;
          p.z = o.z - ox * o.s + oz * o.c;
          hit = true;
        }
      }
    this.confine(p);
    return hit;
  }
  /** Does anything solid stand between two points? Used by projectiles and enemy sight. */
  blocked(ax: number, az: number, bx: number, bz: number) {
    const n = Math.ceil(Math.hypot(bx - ax, bz - az) / 0.7);
    for (let i = 1; i < n; i++) {
      const x = ax + ((bx - ax) * i) / n,
        z = az + ((bz - az) * i) / n;
      if (this.solid(x, z)) return true;
    }
    return false;
  }
  solid(x: number, z: number) {
    for (const o of this.colliders) {
      if (o.on === false) continue;
      const dx = x - o.x,
        dz = z - o.z;
      if (o.kind === 'c') {
        if (o.r > 0.7 && dx * dx + dz * dz < o.r * o.r) return true;
      } else if (Math.min(o.hx, o.hz) > 0.25 && Math.abs(dx * o.c - dz * o.s) < o.hx && Math.abs(dx * o.s + dz * o.c) < o.hz)
        return true;
    }
    return false;
  }
  lamp(p: THREE.Vector3, color: number, i: number, r: number, flick = 0) {
    this.lamps.push({ p, c: new THREE.Color(color), i, r, flick });
  }
  finishFlames() {
    this.scene.add(new Flames(this.flames).mesh);
  }
  update(dt: number, t: number, cam: THREE.Camera) {
    for (const u of this.updaters) u(dt, t, cam);
    for (const b of this.bells) b.update(dt, t);
    for (const h of this.hearts) h.update(dt, t);
    for (const c of this.chests) c.update(dt, t);
    for (const k of this.tokens) k.update(dt, t);
    for (const f of this.folk) f.update(dt, t, cam.position);
  }
}

/** Bell on a pivot, with the sun-gear halo behind it. */
export class Bell {
  group = new THREE.Group();
  private swing = new THREE.Group();
  private halo = new THREE.Group();
  private haloMat = new THREE.MeshBasicMaterial({ color: 0xffa030 });
  private a = 0;
  private v = 0;
  private glow = 0;
  private mat: THREE.MeshStandardMaterial;
  rung = false;
  lit = 0.35;
  flash = 0;
  center = new THREE.Vector3();
  constructor(
    mats: Mats,
    public scale: number,
    public pitch: number,
    public name = '',
  ) {
    const b = new Builder();
    const profile = [
      [0, 1.32],
      [0.2, 1.3],
      [0.36, 1.18],
      [0.44, 0.98],
      [0.5, 0.6],
      [0.62, 0.3],
      [0.84, 0.1],
      [0.92, 0.0],
      [0.92, -0.1],
      [0.8, -0.1],
      [0.55, 0.25],
      [0.4, 0.7],
    ].map((p) => new THREE.Vector2(p[0], p[1]));
    const gold = new THREE.Color(0xe8a63c),
      navy = new THREE.Color(0x272a52),
      dark = new THREE.Color(0x2a1c30);
    b.add('gold', new THREE.LatheGeometry(profile, 20), 0, -1.35, 0, {
      smooth: true,
      color: (x, y, z) => (Math.hypot(x, z) < 0.79 && y < 0.24 && y > -0.12 ? dark : gold),
    });
    for (const [r, y] of [
      [0.63, 0.32],
      [0.5, 0.66],
      [0.43, 1.02],
      [0.9, 0.0],
    ] as const)
      b.torus('metal', r, 0.035, 0, y - 1.35, 0, { rx: Math.PI / 2, color: navy, smooth: true });
    for (let i = 0; i < 8; i++) {
      const an = (i / 8) * TAU;
      b.gem('gold', 0.12, Math.cos(an) * 0.5, -0.52, Math.sin(an) * 0.5, { color: 0xffdf9a, sx: 0.8 });
    }
    b.torus('gold', 0.13, 0.045, 0, 0.08, 0, { color: 0xd08a3c, smooth: true });
    b.ball('gold', 0.17, 0, -1.52, 0, { color: 0xd8c6a0, smooth: true });
    b.cyl('gold', 0.05, 0.05, 0.7, 6, 0, -1.2, 0, { color: 0x8a6a4a });
    const m = { ...mats, gold: (this.mat = (mats.gold as THREE.MeshStandardMaterial).clone()) };
    this.mat.emissive = new THREE.Color(0xff9a20);
    this.mat.emissiveIntensity = 0;
    const g = b.build(m);
    this.swing.add(g);
    const h = new Builder();
    h.torus('x', 1.25, 0.035, 0, 0, 0, { ts: 40 });
    for (let i = 0; i < 16; i++) {
      const an = (i / 16) * TAU;
      h.cone('x', 0.06, i & 1 ? 0.2 : 0.34, 4, Math.cos(an) * 1.38, Math.sin(an) * 1.38, 0, { rz: an - Math.PI / 2 });
    }
    this.halo.add(h.build({ x: this.haloMat }, false));
    this.halo.position.y = -0.7;
    this.halo.position.z = -0.12;
    this.group.add(this.swing, this.halo);
    this.group.scale.setScalar(scale);
  }
  place(scene: THREE.Object3D, x: number, y: number, z: number, ry = 0) {
    this.group.position.set(x, y, z);
    this.group.rotation.y = ry;
    scene.add(this.group);
    this.center.set(x, y - 0.75 * this.scale, z);
    return this;
  }
  hit(dir: number) {
    this.v += dir * 3.4;
    this.flash = 1;
  }
  update(dt: number, t: number) {
    this.v += (-this.a * 9 - this.v * 0.55) * dt;
    this.a += this.v * dt;
    this.swing.rotation.x = this.a;
    this.flash = damp(this.flash, 0, 1.6, dt);
    this.glow = damp(this.glow, (this.rung ? 1 : this.lit) + this.flash * 2.2, 8, dt);
    this.mat.emissiveIntensity = this.glow * 0.42;
    this.haloMat.color.setRGB(1.1, 0.6, 0.16).multiplyScalar(0.35 + this.glow * 1.7);
    this.halo.rotation.z = t * (this.rung ? 0.5 : 0.08);
    this.halo.scale.setScalar(1 + this.flash * 0.25);
  }
}

/** Hidden pickup that raises maximum health. */
export class GlassHeart {
  group = new THREE.Group();
  taken = false;
  private core: THREE.Mesh;
  constructor(
    mats: Mats,
    public p: THREE.Vector3,
  ) {
    const b = new Builder();
    b.cyl('brick', 0.3, 0.42, 0.5, 8, 0, 0.25, 0, { color: 0x8a86b0 });
    b.cyl('gold', 0.36, 0.3, 0.1, 8, 0, 0.55, 0, { color: 0xd0a050 });
    this.group.add(b.build(mats));
    this.core = new THREE.Mesh(new THREE.OctahedronGeometry(0.2), mats.teal);
    this.core.scale.y = 1.5;
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.02, 5, 28), mats.teal);
    this.core.add(ring);
    ring.scale.y = 0.7;
    this.group.add(this.core);
    this.group.position.copy(p);
  }
  update(_: number, t: number) {
    this.core.visible = !this.taken;
    this.core.position.y = 1.12 + Math.sin(t * 2) * 0.07;
    this.core.rotation.y = t * 1.2;
  }
}

export { Rings };
