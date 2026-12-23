import * as THREE from 'three';
import { Builder } from '../gfx/builder';
import { ActorUniforms, actorMaterial, Mats } from '../gfx/materials';
import { angleDelta, clamp, damp, easeInOut, lerp, smoothstep, TAU } from '../core/util';
import { Blow, Ctx, Enemy } from './enemies';

const EMBER = new THREE.Color(2.4, 0.8, 0.16),
  ASH = new THREE.Color(0.35, 0.22, 0.24),
  RED = new THREE.Color(2.2, 0.3, 0.12);

const actorMats = (mats: Mats, rim: [number, number, number]) => {
  const u: ActorUniforms = {
    uFlash: { value: new THREE.Color(0, 0, 0) },
    uRim: { value: new THREE.Color(...rim) },
    uFade: { value: 0 },
  };
  const glow = new THREE.MeshBasicMaterial({ color: 0xff5a18 });
  const m: Mats = { metal: actorMaterial(mats.metal, u), gold: actorMaterial(mats.gold, u), glow };
  return { u, m, glow };
};

/** Four-legged pack hunter: circles, crouches, leaps. */
export class AshHound extends Enemy {
  obj = new THREE.Group();
  private body = new THREE.Group();
  private head = new THREE.Group();
  private jaw = new THREE.Group();
  private tail: THREE.Group[] = [];
  private legs: { up: THREE.Group; low: THREE.Group; ph: number; back: boolean }[] = [];
  private glow: THREE.MeshBasicMaterial;
  private state: 'rest' | 'circle' | 'crouch' | 'leap' | 'skid' | 'snap' = 'rest';
  private st = 0;
  private cool = 0.8 + Math.random();
  private side = Math.random() < 0.5 ? -1 : 1;
  private dir = new THREE.Vector3();
  private bit = false;
  private hop = 0;
  private gait = Math.random() * 6;
  private speed = 0;
  private low = 0;
  private open = 0;
  private heat = 1;
  constructor(mats: Mats) {
    super();
    const { u, m, glow } = actorMats(mats, [0.5, 0.17, 0.1]);
    this.uniforms = u;
    this.glow = glow;
    this.hp = this.max = 5;
    this.light = 1;
    this.r = 0.55;
    this.height = 1.3;
    const D = 0x171220,
      E = 0x251d30,
      L = 0x3a2d40;
    let b = new Builder();
    b.ball('metal', 0.36, 0, 0, 0.32, { sy: 1.12, sz: 1.25, color: E, ws: 8, hs: 6 });
    b.ball('glow', 0.3, 0, -0.01, 0, { sz: 1.9, ws: 8, hs: 6 });
    b.ball('metal', 0.3, 0, 0.02, -0.46, { sy: 1.05, sz: 1.15, color: D, ws: 8, hs: 6 });
    // overlapping plates over the burning ribs
    for (let i = 0; i < 4; i++)
      for (const s of [-1, 1])
        b.box('metal', 0.07, 0.42, 0.15, s * 0.27, 0.03, 0.12 - i * 0.18, { rz: s * 0.35, rx: 0.25, color: i % 2 ? E : L });
    for (let i = 0; i < 8; i++)
      b.cone('metal', 0.075, 0.42 - Math.abs(i - 2) * 0.035, 4, 0, 0.42 - Math.max(0, i - 3) * 0.03, 0.5 - i * 0.16, {
        rx: -0.75,
        color: L,
      });
    b.cyl('metal', 0.17, 0.27, 0.46, 7, 0, 0.18, 0.66, { rx: 0.95, color: E });
    this.body.add(b.build(m));
    b = new Builder();
    b.cyl('metal', 0.1, 0.21, 0.36, 6, 0, 0.02, 0.05, { rx: Math.PI / 2, color: E });
    b.cyl('metal', 0.065, 0.12, 0.34, 6, 0, -0.01, 0.36, { rx: Math.PI / 2, color: D });
    for (const s of [-1, 1]) {
      b.cone('metal', 0.075, 0.38, 4, s * 0.14, 0.2, -0.12, { rx: -0.8, rz: -s * 0.3, color: L });
      b.box('glow', 0.03, 0.04, 0.1, s * 0.125, 0.07, 0.17, { rz: s * 0.4 });
      b.box('metal', 0.04, 0.06, 0.2, s * 0.115, 0.125, 0.16, { rz: s * 0.5, color: L });
      for (let i = 0; i < 3; i++)
        b.cone('gold', 0.018, 0.09, 4, s * 0.06, -0.1, 0.5 - i * 0.09, { rx: Math.PI, color: 0xf0dcc0 });
    }
    this.head.add(b.build(m));
    b = new Builder();
    b.box('metal', 0.13, 0.05, 0.4, 0, -0.03, 0.2, { color: D });
    b.box('glow', 0.09, 0.02, 0.32, 0, 0.005, 0.2);
    for (const s of [-1, 1])
      for (let i = 0; i < 3; i++) b.cone('gold', 0.016, 0.08, 4, s * 0.05, 0.03, 0.37 - i * 0.09, { color: 0xf0dcc0 });
    this.jaw.add(b.build(m));
    this.jaw.position.set(0, -0.09, 0.08);
    this.head.add(this.jaw);
    this.head.position.set(0, 0.36, 0.88);
    this.body.add(this.head);
    let at: THREE.Object3D = this.body;
    for (let i = 0; i < 4; i++) {
      const t = new THREE.Group();
      b = new Builder();
      b.cone(i === 3 ? 'glow' : 'metal', 0.085 - i * 0.015, 0.36, 5, 0, 0, -0.16, { rx: -Math.PI / 2, color: i % 2 ? D : E });
      t.add(b.build(m));
      t.position.set(0, i ? 0 : 0.14, i ? -0.28 : -0.72);
      at.add(t);
      at = t;
      this.tail.push(t);
    }
    for (const [x, z, ph] of [
      [-0.24, 0.42, 0],
      [0.24, 0.42, 0.5],
      [-0.22, -0.5, 0.55],
      [0.22, -0.5, 0.05],
    ]) {
      const up = new THREE.Group(),
        low = new THREE.Group(),
        back = z < 0;
      b = new Builder();
      b.cyl('metal', 0.115, 0.07, 0.42, 6, 0, -0.17, 0, { color: E });
      b.cone('metal', 0.05, 0.2, 4, 0, -0.32, back ? -0.08 : 0.06, { rx: back ? -1.2 : 1.2, color: L });
      up.add(b.build(m));
      b = new Builder();
      b.cyl('metal', 0.06, 0.045, 0.4, 6, 0, -0.18, 0, { color: D });
      b.torus('glow', 0.055, 0.012, 0, -0.1, 0, { rx: Math.PI / 2, ts: 8 });
      b.box('metal', 0.12, 0.07, 0.19, 0, -0.385, 0.05, { color: E });
      for (const s of [-1, 0, 1]) b.cone('gold', 0.018, 0.09, 4, s * 0.04, -0.39, 0.17, { rx: 1.7, color: 0xd8c0a0 });
      low.add(b.build(m));
      low.position.y = -0.36;
      up.position.set(x, -0.02, z);
      up.add(low);
      this.body.add(up);
      this.legs.push({ up, low, ph, back });
    }
    this.obj.add(this.body);
    this.obj.traverse((o) => ((o as THREE.Mesh).frustumCulled = false));
  }
  override reset() {
    super.reset();
    this.go('rest');
    this.cool = 1;
    this.hop = 0;
  }
  private go(s: AshHound['state']) {
    this.state = s;
    this.st = 0;
    this.attacking = s === 'crouch' || s === 'leap' || s === 'snap';
  }
  hurt(dmg: number, from: THREE.Vector3, _k: Blow, c: Ctx) {
    if (!this.alive) return 'dead';
    this.wake(c);
    const rip = this.staggered > 0;
    if (this.damage(rip ? dmg * 2 : dmg, c, from)) return 'dead';
    if (this.state !== 'leap') {
      this.go('skid');
      this.cool = Math.max(this.cool, 0.5);
    }
    return rip ? 'riposte' : 'hit';
  }
  protected override onDeath(c: Ctx) {
    c.audio.howl(true);
    c.parts.burst(this.mid(), 30, EMBER, 5, 0.13, 0.9, -2);
  }
  private bite(c: Ctx, reach: number) {
    if (this.bit) return;
    const r = c.strike(this, 1, reach, 1.0);
    if (r === 'miss') return;
    this.bit = true;
    if (r === 'counter') {
      this.staggered = 2.2;
      this.go('skid');
      this.hop = 0;
      this.knock.copy(this.dir).multiplyScalar(-6);
      c.parts.burst(this.mid(), 24, EMBER, 6, 0.1, 0.5, -6);
    }
  }
  think(dt: number, c: Ctx) {
    const pl = c.player.pos,
      d = this.dist(pl);
    this.st += dt;
    this.cool -= dt;
    let vx = 0,
      vz = 0,
      low = 0,
      open = 0.1,
      heat = 1,
      look = this.yawTo(pl);
    const turn = (to: number, k: number) => (this.yaw += clamp(angleDelta(this.yaw, to), -k * dt, k * dt));
    if (!this.alive) {
      low = 0.55;
      heat = 0;
      look = this.yaw;
    } else if (this.staggered > 0) {
      this.staggered -= dt;
      low = 0.42;
      heat = 0.25;
      open = 0.5;
      look = this.yaw + Math.sin(c.t * 9) * 0.4;
      this.cool = Math.max(this.cool, 0.5);
    } else if (!this.aggro || !c.player.alive) {
      low = 0.4;
      heat = 0.5;
      if (this.aggro) turn(look, 2);
      else {
        look = this.yaw + Math.sin(c.t * 0.5 + this.home.x) * 0.4;
        if (this.dist(this.home) > 1) {
          turn(this.yawTo(this.home), 4);
          vx = Math.sin(this.yaw) * 2.4;
          vz = Math.cos(this.yaw) * 2.4;
          low = 0;
        }
        if (c.player.alive && d < 17 && !c.world.blocked(this.pos.x, this.pos.z, pl.x, pl.z)) {
          this.wake(c);
          c.audio.howl();
        }
      }
      if (this.state !== 'rest') this.go('rest');
    } else if (this.state === 'crouch') {
      low = 0.3;
      open = 0.7;
      heat = 2.4;
      turn(look, 8);
      if (this.st > 0.55) {
        // aims a little ahead of a running target, so sidestepping late works best
        const t = pl.clone().addScaledVector(c.player.vel, 0.16).sub(this.pos).setY(0);
        this.dir.copy(t).normalize();
        this.yaw = Math.atan2(this.dir.x, this.dir.z);
        this.bit = false;
        this.go('leap');
        c.audio.dash();
      }
    } else if (this.state === 'leap') {
      const T = 0.5;
      open = 1;
      heat = 2.4;
      this.hop = Math.sin(clamp(this.st / T) * Math.PI) * 1.15;
      vx = this.dir.x * 14.5;
      vz = this.dir.z * 14.5;
      if (d < 0.9) vx = vz = 0;
      this.bite(c, 1.25);
      if (this.staggered <= 0 && this.st > T) {
        this.hop = 0;
        this.go('skid');
        this.cool = (1.1 + Math.random() * 1.1) * this.rest;
      }
    } else if (this.state === 'snap') {
      open = this.st < 0.34 ? 0.9 : 0.05;
      heat = 2;
      if (this.st < 0.34) turn(look, 7);
      else if (this.st < 0.46) {
        vx = Math.sin(this.yaw) * 7;
        vz = Math.cos(this.yaw) * 7;
        this.dir.set(Math.sin(this.yaw), 0, Math.cos(this.yaw));
        this.bite(c, 1.5);
      } else if (this.staggered <= 0) {
        this.go('circle');
        this.cool = (0.9 + Math.random() * 0.8) * this.rest;
      }
    } else if (this.state === 'skid') {
      low = 0.2;
      vx = this.dir.x * 4 * Math.max(0, 1 - this.st * 3);
      vz = this.dir.z * 4 * Math.max(0, 1 - this.st * 3);
      if (this.st > 0.4) this.go('circle');
    } else {
      this.state = 'circle';
      const want = this.cool > 0 ? 6.2 : 5,
        a = Math.atan2(this.pos.x - pl.x, this.pos.z - pl.z) + this.side * 0.6,
        tx = pl.x + Math.sin(a) * want - this.pos.x,
        tz = pl.z + Math.cos(a) * want - this.pos.z,
        l = Math.hypot(tx, tz) || 1,
        sp = d > 12 ? 7.6 : 4.8;
      if (Math.random() < dt * 0.35) this.side *= -1;
      turn(Math.atan2(tx, tz), 7);
      vx = (tx / l) * sp;
      vz = (tz / l) * sp;
      if (this.cool <= 0 && !c.engaged(this) && !c.world.blocked(this.pos.x, this.pos.z, pl.x, pl.z)) {
        if (d < 2.6) {
          this.bit = false;
          this.go('snap');
          c.audio.tell();
        } else if (d < 8.5) {
          this.go('crouch');
          c.audio.tell(true);
          c.audio.growl();
          c.rings.spawn(this.mid(0.9), EMBER, 0.9, 0.35);
        }
      }
    }
    const f = this.staggered > 0 ? 0 : 1;
    this.pos.x += vx * f * dt;
    this.pos.z += vz * f * dt;
    this.sync();
    this.obj.position.y += this.hop;
    // pose
    const sp = Math.hypot(vx, vz) * f,
      u = this.uniforms;
    this.speed = damp(this.speed, sp, 10, dt);
    this.gait += dt * (2 + this.speed * 1.5);
    this.low = damp(this.low, low, 12, dt);
    this.open = damp(this.open, open, 16, dt);
    this.heat = damp(this.heat, heat, 7, dt);
    this.glow.color.setRGB(1.5, 0.42, 0.09).multiplyScalar(this.heat * (0.95 + Math.sin(c.t * 7 + this.home.x) * 0.15) + 0.04);
    u.uFlash.value.multiplyScalar(Math.exp(-dt * 11));
    const run = clamp(this.speed / 6),
      air = this.state === 'leap' ? clamp(this.st / 0.12) : 0;
    this.body.position.y = 0.82 - this.low * 0.95 + Math.abs(Math.sin(this.gait)) * 0.07 * run;
    this.body.rotation.x = damp(this.body.rotation.x, air ? lerp(-0.45, 0.5, clamp(this.st / 0.5)) : this.low * 0.25, 14, dt);
    this.body.rotation.z = damp(this.body.rotation.z, !this.alive ? 1.25 : this.staggered > 0 ? 0.5 : 0, 7, dt);
    this.head.rotation.y = damp(this.head.rotation.y, clamp(angleDelta(this.yaw, look), -1.1, 1.1), 10, dt);
    this.head.rotation.x = 0.12 - this.body.rotation.x * 0.7 + Math.sin(this.gait * 2) * 0.05 * run;
    this.jaw.rotation.x = this.open * 0.75;
    for (const l of this.legs) {
      const w = this.gait + l.ph * TAU,
        fold = this.low * 1.6;
      const sw = Math.sin(w) * 0.75 * run,
        lift = Math.max(0, Math.cos(w)) * 0.9 * run;
      const reach = air * (l.back ? 1.1 : -1.2);
      l.up.rotation.x = (l.back ? 0.45 : -0.2) + sw * (1 - air) + reach - fold * (l.back ? -0.7 : 0.9);
      l.low.rotation.x =
        (l.back ? -0.75 : 0.35) + (l.back ? -lift : lift) * (1 - air) + fold * (l.back ? -1.2 : 1.6) - reach * 0.4;
    }
    this.tail.forEach((t, i) => {
      t.rotation.x = 0.3 - run * 0.2 + Math.sin(c.t * 3 + i) * 0.08;
      t.rotation.y = Math.sin(c.t * 4 - i * 0.8) * 0.22;
    });
    if (this.alive && Math.random() < dt * (3 + this.heat * 5)) {
      const p = this.mid(0.75);
      c.parts.spawn(
        p.x + (Math.random() - 0.5) * 0.5,
        p.y,
        p.z + (Math.random() - 0.5) * 0.9,
        0,
        0.9,
        0,
        EMBER,
        0.07,
        0.9,
        0.5,
        0.6,
      );
    }
  }
}

type Place = { x: number; z: number; r: number; y: number };
type Phase = 'under' | 'warn' | 'rise' | 'rear' | 'bite' | 'spit' | 'slam' | 'sink' | 'leapwarn' | 'leap' | 'fallen';
const N = 24,
  GAP = 0.92;

/** The Sun-Eater: a serpent that swims under the ash. Its body follows a curve, the head decides where it goes. */
export class Wyrm extends Enemy {
  obj = new THREE.Group();
  phase = 1;
  ward = false;
  intro = 0;
  onPhase: (n: number) => void = () => {};
  private jaw = new THREE.Group();
  private glow: THREE.MeshBasicMaterial;
  private seg: THREE.InstancedMesh[] = [];
  private cur = Array.from({ length: N + 1 }, () => new THREE.Vector3(0, -99, 0));
  private want = Array.from({ length: N + 1 }, () => new THREE.Vector3(0, -99, 0));
  private state: Phase = 'under';
  private st = 0;
  private hole = new THREE.Vector3();
  private head = new THREE.Vector3();
  private aim = new THREE.Vector3();
  private from = new THREE.Vector3();
  private path: THREE.Vector3[] = [];
  private run = 0;
  private left = 2;
  private done = 0;
  private last = '';
  private open = 0;
  private heat = 1;
  private rate = 1;
  private pitch = 0;
  constructor(
    mats: Mats,
    private arena: Place,
  ) {
    super();
    const { u, m, glow } = actorMats(mats, [0.62, 0.2, 0.1]);
    this.uniforms = u;
    this.glow = glow;
    this.boss = true;
    this.hp = this.max = 104;
    this.light = 0;
    this.r = 1.15;
    this.height = 1.7;
    this.obj.rotation.order = 'YXZ';
    this.buildHead(m);
    this.buildBody(m);
  }
  private buildHead(m: Mats) {
    const D = 0x15101e,
      E = 0x221a2c,
      L = 0x3b2e44,
      G = 0xc08a40,
      IV = 0xe8d6bc;
    let b = new Builder();
    b.ball('metal', 0.95, 0, 0.75, -0.55, { sy: 0.85, sz: 1.1, color: E, ws: 9, hs: 7 });
    b.cyl('metal', 0.42, 0.92, 1.7, 7, 0, 0.72, 0.75, { rx: Math.PI / 2, sx: 1, color: E });
    b.cyl('metal', 0.3, 0.46, 0.7, 6, 0, 0.66, 1.85, { rx: Math.PI / 2, color: D });
    b.box('glow', 0.8, 0.05, 1.5, 0, 0.42, 1.0);
    for (let i = 0; i < 5; i++)
      b.prism('metal', 0.5 - i * 0.06, 0.5 - i * 0.05, 0.5, 0, 1.3 - i * 0.13, -0.5 + i * 0.52, { color: L });
    for (const s of [-1, 1]) {
      b.box('metal', 0.26, 0.2, 1.0, s * 0.56, 1.12, 0.42, { rz: -s * 0.5, rx: 0.12, color: L });
      b.box('glow', 0.07, 0.15, 0.44, s * 0.68, 0.94, 0.52, { rz: -s * 0.4, ry: s * 0.28 });
      b.box('glow', 0.05, 0.06, 0.14, s * 0.24, 0.86, 2.06, {});
      // great horns sweep back like the rays of a broken crown
      const horn = (y0: number, len: number, w: number, out: number, rise: number) => {
        for (let i = 0; i < 6; i++) {
          const f = (t: number): [number, number, number] => [
            s * (0.55 + out * Math.sin(t * 1.7)),
            y0 + rise * t * t + 0.25 * t,
            -0.7 - len * Math.sin(t * 1.35),
          ];
          b.beam(i > 3 ? 'gold' : 'metal', f(i / 6), f((i + 1.1) / 6), w * (1 - i / 7), w * (1 - i / 7), {
            color: i > 3 ? G : L,
          });
        }
      };
      horn(1.15, 2.3, 0.4, 0.95, 1.5);
      horn(0.75, 1.6, 0.27, 1.15, 0.2);
      horn(0.35, 1.1, 0.2, 0.9, -0.5);
      for (let i = 0; i < 6; i++)
        b.cone('gold', 0.075 - i * 0.004, 0.42 - (i % 2) * 0.14, 5, s * (0.36 + i * 0.075), 0.32, 1.98 - i * 0.29, {
          rx: Math.PI,
          color: IV,
        });
    }
    this.obj.add(b.build(m));
    b = new Builder();
    b.cyl('metal', 0.3, 0.68, 1.95, 6, 0, -0.08, 1.0, { rx: Math.PI / 2, sx: 1, color: D });
    b.box('glow', 0.62, 0.04, 1.5, 0, 0.13, 0.95);
    for (const s of [-1, 1])
      for (let i = 0; i < 5; i++)
        b.cone('gold', 0.065, 0.36 - (i % 2) * 0.1, 5, s * (0.32 + i * 0.075), 0.24, 1.8 - i * 0.31, { color: IV });
    for (let i = 0; i < 4; i++)
      b.cone('metal', 0.1, 0.5, 4, 0, -0.45 - i * 0.02, 1.5 - i * 0.42, { rx: Math.PI + 0.7, color: L });
    this.jaw.add(b.build(m));
    this.jaw.position.set(0, 0.22, 0.05);
    this.obj.add(this.jaw);
  }
  private buildBody(m: Mats) {
    const b = new Builder(),
      E = 0x221a2c,
      L = 0x3b2e44;
    b.cyl('glow', 0.8, 0.8, 1.0, 10, 0, 0, 0, { rx: Math.PI / 2 });
    b.cyl('metal', 0.82, 1.04, 0.74, 10, 0, 0, 0.06, { rx: Math.PI / 2, color: E });
    for (let i = 0; i < 5; i++) {
      const a = -0.9 + i * 0.45;
      b.box('metal', 0.5, 0.16, 0.92, Math.sin(a) * 0.98, Math.cos(a) * 0.98, -0.06, { rz: -a, rx: 0.16, color: i % 2 ? E : L });
    }
    b.cone('metal', 0.2, 1.05, 4, 0, 1.38, -0.2, { rx: -0.6, color: L });
    for (const s of [-1, 1]) b.cone('gold', 0.1, 0.6, 4, s * 1.12, 0.35, -0.15, { rz: -s * 1.2, rx: -0.4, color: 0xa87838 });
    const g = b.merged();
    for (const k in g) {
      const im = new THREE.InstancedMesh(g[k], m[k], N);
      im.frustumCulled = false;
      im.castShadow = k !== 'glow';
      this.seg.push(im);
    }
  }
  override spawn(w: Ctx['world'], x: number, z: number, yaw: number) {
    super.spawn(w, x, z, yaw);
    w.scene.add(...this.seg);
    this.reset();
  }
  override remove() {
    super.remove();
    for (const s of this.seg) s.removeFromParent();
  }
  override reset() {
    super.reset();
    this.phase = 1;
    this.ward = false;
    this.rate = 1;
    this.intro = 0;
    this.left = 2;
    this.path = [];
    this.go('under');
    for (const p of [...this.cur, ...this.want]) p.set(this.arena.x, this.arena.y - 30, this.arena.z);
    this.head.copy(this.cur[0]);
    this.draw(1, 0);
  }
  private go(s: Phase) {
    this.state = s;
    this.st = 0;
    this.done = 0;
    this.attacking = s === 'bite' || s === 'slam' || s === 'leap';
    const up = s === 'rear' || s === 'bite' || s === 'spit' || s === 'slam' || s === 'fallen';
    this.column = up ? { x: this.hole.x, z: this.hole.z, r: 1.0, top: 3 } : null;
  }
  get hidden() {
    return this.state === 'under' || this.state === 'warn' || this.state === 'leapwarn';
  }
  hurt(dmg: number, from: THREE.Vector3, _k: Blow, c: Ctx): 'hit' | 'blocked' | 'riposte' | 'dead' {
    if (!this.alive) return 'dead';
    if (this.hidden || this.intro > 0) return 'blocked';
    if (this.ward) {
      c.audio.clang();
      c.hud.say('hAltars', 2.4, 3);
      c.rings.spawn(this.mid(), RED, 3, 0.4);
      return 'blocked';
    }
    const rip = this.staggered > 0;
    if (rip) {
      dmg *= 2;
      c.hud.say('hRip', 1.6, 4);
    }
    if (this.damage(dmg, c, from)) return 'dead';
    if (this.phase === 1 && this.hp <= this.max * 0.6) {
      this.phase = 2;
      this.ward = true;
      this.staggered = 0;
      this.left = 0;
      this.go('sink');
      c.audio.roar();
      c.shake(0.7);
      this.onPhase(2);
    } else if (this.phase === 2 && this.hp <= this.max * 0.27) {
      this.phase = 3;
      this.rate = 1.22;
      this.staggered = 0;
      this.left = 0;
      this.go('sink');
      c.audio.roar();
      c.shake(0.7);
      this.onPhase(3);
    }
    return rip ? 'riposte' : 'hit';
  }
  /** All altars burn again: the light drags the serpent out of the ash. */
  breakWard(c: Ctx) {
    this.ward = false;
    this.rate = 1.1;
    this.hole.set(this.arena.x, this.arena.y, this.arena.z - 3);
    this.path = [];
    for (const p of this.cur) p.copy(this.hole).setY(this.arena.y - 6);
    this.head.copy(this.hole);
    this.staggered = 5;
    this.left = 2;
    this.go('fallen');
    c.audio.shatter();
    c.audio.roar();
    c.shake(1);
    this.burst(c, this.hole, 70);
  }
  protected override onDeath(c: Ctx) {
    this.column = null;
    c.audio.roar();
    c.parts.burst(this.mid(), 120, EMBER, 10, 0.2, 1.6, -2);
  }
  private burst(c: Ctx, p: THREE.Vector3, n = 46) {
    const q = p.clone().setY(this.arena.y + 0.3);
    c.parts.burst(q, n, EMBER, 8, 0.2, 1.1, -9, new THREE.Vector3(0, 0.8, 0));
    c.parts.burst(q, n / 2, ASH, 6, 0.4, 1.3, -5, new THREE.Vector3(0, 0.6, 0));
    c.rings.spawn(q, EMBER, 5, 0.6, true);
    c.audio.boom(1.1);
    c.shake(0.55);
  }
  /** Keeps a point inside the arena and away from its edge. */
  private inside(p: THREE.Vector3, margin: number) {
    const dx = p.x - this.arena.x,
      dz = p.z - this.arena.z,
      d = Math.hypot(dx, dz),
      R = this.arena.r - margin;
    if (d > R) {
      p.x = this.arena.x + (dx / d) * R;
      p.z = this.arena.z + (dz / d) * R;
    }
    p.y = this.arena.y;
    return p;
  }
  private plan(c: Ctx) {
    const pl = c.player.pos,
      leap = this.ward
        ? this.last !== 'leap' || Math.random() < 0.4
        : this.last !== 'leap' && Math.random() < (this.phase === 1 ? 0.3 : 0.5);
    if (leap) {
      this.last = 'leap';
      const a = Math.atan2(pl.x - this.arena.x, pl.z - this.arena.z) + Math.PI + (Math.random() - 0.5) * 1.6;
      this.hole.set(
        this.arena.x + Math.sin(a) * (this.arena.r + 6),
        this.arena.y - 4,
        this.arena.z + Math.cos(a) * (this.arena.r + 6),
      );
      this.go('leapwarn');
      c.audio.rumble();
      return;
    }
    this.last = 'rise';
    if (this.ward) {
      // out of reach in the lava, spitting over the edge
      const a = Math.random() * TAU;
      this.hole.set(
        this.arena.x + Math.sin(a) * (this.arena.r + 5),
        this.arena.y - 5,
        this.arena.z + Math.cos(a) * (this.arena.r + 5),
      );
      this.left = 1;
    } else {
      const near = this.phase > 1 && Math.random() < 0.45,
        a = Math.random() * TAU,
        d = near ? 0 : 6.5 + Math.random() * 2;
      this.hole.set(pl.x + Math.sin(a) * d, 0, pl.z + Math.cos(a) * d);
      this.inside(this.hole, 4);
      // do not grow through an altar
      c.world.collide(this.hole, 2);
      this.hole.y = this.arena.y;
      this.left = 2 + (Math.random() < 0.5 ? 1 : 0);
    }
    this.go('warn');
    c.audio.rumble();
  }
  private choose(c: Ctx, d: number) {
    if (this.left-- <= 0) return this.go('sink');
    let pool: Phase[] = this.ward ? ['spit'] : d < 8.5 ? ['bite', 'bite', 'slam'] : ['spit', 'spit', 'bite'];
    if (!this.ward && this.done >= 0) pool = pool.filter((x) => x !== this.last || x === 'bite');
    const s = pool[Math.floor(Math.random() * pool.length)];
    this.last = s;
    this.from.copy(this.head);
    this.go(s);
    c.audio.tell(true);
    c.audio.growl();
    c.rings.spawn(this.mid(), s === 'slam' ? RED : EMBER, 2.4, 0.4);
  }
  private spit(c: Ctx, n: number, spread: number) {
    const o = this.head.clone().add(new THREE.Vector3(Math.sin(this.yaw) * 2, 0.5, Math.cos(this.yaw) * 2)),
      to = c.player.pos
        .clone()
        .setY(c.player.pos.y + 1.15)
        .addScaledVector(c.player.vel, 0.15)
        .sub(o)
        .normalize();
    for (let i = 0; i < n; i++)
      c.shoot(
        o.clone(),
        to
          .clone()
          .applyAxisAngle(new THREE.Vector3(0, 1, 0), (i / (n - 1) - 0.5) * spread)
          .multiplyScalar(this.ward ? 17 : 15),
        'ember',
        this,
      );
    c.audio.cast();
  }
  private crash(c: Ctx, at: THREE.Vector3, reach: number, ring: boolean) {
    this.burst(c, at);
    if (ring) c.shock(at.x, this.arena.y, at.z, 13, 28);
    this.pos.set(at.x, this.arena.y, at.z);
    if (c.strike(this, 2, reach, 3.2) === 'counter') this.reel(c);
  }
  private reel(c: Ctx) {
    this.staggered = 2.8;
    this.go('fallen');
    c.parts.burst(this.mid(), 40, EMBER, 8, 0.14, 0.7, -6);
  }
  think(dt0: number, c: Ctx) {
    const dt = dt0 * this.rate,
      pl = c.player.pos,
      H = this.head,
      B = this.hole,
      A = this.arena;
    this.st += dt;
    const flat = Math.hypot(pl.x - B.x, pl.z - B.z) || 1,
      ux = (pl.x - B.x) / flat,
      uz = (pl.z - B.z) / flat,
      reach = Math.min(flat - 1.5, 9);
    let k = 7,
      open = 0.15,
      heat = 1,
      pitch = 0.1,
      yaw = Math.atan2(pl.x - H.x, pl.z - H.z);
    // resting place of the raised head
    const idle = new THREE.Vector3(
      B.x + ux * 2.4 + Math.sin(c.t * 1.1) * 1.1,
      B.y + 3.9 + Math.sin(c.t * 1.7) * 0.45,
      B.z + uz * 2.4 + Math.cos(c.t * 0.9) * 1.1,
    );
    if (this.ward) idle.y += 4.4;
    if (!this.alive) {
      const f = clamp(this.dissolve / 0.9);
      H.y = damp(H.y, A.y + 0.05, 2 + f * 6, dt0);
      this.curve(dt0, 9);
      this.pose(dt0, this.yaw, 0.25, 0.9, 0.15 + (1 - f) * 2);
      return;
    }
    if (this.intro > 0) this.intro -= dt0;
    if (this.staggered > 0) {
      this.staggered -= dt0;
      const t = new THREE.Vector3(B.x + ux * 4.2, B.y + 0.1, B.z + uz * 4.2);
      if (this.staggered > 0.4) H.lerp(t, 1 - Math.exp(-9 * dt0));
      this.curve(dt0, 12);
      this.pose(dt0, this.yaw, 0.12, 0.7, 0.35);
      if (this.staggered <= 0) this.go('rear');
      return;
    }
    switch (this.state) {
      case 'under':
        H.y = A.y - 14;
        if (this.st > (this.intro > 0 ? 99 : 0.7) || (this.intro > 0 && this.intro < 1.9)) this.introOrPlan(c);
        break;
      case 'warn':
      case 'leapwarn': {
        // the ground trembles where it will come out
        const y = this.state === 'warn' ? B.y + 0.1 : B.y;
        for (let i = 0; i < 3; i++) {
          const a = Math.random() * TAU,
            r = Math.random() * 2.4;
          c.parts.spawn(
            B.x + Math.sin(a) * r,
            y,
            B.z + Math.cos(a) * r,
            0,
            2 + Math.random() * 3.5,
            0,
            Math.random() < 0.6 ? EMBER : ASH,
            0.17,
            0.7,
            -6,
            0.4,
          );
        }
        if (this.done < 3 && this.st > this.done * 0.28) {
          this.done++;
          c.rings.spawn(new THREE.Vector3(B.x, y + 0.05, B.z), RED, 2.8, 0.5, true);
          c.shake(0.12);
        }
        if (this.st > 0.95) {
          this.burst(c, B, 60);
          if (this.state === 'warn') {
            for (const p of this.cur) p.copy(B).setY(B.y - 3);
            H.copy(B).setY(B.y - 2);
            if (!this.ward && this.intro <= 0) {
              this.pos.copy(B);
              c.strike(this, 1, 1.9, 3.2);
            }
            this.go('rise');
          } else {
            this.aim.copy(pl).addScaledVector(c.player.vel, 0.45);
            this.inside(this.aim, 3);
            c.rings.spawn(this.aim.clone().setY(A.y + 0.06), RED, 3.2, 1.0, true);
            this.arc();
            this.run = 0;
            this.go('leap');
            c.audio.roar();
          }
        }
        break;
      }
      case 'rise':
        k = 6;
        H.lerp(idle, 1 - Math.exp(-6 * dt));
        open = 1;
        heat = 1.8;
        pitch = -0.4;
        if (this.done === 0 && this.st > 0.25) {
          this.done = 1;
          c.audio.roar();
        }
        if (this.st > 0.75 && this.intro <= 0) this.go('rear');
        break;
      case 'rear':
        H.lerp(idle, 1 - Math.exp(-3.5 * dt));
        pitch = 0.35;
        if (this.st > (this.phase === 3 ? 0.35 : 0.75) * this.rest) this.choose(c, flat);
        break;
      case 'bite': {
        const T = 0.72;
        if (this.st < T) {
          const f = easeInOut(clamp(this.st / T));
          H.set(lerp(this.from.x, B.x - ux * 0.8, f), lerp(this.from.y, B.y + 5.2, f), lerp(this.from.z, B.z - uz * 0.8, f));
          this.aim.set(B.x + ux * Math.max(3, reach + 1.2), B.y + 0.15, B.z + uz * Math.max(3, reach + 1.2));
          open = 1;
          heat = 2.6;
          pitch = 0.5;
        } else {
          const f = clamp((this.st - T) / 0.2);
          if (this.done === 0) {
            this.done = 1;
            this.from.copy(H);
            c.audio.swing(2);
          }
          H.lerpVectors(this.from, this.aim, f * f);
          open = f < 1 ? 1 : 0.1;
          k = 20;
          yaw = Math.atan2(this.aim.x - B.x, this.aim.z - B.z);
          pitch = 0.18;
          if (f >= 0.72 && this.done === 1) {
            this.done = 2;
            this.pos.copy(this.aim);
            this.yaw = yaw;
            c.shake(0.3);
            c.audio.boom(0.7);
            if (c.strike(this, 1, 2.1, 3.2) === 'counter') return this.reel(c);
          }
          // the head stays down for a moment: this is the time to cut
          if (this.st > T + 0.2 + (this.phase === 3 ? 0.85 : 1.25)) this.go('rear');
        }
        break;
      }
      case 'slam': {
        const T = 0.9;
        if (this.st < T) {
          const f = easeInOut(clamp(this.st / T));
          H.set(lerp(this.from.x, B.x, f), lerp(this.from.y, B.y + 7.6, f), lerp(this.from.z, B.z, f));
          this.aim.set(B.x + ux * clamp(reach, 3, 6.5), B.y + 0.1, B.z + uz * clamp(reach, 3, 6.5));
          heat = 2.8;
          open = 0.4;
          pitch = -0.5;
        } else {
          if (this.done === 0) {
            this.done = 1;
            this.from.copy(H);
          }
          const f = clamp((this.st - T) / 0.26);
          H.lerpVectors(this.from, this.aim, f * f);
          yaw = Math.atan2(this.aim.x - B.x, this.aim.z - B.z);
          k = 20;
          pitch = 0.4;
          if (f >= 1 && this.done === 1) {
            this.done = 2;
            this.yaw = yaw;
            c.hud.say('hRing', 1.8, 2);
            this.crash(c, this.aim, 2.5, true);
            if (this.staggered > 0) return;
          }
          if (this.st > T + 1.6) this.go('rear');
        }
        break;
      }
      case 'spit': {
        const T = 0.75;
        H.lerp(idle, 1 - Math.exp(-4 * dt));
        open = this.st < T ? 0.4 : 1;
        heat = 2.8;
        pitch = this.st < T ? -0.35 : 0.3;
        const shots = this.phase > 1 ? 2 : 1;
        if (this.st > T + this.done * 0.5 && this.done < shots) {
          this.spit(c, this.phase === 3 ? 6 : 5, this.done ? 1.0 : 0.65);
          this.done++;
        }
        if (this.st > T + shots * 0.5 + 0.4) this.go('rear');
        break;
      }
      case 'sink':
        H.lerp(new THREE.Vector3(B.x, B.y - 9, B.z), 1 - Math.exp(-3.6 * dt));
        k = 10;
        pitch = 1.1;
        if (this.st > 1.1) this.go('under');
        break;
      case 'leap': {
        this.run += dt * 25;
        const p = this.along(this.run);
        H.copy(p);
        open = 1;
        heat = 2.2;
        if (this.done === 0 && this.run >= this.hitAt) {
          this.done = 1;
          this.crash(c, this.aim, 2.7, this.phase > 1);
          if (this.staggered > 0) {
            this.hole.copy(this.aim);
            this.path = [];
            return;
          }
        }
        if (this.run > this.hitAt + N * GAP + 4) {
          this.path = [];
          this.go('under');
          return;
        }
        const q = this.along(this.run + 0.6);
        yaw = Math.atan2(q.x - p.x, q.z - p.z);
        pitch = -Math.atan2(q.y - p.y, Math.hypot(q.x - p.x, q.z - p.z));
        this.yaw = yaw;
        this.pitch = pitch;
        k = 60;
        break;
      }
    }
    this.curve(dt, k * 2);
    this.pose(dt, yaw, pitch, open, heat);
  }
  private introOrPlan(c: Ctx) {
    if (this.intro > 0) {
      this.hole.set(this.arena.x, this.arena.y, this.arena.z - 7);
      this.left = 2;
      this.go('warn');
      c.audio.rumble();
    } else this.plan(c);
  }
  private hitAt = 0;
  /** Flight from the lava, over the arena and into the ash, as a polyline with one point per unit of length. */
  private arc() {
    const a = this.hole,
      b = this.aim,
      raw: THREE.Vector3[] = [a.clone().setY(a.y - 26)];
    for (let i = 0; i <= 30; i++) {
      const t = i / 30;
      raw.push(new THREE.Vector3(lerp(a.x, b.x, t), lerp(a.y, b.y, t) + Math.sin(t * Math.PI) * 9.5, lerp(a.z, b.z, t)));
    }
    raw.push(new THREE.Vector3(b.x * 2 - raw[30].x, b.y - 40, b.z * 2 - raw[30].z));
    this.path = [];
    let rest = 0;
    this.hitAt = 0;
    for (let i = 1; i < raw.length; i++) {
      const l = raw[i].distanceTo(raw[i - 1]);
      for (let s = rest; s < l; s++) this.path.push(raw[i - 1].clone().lerp(raw[i], s / l));
      rest = Math.ceil((l - rest) / 1) + rest - l;
      if (i === 31) this.hitAt = this.path.length;
    }
    // the head starts just under the surface of the lava
    this.path.splice(0, 24);
    this.hitAt -= 24;
  }
  private along(s: number) {
    const n = this.path.length - 1,
      x = clamp(s, 0, n),
      i = Math.min(n - 1, Math.floor(x));
    const p = this.path[i].clone().lerp(this.path[i + 1], x - i);
    if (s < 0) p.y += s;
    return p;
  }
  /** Places the segments behind the head and lets them ease towards their targets. */
  private curve(dt: number, k: number) {
    const W = this.want;
    if (this.path.length) {
      for (let i = 0; i <= N; i++) W[i].copy(this.along(this.run - i * GAP));
      for (let i = 0; i <= N; i++) this.cur[i].copy(W[i]);
      return;
    }
    const H = this.head,
      B = this.hole,
      f = new THREE.Vector3(Math.sin(this.yaw), 0, Math.cos(this.yaw)),
      c1 = H.clone()
        .addScaledVector(f, -3)
        .add(new THREE.Vector3(0, 0.9 + Math.max(0, 2.5 - (H.y - B.y)) * 0.7, 0)),
      c2 = B.clone()
        .add(new THREE.Vector3(0, Math.max(2.6, (H.y - B.y) * 0.85), 0))
        .addScaledVector(f, -0.8);
    const at = (t: number) => {
      const u = 1 - t;
      return new THREE.Vector3()
        .addScaledVector(H, u * u * u)
        .addScaledVector(c1, 3 * u * u * t)
        .addScaledVector(c2, 3 * u * t * t)
        .addScaledVector(B, t * t * t);
    };
    let i = 0,
      s = 0,
      prev = at(0);
    for (let n = 1; n <= 40 && i <= N; n++) {
      const p = at(n / 40),
        l = p.distanceTo(prev);
      while (i <= N && i * GAP <= s + l) {
        W[i].copy(prev).lerp(p, l > 0 ? (i * GAP - s) / l : 0);
        i++;
      }
      s += l;
      prev = p;
    }
    for (; i <= N; i++) W[i].set(B.x, B.y - (i * GAP - s), B.z);
    const e = 1 - Math.exp(-k * dt);
    for (let j = 0; j <= N; j++) this.cur[j].lerp(W[j], j === 0 ? 1 : e);
  }
  private pose(dt: number, yaw: number, pitch: number, open: number, heat: number) {
    this.yaw += clamp(angleDelta(this.yaw, yaw), -6 * dt, 6 * dt);
    this.pitch = damp(this.pitch, pitch, 9, dt);
    this.open = damp(this.open, open, 14, dt);
    this.heat = damp(this.heat, heat, 6, dt);
  }
  private draw(dt: number, t: number) {
    const o = new THREE.Object3D();
    o.up.set(0, 1, 0);
    for (let i = 0; i < N; i++) {
      const a = this.cur[i],
        b = this.cur[i + 1],
        f = i / N,
        // thick neck, thicker middle, thin tail
        s = lerp(0.74, 1.0, smoothstep(0, 0.25, f)) * (1 - smoothstep(0.45, 1, f) * 0.8);
      o.position.copy(a).lerp(b, 0.5);
      o.position.y += 0.6 * (1 - f) * (i < 2 ? 1 : 0.6);
      const d = a.clone().sub(b);
      if (d.lengthSq() < 1e-6) d.set(0, 1, 0);
      // near the vertical the spikes keep pointing away from the player's side
      o.up
        .set(-Math.sin(this.yaw) * Math.max(0, d.y), 0.6 + Math.abs(d.x) + Math.abs(d.z), -Math.cos(this.yaw) * Math.max(0, d.y))
        .normalize();
      o.lookAt(o.position.clone().add(d));
      o.scale.set(s, s, Math.max(0.9, s) * 1.1);
      o.updateMatrix();
      for (const m of this.seg) m.setMatrixAt(i, o.matrix);
    }
    for (const m of this.seg) {
      m.instanceMatrix.needsUpdate = true;
      m.visible = !this.gone;
    }
    this.obj.position.copy(this.cur[0]);
    this.obj.rotation.set(this.pitch, this.yaw, 0);
    this.jaw.rotation.x = this.open * 0.62;
    const w = this.ward ? 0.45 : 1;
    this.glow.color
      .setRGB(1.7, 0.45 * w + 0.06, this.ward ? 0.35 : 0.08)
      .multiplyScalar(this.heat * (0.9 + Math.sin(t * 6) * 0.12) + 0.04);
    this.uniforms.uFlash.value.multiplyScalar(Math.exp(-dt * 11));
  }
  override update(dt: number, c: Ctx) {
    this.obj.visible = !this.gone;
    if (this.gone) {
      for (const m of this.seg) m.visible = false;
      return;
    }
    this.think(dt, c);
    this.pos.set(this.head.x, this.arena.y, this.head.z);
    this.draw(dt, c.t);
    // the head cannot be hurt while it is under the surface
    this.obj.visible = !this.hidden;
    if (!this.alive) {
      this.dissolve += dt;
      const k = clamp((this.dissolve - 1.4) / 2.2);
      this.uniforms.uFade.value = k;
      if (k > 0 && k < 1)
        for (let i = 0; i < 3; i++) {
          const p = this.cur[Math.floor(Math.random() * N)];
          if (p.y > this.arena.y - 0.5)
            c.parts.spawn(
              p.x + Math.random() - 0.5,
              p.y + 0.6,
              p.z + Math.random() - 0.5,
              0,
              2 + Math.random() * 2,
              0,
              EMBER,
              0.22,
              1.8,
              0.8,
              0.4,
            );
        }
      if (k >= 1) this.gone = true;
    }
  }
}
