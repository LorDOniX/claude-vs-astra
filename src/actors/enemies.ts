import * as THREE from 'three';
import type { Audio } from '../core/audio';
import { angleDelta, clamp, damp, easeInOut, lerp } from '../core/util';
import type { Particles, Rings } from '../gfx/fx';
import type { Mats } from '../gfx/materials';
import type { World } from '../world/world';
import type { Hud } from '../game/hud';
import { ABBOT, ChoirRig, GUARD, KNIGHT, Pose, Rig, RUSTY } from './rig';

export type StrikeResult = 'miss' | 'hit' | 'counter' | 'dodge';
export interface Ctx {
  world: World;
  t: number;
  audio: Audio;
  parts: Particles;
  rings: Rings;
  hud: Hud;
  player: { pos: THREE.Vector3; alive: boolean; vel: THREE.Vector3 };
  strike(e: Enemy, dmg: number, reach: number, arc: number): StrikeResult;
  shoot(from: THREE.Vector3, vel: THREE.Vector3, kind: 'note' | 'feather' | 'ember', owner: Enemy): void;
  shock(x: number, y: number, z: number, speed: number, max: number): void;
  engaged(e: Enemy): boolean;
  enemies: Enemy[];
  killed(e: Enemy): void;
  shake(k: number): void;
}
export type Blow = 'sword' | 'heavy' | 'fire' | 'note';

const GOLD = new THREE.Color(2, 1.2, 0.4),
  RED = new THREE.Color(2, 0.45, 0.18),
  WHITE = new THREE.Color(1.6, 1.7, 2),
  BLUE = new THREE.Color(0.5, 1.1, 2.4);

export abstract class Enemy {
  pos = new THREE.Vector3();
  yaw = 0;
  hp = 1;
  max = 1;
  r = 0.55;
  height = 2;
  alive = true;
  gone = false;
  aggro = false;
  staggered = 0;
  boss = false;
  attacking = false;
  group = '';
  /** Index in the area's spawn list, so a save can remember the fallen. */
  id = -1;
  /** Light the wayfarer gains for freeing it. */
  light = 2;
  /** Upright part of a big body that can be cut as well, for one point at a time. */
  column: { x: number; z: number; r: number; top: number } | null = null;
  home = new THREE.Vector3();
  homeYaw = 0;
  vy = new THREE.Vector3();
  protected dissolve = 0;
  private bar = new THREE.Group();
  private fg: THREE.Mesh;
  private barT = 0;
  protected knock = new THREE.Vector3();
  abstract obj: THREE.Group;
  constructor() {
    const bg = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 0.07), new THREE.MeshBasicMaterial({ color: 0x120a18, fog: false }));
    this.fg = new THREE.Mesh(
      new THREE.PlaneGeometry(0.96, 0.035),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(1.3, 0.3, 0.16), fog: false }),
    );
    this.fg.position.z = 0.01;
    this.bar.add(bg, this.fg);
    this.bar.visible = false;
  }
  spawn(w: World, x: number, z: number, yaw: number) {
    this.pos.set(x, w.ground(x, z), z);
    this.home.copy(this.pos);
    this.yaw = this.homeYaw = yaw;
    w.scene.add(this.obj, this.bar);
    this.sync();
  }
  remove() {
    this.obj.removeFromParent();
    this.bar.removeFromParent();
  }
  sync() {
    this.obj.position.copy(this.pos);
    this.obj.rotation.y = this.yaw;
  }
  dist(p: THREE.Vector3) {
    return Math.hypot(p.x - this.pos.x, p.z - this.pos.z);
  }
  yawTo(p: THREE.Vector3) {
    return Math.atan2(p.x - this.pos.x, p.z - this.pos.z);
  }
  mid(k = 0.62) {
    return new THREE.Vector3(this.pos.x, this.obj.position.y + this.height * k, this.pos.z);
  }
  private base = 0;
  /** Length of the breaks between attacks; difficulty changes it. */
  protected rest = 1;
  /** Applies the difficulty and keeps the share of health the enemy has left. */
  tune(hp: number, rest: number) {
    this.base ||= this.max;
    const left = this.hp / this.max;
    this.max = Math.max(1, Math.round(this.base * hp));
    this.hp = Math.ceil(this.max * left);
    this.rest = rest;
  }
  protected uniforms!: { uFlash: { value: THREE.Color }; uFade: { value: number }; uRim?: { value: THREE.Color } };
  /** Colours the edges of the figure, used for the foes of a later round. */
  tint(c: THREE.Color) {
    this.uniforms.uRim?.value.copy(c);
  }
  abstract think(dt: number, c: Ctx): void;
  abstract hurt(dmg: number, from: THREE.Vector3, kind: Blow, c: Ctx): 'hit' | 'blocked' | 'riposte' | 'dead';
  protected damage(dmg: number, c: Ctx, from: THREE.Vector3) {
    this.hp -= dmg;
    this.barT = 5;
    this.aggro = true;
    this.uniforms.uFlash.value.set(1.6, 1.3, 1.1);
    const d = new THREE.Vector3(this.pos.x - from.x, 0, this.pos.z - from.z).normalize();
    if (!this.boss) this.knock.addScaledVector(d, 3.2);
    c.parts.burst(this.mid(), 14, GOLD, 4.2, 0.09, 0.5, -9, d.multiplyScalar(0.5));
    if (this.hp <= 0 && this.alive) {
      this.alive = false;
      this.attacking = false;
      this.onDeath(c);
      c.killed(this);
      return true;
    }
    return false;
  }
  protected onDeath(_c: Ctx) {}
  reset() {
    this.hp = this.max;
    this.aggro = false;
    this.staggered = 0;
    this.attacking = false;
    this.pos.copy(this.home);
    this.yaw = this.homeYaw;
    this.barT = 0;
    this.knock.set(0, 0, 0);
    this.sync();
  }
  wake(c: Ctx) {
    if (!this.aggro) {
      this.aggro = true;
      for (const e of c.enemies) if (e !== this && e.alive && !e.boss && e.dist(this.pos) < 7) e.aggro = true;
    }
  }
  update(dt: number, c: Ctx, cam: THREE.Camera) {
    const near = this.dist(c.player.pos) < 80;
    this.obj.visible = near && !this.gone;
    if (!near || this.gone) {
      this.bar.visible = false;
      return;
    }
    if (this.alive) {
      if (!this.boss && this.aggro && this.dist(this.home) > 34 && this.dist(c.player.pos) > 26) this.reset();
    }
    this.think(dt, c);
    this.pos.addScaledVector(this.knock, dt);
    this.knock.multiplyScalar(Math.exp(-7 * dt));
    if (this.alive) {
      for (const e of c.enemies)
        if (e !== this && e.alive && e.obj.visible) {
          const dx = this.pos.x - e.pos.x,
            dz = this.pos.z - e.pos.z,
            d = Math.hypot(dx, dz),
            m = this.r + e.r + 0.35;
          if (d < m && d > 0.01) {
            this.pos.x += (dx / d) * (m - d) * 0.5;
            this.pos.z += (dz / d) * (m - d) * 0.5;
          }
        }
      c.world.collide(this.pos, this.r);
    }
    this.pos.y = damp(this.pos.y, c.world.ground(this.pos.x, this.pos.z), 14, dt);
    if (!this.alive) {
      this.dissolve += dt;
      const k = clamp((this.dissolve - 1.0) / 1.5);
      this.uniforms.uFade.value = k;
      if (k > 0 && k < 1 && Math.random() < dt * 60) {
        const p = this.mid(Math.random() * 0.8);
        c.parts.spawn(
          p.x + (Math.random() - 0.5) * 0.9,
          p.y,
          p.z + (Math.random() - 0.5) * 0.9,
          0,
          1.2 + Math.random() * 1.6,
          0,
          GOLD,
          0.09,
          1.5,
          0.6,
          0.4,
        );
      }
      if (k >= 1) this.gone = true;
    }
    this.sync();
    this.lift();
    this.barT -= dt;
    const on = this.barT > 0 && this.alive && !this.boss;
    this.bar.visible = on;
    if (on) {
      this.bar.position.set(this.pos.x, this.obj.position.y + this.height + 0.42, this.pos.z);
      this.bar.quaternion.copy(cam.quaternion);
      const f = clamp(this.hp / this.max);
      this.fg.scale.x = Math.max(0.001, f);
      this.fg.position.x = -0.48 * (1 - f);
    }
  }
  protected lift() {}
}

interface Step {
  d: number;
  pose: Pose;
  k?: number;
  fwd?: number;
  turn?: number;
  tell?: 0 | 1 | 2;
  hit?: { at: number; reach: number; arc: number; dmg: number; boom?: number };
  act?: (e: Humanoid, c: Ctx) => void;
  at?: number;
}
const P: Record<string, Pose> = {
  windR: {
    torso: [0.08, -0.95, 0],
    shR: [-1.15, 0, -1.3],
    elR: [-0.9, 0, 0],
    wrR: [1.3, 0, 0],
    shL: [-0.7, 0, 0.2],
    elL: [-0.9, 0, 0],
    head: [0, 0.7, 0],
    thR: [0.3, 0, -0.1],
    thL: [-0.45, 0, 0.1],
    knL: [0.5, 0, 0],
    y: -0.06,
  },
  cutL: {
    torso: [0.25, 0.95, 0],
    shR: [-1.4, 0, 0.5],
    elR: [-0.12, 0, 0],
    wrR: [2.65, 0, 0],
    shL: [0.5, 0, 0.6],
    head: [0, -0.6, 0],
    thR: [-0.55, 0, 0],
    thL: [0.35, 0, 0],
    knR: [0.5, 0, 0],
    y: -0.1,
  },
  windL: { torso: [0.1, 1.15, 0], shR: [-1.5, 0, 1.0], elR: [-0.9, 0, 0], wrR: [2.2, 0, 0], head: [0, -0.8, 0], y: -0.08 },
  cutR: {
    torso: [0.2, -0.85, 0],
    shR: [-1.4, 0, -1.0],
    elR: [-0.1, 0, 0],
    wrR: [2.6, 0, 0],
    shL: [-0.4, 0, 0.7],
    head: [0, 0.5, 0],
    thL: [-0.5, 0, 0],
    thR: [0.3, 0, 0],
    knL: [0.45, 0, 0],
    y: -0.1,
  },
  windUp: {
    torso: [-0.22, -0.2, 0],
    shR: [-2.85, 0, -0.15],
    elR: [-0.75, 0, 0],
    wrR: [1.4, 0, 0],
    shL: [-2.5, 0, -0.1],
    elL: [-0.95, 0, 0],
    head: [0.12, 0.1, 0],
    thR: [0.2, 0, -0.1],
    thL: [-0.35, 0, 0.1],
    knL: [0.35, 0, 0],
  },
  slam: {
    torso: [0.72, 0.1, 0],
    shR: [-0.95, 0, 0.1],
    elR: [-0.1, 0, 0],
    wrR: [2.75, 0, 0],
    shL: [-0.9, 0, -0.1],
    elL: [-0.2, 0, 0],
    head: [-0.35, 0, 0],
    thR: [-0.95, 0, -0.1],
    knR: [1.05, 0, 0],
    thL: [0.25, 0, 0.1],
    knL: [0.6, 0, 0],
    y: -0.24,
  },
  windT: {
    torso: [0.12, -1.1, 0],
    shR: [0.7, 0, -0.45],
    elR: [-1.95, 0, 0],
    wrR: [2.8, 0, 0],
    shL: [-1.35, 0, 0.1],
    elL: [-0.2, 0, 0],
    head: [0, 0.95, 0],
    thR: [0.35, 0, -0.1],
    thL: [-0.6, 0, 0.1],
    knL: [0.7, 0, 0],
    knR: [0.4, 0, 0],
    y: -0.14,
  },
  thrust: {
    torso: [0.35, 0.5, 0],
    shR: [-1.55, 0, 0.1],
    elR: [-0.05, 0, 0],
    wrR: [3.1, 0, 0],
    shL: [0.7, 0, 0.6],
    head: [-0.2, -0.4, 0],
    thR: [-0.9, 0, 0],
    knR: [0.8, 0, 0],
    thL: [0.6, 0, 0],
    y: -0.2,
  },
  block: {
    torso: [0.1, 0.25, 0],
    shR: [-1.05, 0, 0.55],
    elR: [-1.45, 0, 0],
    wrR: [2.4, 0, 0.5],
    shL: [-1.2, 0, -0.35],
    elL: [-1.2, 0, 0],
    head: [0.1, -0.15, 0],
    thR: [-0.35, 0, -0.12],
    knR: [0.55, 0, 0],
    thL: [-0.2, 0, 0.12],
    knL: [0.45, 0, 0],
    y: -0.09,
  },
  stagger: {
    torso: [0.62, 0.25, 0.12],
    head: [0.45, 0.1, 0.1],
    shR: [0.15, 0, -0.55],
    elR: [-0.2, 0, 0],
    shL: [0.2, 0, 0.6],
    elL: [-0.25, 0, 0],
    thR: [-0.75, 0, -0.15],
    knR: [1.15, 0, 0],
    thL: [-0.25, 0, 0.2],
    knL: [0.9, 0, 0],
    y: -0.22,
  },
  dead: {
    torso: [0.85, 0.2, 0.15],
    head: [0.7, 0.2, 0],
    shR: [0.35, 0, -0.3],
    elR: [-0.1, 0, 0],
    shL: [0.4, 0, 0.35],
    elL: [-0.1, 0, 0],
    thR: [-1.5, 0, -0.1],
    knR: [1.75, 0, 0],
    thL: [-0.05, 0, 0.1],
    knL: [1.7, 0, 0],
    y: -0.47,
  },
  point: { torso: [0, 0.35, 0], shR: [-1.5, 0, 0.05], elR: [-0.05, 0, 0], wrR: [3.0, 0, 0], head: [0, -0.25, 0] },
  ready: {
    torso: [0.12, -0.35, 0],
    shR: [-0.55, 0, -0.35],
    elR: [-1.0, 0, 0],
    wrR: [2.4, 0, 0.1],
    shL: [-0.6, 0, 0.25],
    elL: [-0.9, 0, 0],
    head: [0, 0.3, 0],
    thR: [-0.15, 0, -0.12],
    thL: [-0.25, 0, 0.12],
    knR: [0.3, 0, 0],
    knL: [0.35, 0, 0],
    y: -0.05,
  },
  spreadArms: {
    torso: [-0.28, 0, 0],
    shR: [-0.6, 0, -1.35],
    elR: [-0.2, 0, 0],
    wrR: [2.2, 0, 0],
    shL: [-0.6, 0, 1.35],
    elL: [-0.2, 0, 0],
    head: [-0.25, 0, 0],
  },
  hover: {
    torso: [0.1, 0, 0],
    shR: [-1.3, 0, -0.7],
    elR: [-0.4, 0, 0],
    wrR: [2.6, 0, 0],
    shL: [-1.3, 0, 0.7],
    elL: [-0.4, 0, 0],
    thR: [0.15, 0, -0.08],
    knR: [0.5, 0, 0],
    thL: [-0.2, 0, 0.08],
    knL: [0.7, 0, 0],
  },
};

const ATK = {
  slash: [
    { d: 0.62, pose: P.windR, k: 10, turn: 6, tell: 1 },
    { d: 0.2, pose: P.cutL, k: 30, fwd: 5, hit: { at: 0.07, reach: 2.7, arc: 1.1, dmg: 1 } },
    { d: 0.62, pose: P.cutL, k: 8 },
  ],
  double: [
    { d: 0.55, pose: P.windR, k: 11, turn: 6, tell: 1 },
    { d: 0.18, pose: P.cutL, k: 30, fwd: 5, hit: { at: 0.07, reach: 2.7, arc: 1.1, dmg: 1 } },
    { d: 0.34, pose: P.windL, k: 13, turn: 4, tell: 1 },
    { d: 0.18, pose: P.cutR, k: 30, fwd: 6, hit: { at: 0.07, reach: 2.8, arc: 1.1, dmg: 1 } },
    { d: 0.75, pose: P.cutR, k: 8 },
  ],
  over: [
    { d: 0.98, pose: P.windUp, k: 8, turn: 5, tell: 2 },
    { d: 0.2, pose: P.slam, k: 32, fwd: 6, hit: { at: 0.08, reach: 2.9, arc: 0.6, dmg: 2, boom: 0.5 } },
    { d: 0.95, pose: P.slam, k: 9 },
  ],
  thrust: [
    { d: 0.7, pose: P.windT, k: 9, turn: 7, tell: 2 },
    { d: 0.26, pose: P.thrust, k: 30, fwd: 15, hit: { at: 0.14, reach: 2.9, arc: 0.5, dmg: 1 } },
    { d: 0.8, pose: P.thrust, k: 8 },
  ],
  quick: [
    { d: 0.3, pose: P.windL, k: 18, turn: 9, tell: 1 },
    { d: 0.18, pose: P.cutR, k: 32, fwd: 6, hit: { at: 0.06, reach: 2.8, arc: 1.2, dmg: 1 } },
    { d: 0.7, pose: P.cutR, k: 8 },
  ],
} satisfies Record<string, Step[]>;

export class Humanoid extends Enemy {
  rig: Rig;
  obj: THREE.Group;
  protected steps: Step[] | null = null;
  protected si = 0;
  protected st = 0;
  private fired = false;
  protected cool = 1;
  protected speed = 0;
  protected strafe = 0;
  private side = Math.random() < 0.5 ? -1 : 1;
  private sideT = 0;
  protected rate = 1;
  protected scale: number;
  guard = 0;
  private pressure = 0;
  private hello = 0;
  private stepT = 0;
  protected trail = 0;
  constructor(
    mats: Mats,
    public kind: 'knight' | 'guard' | 'abbot',
    elite = false,
  ) {
    super();
    const st =
      kind === 'knight'
        ? { ...KNIGHT, shield: false }
        : kind === 'guard'
          ? { ...GUARD, shield: true, ...(elite ? RUSTY : {}) }
          : ABBOT;
    this.rig = new Rig(mats, st);
    this.obj = this.rig.root;
    this.uniforms = this.rig.u;
    this.scale = st.scale;
    this.height = 2 * st.scale;
    this.r = 0.5 * st.scale;
    this.hp = this.max = kind === 'knight' ? 9 : kind === 'guard' ? 16 : 96;
    this.light = kind === 'knight' ? 2 : kind === 'guard' ? 4 : 8;
    if (elite) {
      this.hp = this.max = 24;
      this.light = 6;
    }
  }
  begin(s: Step[]) {
    this.steps = s;
    this.si = 0;
    this.st = 0;
    this.fired = false;
    this.attacking = true;
  }
  override reset() {
    super.reset();
    this.steps = null;
    this.guard = 0;
    this.pressure = 0;
    this.cool = 1;
    this.hello = 0;
  }
  protected face(p: THREE.Vector3, rate: number, dt: number) {
    const d = angleDelta(this.yaw, this.yawTo(p));
    this.yaw += clamp(d, -rate * dt, rate * dt);
  }
  protected move(dt: number, fwd: number, side: number) {
    this.speed = damp(this.speed, fwd, 8, dt);
    this.strafe = damp(this.strafe, side, 8, dt);
    const s = Math.sin(this.yaw),
      c = Math.cos(this.yaw);
    this.pos.x += (s * this.speed + c * this.strafe) * dt;
    this.pos.z += (c * this.speed - s * this.strafe) * dt;
  }
  /** Plays an attack; returns the pose to blend to. */
  protected runSteps(dt: number, c: Ctx): [Pose, number] {
    const list = this.steps!,
      s = list[this.si];
    this.st += dt * this.rate;
    if (this.st - dt * this.rate <= 0 && s.tell) {
      const p = this.rig.swordTip.getWorldPosition(new THREE.Vector3());
      c.audio.tell(s.tell === 2);
      c.rings.spawn(p, s.tell === 2 ? RED : GOLD, 0.7 * this.scale, 0.35);
      c.parts.burst(p, 6, s.tell === 2 ? RED : GOLD, 1.6, 0.07, 0.35, 0);
    }
    if (s.turn) this.face(c.player.pos, s.turn, dt);
    const d = this.dist(c.player.pos),
      f = s.fwd && d > 1.5 * Math.max(1, this.scale * 0.8) ? s.fwd * this.scale ** 0.5 : 0;
    this.speed = 0;
    this.strafe = 0;
    this.pos.x += Math.sin(this.yaw) * f * dt;
    this.pos.z += Math.cos(this.yaw) * f * dt;
    this.rig.eyeK = damp(this.rig.eyeK, s.tell ? 1.9 : 1, 8, dt);
    const at = s.hit?.at ?? s.at ?? 0;
    if (!this.fired && (s.hit || s.act) && this.st >= at) {
      this.fired = true;
      s.act?.(this, c);
      if (s.hit) {
        c.audio.swing(2);
        const h = s.hit,
          k = this.scale > 1.5 ? 1.55 : this.scale;
        if (h.boom) {
          const x = this.pos.x + Math.sin(this.yaw) * 2 * k,
            z = this.pos.z + Math.cos(this.yaw) * 2 * k;
          c.audio.boom(h.boom);
          c.shake(h.boom * 0.6);
          c.parts.burst(new THREE.Vector3(x, this.pos.y + 0.15, z), 20, GOLD, 4, 0.1, 0.6, -8);
        }
        if (c.strike(this, h.dmg, h.reach * k, h.arc) === 'counter') {
          this.stagger(this.boss ? 2.6 : 2.3, c);
          return [P.stagger, 16];
        }
      }
    }
    if (this.st >= s.d) {
      this.si++;
      this.st = 0;
      this.fired = false;
      if (this.si >= list.length) {
        this.steps = null;
        this.attacking = false;
        this.cool = this.nextCool() * this.rest;
      }
    }
    return [s.pose, (s.k ?? 10) * this.rate];
  }
  protected nextCool() {
    return 0.35 + Math.random() * 0.8;
  }
  stagger(t: number, c: Ctx) {
    this.staggered = t;
    this.steps = null;
    this.attacking = false;
    this.guard = 0;
    this.rig.kick((Math.random() - 0.5) * 3, -5);
    c.parts.burst(this.mid(0.7), 26, WHITE, 6, 0.1, 0.5, -6);
  }
  hurt(dmg: number, from: THREE.Vector3, kind: Blow, c: Ctx) {
    if (!this.alive) return 'dead';
    this.wake(c);
    const front = Math.abs(angleDelta(this.yaw, this.yawTo(from))) < 1.3;
    if (this.guard > 0 && front && this.staggered <= 0) {
      if (kind === 'fire' || kind === 'heavy') {
        c.audio.clang();
        this.stagger(kind === 'fire' ? 1.7 : 1.1, c);
        if (kind === 'fire') {
          return this.damage(dmg, c, from) ? 'dead' : 'hit';
        }
        return 'blocked';
      }
      c.audio.clang();
      c.parts.burst(this.mid(0.68).lerp(from.clone().setY(this.pos.y + this.height * 0.68), 0.35), 12, WHITE, 4, 0.07, 0.3, -5);
      this.rig.kick(0, -2);
      this.guard = 0;
      this.begin(ATK.quick);
      return 'blocked';
    }
    const rip = this.staggered > 0;
    if (rip) dmg *= 2;
    const dead = this.damage(dmg, c, from);
    this.rig.kick((Math.random() - 0.5) * 5, -4 - dmg);
    if (dead) return 'dead';
    if (kind !== 'fire') {
      this.pressure += 1;
      if (!rip && !this.steps && this.pressure >= (this.kind === 'guard' ? 2 : 3)) {
        this.guard = 1.3;
        this.pressure = 0;
        c.hud.say('hGuard', 2.4, 3);
      }
    }
    return rip ? 'riposte' : 'hit';
  }
  protected override onDeath(c: Ctx) {
    this.steps = null;
    this.guard = 0;
    this.rig.kick((Math.random() - 0.5) * 4, -7);
    c.audio.boom(0.7);
  }
  protected taunt: Pose = P.point;
  think(dt: number, c: Ctx) {
    let pose: Pose = {},
      k = 8;
    const pl = c.player.pos,
      d = this.dist(pl);
    this.pressure = Math.max(0, this.pressure - dt * 0.55);
    this.cool -= dt;
    this.rig.eyeK = this.steps ? this.rig.eyeK : damp(this.rig.eyeK, this.staggered > 0 ? 0.25 : 1, 6, dt);
    if (!this.alive) {
      pose = P.dead;
      k = 6;
      this.speed = this.strafe = 0;
      this.rig.eyeK = damp(this.rig.eyeK, 0, 3, dt);
    } else if (this.staggered > 0) {
      this.staggered -= dt;
      pose = P.stagger;
      k = 10;
      this.speed = this.strafe = 0;
      this.cool = Math.max(this.cool, 0.35);
    } else if (this.steps) [pose, k] = this.runSteps(dt, c);
    else if (!this.aggro) {
      const back = this.dist(this.home) > 1;
      if (back) {
        this.face(this.home, 3, dt);
        this.move(dt, 1.6, 0);
      } else {
        this.move(dt, 0, 0);
        this.yaw += clamp(angleDelta(this.yaw, this.homeYaw + Math.sin(c.t * 0.35 + this.home.x) * 0.5), -dt, dt);
      }
      if (c.player.alive && d < 15 && Math.abs(pl.y - this.pos.y) < 6 && !c.world.blocked(this.pos.x, this.pos.z, pl.x, pl.z)) {
        this.wake(c);
        this.hello = 0.8;
        c.audio.tell(true);
      }
    } else if (!c.player.alive) {
      this.move(dt, 0, 0);
    } else if (this.hello > 0) {
      this.hello -= dt;
      this.face(pl, 6, dt);
      this.move(dt, 0, 0);
      pose = P.point;
    } else [pose, k] = this.brain(dt, c, d);
    if (this.guard > 0 && this.alive) this.guard -= dt;
    if (Math.abs(this.speed) + Math.abs(this.strafe) > 0.8 && this.alive) {
      this.stepT -= dt * Math.hypot(this.speed, this.strafe);
      if (this.stepT < 0) {
        this.stepT = 1.5;
        if (d < 16) c.audio.clank();
      }
    }
    this.sync();
    this.rig.update(dt, c.t + this.home.x, pose, k, this.speed / this.scale, this.strafe / this.scale);
  }
  protected brain(dt: number, c: Ctx, d: number): [Pose, number] {
    const pl = c.player.pos;
    this.face(pl, 5, dt);
    if (this.guard > 0) {
      this.move(dt, d < 2.4 ? -1 : 0.4, 0);
      return [P.block, 16];
    }
    const busy = c.engaged(this);
    if (this.cool <= 0 && !busy && !c.world.blocked(this.pos.x, this.pos.z, pl.x, pl.z)) {
      const r = Math.random();
      if (d > 4.6 && d < 7.5) {
        if (r < 0.75) this.begin(ATK.thrust);
        else this.cool = 0.4;
      } else if (d < 3.5) this.begin(r < 0.34 ? ATK.slash : r < 0.66 ? ATK.double : ATK.over);
    }
    this.sideT -= dt;
    if (this.sideT < 0) {
      this.sideT = 1 + Math.random() * 1.8;
      this.side *= Math.random() < 0.55 ? -1 : 1;
    }
    const want = busy ? 5.2 : this.cool > 0 ? 3.7 : 2.3;
    if (d > 8.5) this.move(dt, 4.3, 0);
    else if (d > want + 0.4) this.move(dt, busy ? 1.5 : 2.9, this.side * 0.7);
    else if (d < want - 0.8) this.move(dt, -1.9, this.side * 0.9);
    else this.move(dt, 0, this.side * 1.45);
    return [d < 11 ? P.ready : {}, 7];
  }
}

export class Chorister extends Enemy {
  rig: ChoirRig;
  obj: THREE.Group;
  private cool = 1.6;
  private cast = 0;
  private shots = 0;
  private side = 1;
  private lean = 0;
  private blink = 0;
  constructor(mats: Mats) {
    super();
    this.rig = new ChoirRig(mats);
    this.obj = this.rig.root;
    this.uniforms = this.rig.u;
    this.hp = this.max = 5;
    this.height = 2.1;
  }
  override reset() {
    super.reset();
    this.cast = 0;
    this.cool = 1.6;
    this.rig.charge = 0;
  }
  hurt(dmg: number, from: THREE.Vector3, _k: Blow, c: Ctx) {
    if (!this.alive) return 'dead';
    this.wake(c);
    this.rig.jolt = -0.6;
    if (this.damage(dmg, c, from)) return 'dead';
    this.cast = 0;
    this.rig.charge = 0;
    this.cool = Math.max(this.cool, 0.8);
    this.blink = this.blink > 0 ? this.blink : 0.35;
    return 'hit';
  }
  protected override onDeath(c: Ctx) {
    c.audio.note(247);
    c.audio.note(294);
  }
  think(dt: number, c: Ctx) {
    const pl = c.player.pos,
      d = this.dist(pl),
      R = this.rig;
    let arms = 0;
    if (this.alive && !this.aggro && c.player.alive && d < 19 && !c.world.blocked(this.pos.x, this.pos.z, pl.x, pl.z))
      this.wake(c);
    if (!this.alive) {
      this.lean = 0.9;
      R.charge = 0;
      this.pos.y -= dt * 0.3;
    } else if (this.aggro && c.player.alive) {
      this.yaw += clamp(angleDelta(this.yaw, this.yawTo(pl)), -3.5 * dt, 3.5 * dt);
      this.cool -= dt;
      // slips away once after being cut
      if (this.blink > 0 && (this.blink -= dt) <= 0) {
        const a = this.yawTo(pl) + Math.PI + (Math.random() - 0.5) * 2,
          p = this.pos.clone();
        c.parts.burst(this.mid(), 22, BLUE, 3, 0.12, 0.7, 0.5);
        this.pos.x += Math.sin(a) * 6;
        this.pos.z += Math.cos(a) * 6;
        c.world.collide(this.pos, this.r);
        if (c.world.blocked(p.x, p.z, this.pos.x, this.pos.z)) this.pos.copy(p);
        c.parts.burst(this.mid(), 22, BLUE, 3, 0.12, 0.7, 0.5);
        c.audio.note(660);
      }
      if (this.cast > 0) {
        this.cast -= dt;
        arms = 1;
        R.charge = clamp(R.charge + dt * 1.7);
        if (this.cast <= 0) {
          const o = R.orb.getWorldPosition(new THREE.Vector3()),
            v = pl
              .clone()
              .setY(pl.y + 1.25)
              .addScaledVector(c.player.vel, 0.22)
              .sub(o)
              .normalize()
              .multiplyScalar(11.5);
          c.shoot(o, v, 'note', this);
          c.audio.note([392, 466, 587][this.shots % 3]);
          R.charge = 0;
          if (++this.shots % 3) this.cast = 0.42;
          else this.cool = (1.9 + Math.random()) * this.rest;
        }
      } else if (this.cool <= 0 && d < 24 && !c.world.blocked(this.pos.x, this.pos.z, pl.x, pl.z)) {
        this.cast = 0.85;
        c.audio.tell(true);
      }
      const f = d < 7.5 ? -2.6 : d > 14 ? 2.2 : 0;
      if (Math.random() < dt * 0.4) this.side *= -1;
      const s = Math.sin(this.yaw),
        k = Math.cos(this.yaw),
        sd = this.side * (this.cast > 0 ? 0.3 : 1.3);
      this.pos.x += (s * f + k * sd) * dt;
      this.pos.z += (k * f - s * sd) * dt;
      this.lean = f * 0.07;
    } else R.charge = 0;
    this.sync();
    R.update(dt, c.t + this.home.x, arms, this.lean);
  }
}

/** The Gilded Abbot: three tolls, two seals, one bell. */
export class Abbot extends Humanoid {
  phase = 1;
  ward = false;
  private alt = 0;
  private altT = 0;
  private arena: { x: number; z: number; r: number };
  private idle = 2.2;
  private last = '';
  private volleyT = 0;
  intro = 0;
  down = 0;
  onPhase: (n: number) => void = () => {};
  constructor(mats: Mats, arena: { x: number; z: number; r: number }) {
    super(mats, 'abbot');
    this.boss = true;
    this.arena = arena;
    this.r = 1.0;
    this.height = 4.1;
  }
  override reset() {
    super.reset();
    this.phase = 1;
    this.ward = false;
    this.alt = this.altT = 0;
    this.rate = 1;
    this.idle = 2.2;
    this.rig.spread = 0.35;
    this.intro = 0;
  }
  protected override lift() {
    this.alt = damp(this.alt, this.alive ? this.altT : 0, 4.5, 1 / 60);
    this.obj.position.y += this.alt;
  }
  protected override nextCool() {
    return this.phase === 1 ? 0.9 : this.phase === 2 ? 0.65 : 0.4;
  }
  get high() {
    return this.alt > 1.6;
  }
  override hurt(dmg: number, from: THREE.Vector3, kind: Blow, c: Ctx): 'hit' | 'blocked' | 'riposte' | 'dead' {
    if (!this.alive) return 'dead';
    if (this.ward || this.intro > 0) {
      c.audio.clang();
      c.hud.say('hWard', 2, 3);
      c.rings.spawn(this.mid(), new THREE.Color(1.4, 0.2, 0.9), 3, 0.4);
      return 'blocked';
    }
    const rip = this.staggered > 0;
    if (rip) {
      dmg *= 2;
      c.hud.say('hRip', 1.6, 4);
    }
    this.rig.kick((Math.random() - 0.5) * 3, -2 - dmg * 0.4);
    if (this.damage(dmg, c, from)) return 'dead';
    if (this.phase === 1 && this.hp <= this.max * 0.62) this.toll2(c);
    else if (this.phase === 2 && this.hp <= this.max * 0.28) {
      this.phase = 3;
      this.rate = 1.28;
      this.steps = null;
      this.staggered = 0;
      this.begin(this.roar(true));
      this.onPhase(3);
    }
    return rip ? 'riposte' : 'hit';
  }
  private toll2(c: Ctx) {
    this.phase = 2;
    this.ward = true;
    this.staggered = 0;
    this.steps = null;
    this.attacking = false;
    this.altT = 4.2;
    this.volleyT = 2.2;
    this.rig.spread = 1.15;
    c.audio.bell(98, 0.8);
    c.shake(0.6);
    this.onPhase(2);
  }
  breakWard(c: Ctx) {
    this.ward = false;
    this.altT = 0;
    this.rate = 1.12;
    c.audio.shatter();
    c.shake(0.9);
    this.stagger(4.2, c);
    this.rig.spread = 0.1;
    c.parts.burst(this.mid(), 60, GOLD, 8, 0.16, 1, -3);
  }
  private volley(n: number, spread: number): NonNullable<Step['act']> {
    return (e, c) => {
      const o = e.mid(0.72),
        to = c.player.pos
          .clone()
          .setY(c.player.pos.y + 1.2)
          .sub(o)
          .normalize();
      for (let i = 0; i < n; i++) {
        const a = n > 1 ? (i / (n - 1) - 0.5) * spread : 0,
          v = to
            .clone()
            .applyAxisAngle(new THREE.Vector3(0, 1, 0), a)
            .multiplyScalar(16);
        c.shoot(o.clone().addScaledVector(v, 0.08), v, 'feather', e);
      }
      c.audio.cast();
    };
  }
  private ring: NonNullable<Step['act']> = (e, c) => {
    c.shock(e.pos.x, e.pos.y, e.pos.z, 13.5, 30);
    c.audio.boom(1.3);
    c.audio.bell(130, 0.45, 0.6);
    c.shake(0.7);
    c.hud.say('hRing', 2.2, 3);
  };
  private roar(rings: boolean): Step[] {
    const w =
      (v: number): Step['act'] =>
      (e) => {
        e.rig.spread = v;
      };
    const s: Step[] = [{ d: 0.9, pose: P.spreadArms, k: 8, tell: 2, act: w(1.2) }];
    if (rings)
      s.push(
        { d: 0.55, pose: P.windUp, k: 12, tell: 2 },
        { d: 0.3, pose: P.slam, k: 30, act: this.ring, at: 0.08 },
        { d: 0.45, pose: P.windUp, k: 14 },
        { d: 0.3, pose: P.slam, k: 30, act: this.ring, at: 0.08 },
      );
    s.push({ d: 0.7, pose: P.slam, k: 8, act: w(0.35) });
    return s;
  }
  private pick(d: number): Step[] {
    const w =
        (v: number): Step['act'] =>
        (e) => {
          e.rig.spread = v;
        },
      p = this.phase;
    const M: Record<string, () => Step[]> = {
      combo: () => [
        { d: 0.7, pose: P.windR, k: 9, turn: 4, tell: 1 },
        { d: 0.22, pose: P.cutL, k: 26, fwd: 7, hit: { at: 0.09, reach: 3.0, arc: 1.15, dmg: 1 } },
        { d: 0.42, pose: P.windL, k: 12, turn: 3.5, tell: 1 },
        { d: 0.22, pose: P.cutR, k: 26, fwd: 7, hit: { at: 0.09, reach: 3.0, arc: 1.15, dmg: 1 } },
        ...(p > 1
          ? ([
              { d: 0.62, pose: P.windUp, k: 11, turn: 3, tell: 2 },
              { d: 0.24, pose: P.slam, k: 30, fwd: 5, hit: { at: 0.09, reach: 3.1, arc: 0.7, dmg: 2, boom: 1 } },
            ] as Step[])
          : []),
        { d: 1.0, pose: p > 1 ? P.slam : P.cutR, k: 7 },
      ],
      slam: () => [
        { d: 0.95, pose: P.windUp, k: 8, turn: 3.5, tell: 2, act: w(0.9) },
        { d: 0.26, pose: P.slam, k: 30, fwd: 6, hit: { at: 0.09, reach: 3.1, arc: 0.7, dmg: 2, boom: 1 }, act: this.ring },
        { d: 1.15, pose: P.slam, k: 7, act: w(0.35) },
      ],
      thrust: () => [
        { d: 0.75, pose: P.windT, k: 9, turn: 5, tell: 2 },
        { d: 0.34, pose: P.thrust, k: 28, fwd: 19, hit: { at: 0.2, reach: 3.1, arc: 0.55, dmg: 1 } },
        { d: 0.9, pose: P.thrust, k: 7 },
      ],
      volley: () => [
        { d: 0.75, pose: P.spreadArms, k: 9, turn: 4, tell: 2, act: w(1.15) },
        { d: 0.4, pose: P.point, k: 18, act: this.volley(5, 0.8) },
        ...(p > 1
          ? ([
              { d: 0.5, pose: P.spreadArms, k: 12, turn: 4 },
              { d: 0.4, pose: P.point, k: 18, act: this.volley(6, 1.0) },
            ] as Step[])
          : []),
        { d: 0.5, pose: P.point, k: 7, act: w(0.35) },
      ],
      dive: () => [
        {
          d: 1.15,
          pose: P.hover,
          k: 7,
          turn: 5,
          tell: 2,
          act: (e, c) => {
            w(1.25)!(e, c);
            this.altT = 6;
            c.audio.dash();
            c.hud.say('hPhase', 1.8, 2);
          },
        },
        { d: 0.55, pose: P.windUp, k: 12, turn: 8, fwd: 13, tell: 2 },
        {
          d: 0.3,
          pose: P.slam,
          k: 30,
          act: (e) => {
            this.altT = 0;
            this.alt = Math.min(this.alt, 1);
            e.rig.spread = 0.6;
          },
        },
        { d: 0.12, pose: P.slam, k: 30, hit: { at: 0.01, reach: 2.7, arc: 3.2, dmg: 2, boom: 1.4 }, act: this.ring },
        { d: 1.2, pose: P.slam, k: 7, act: w(0.35) },
      ],
    };
    let pool =
      d < 5.5
        ? ['combo', 'combo', 'slam', 'thrust']
        : d < 11
          ? ['thrust', 'volley', 'slam', 'dive']
          : ['volley', 'dive', 'thrust'];
    if (p === 1) pool = pool.filter((x) => x !== 'dive' || d > 11);
    pool = pool.filter((x) => x !== this.last);
    this.last = pool[Math.floor(Math.random() * pool.length)];
    return M[this.last]();
  }
  override think(dt: number, c: Ctx) {
    if (this.intro > 0) {
      this.intro -= dt;
      this.rig.spread = this.intro > 0.6 ? 1.2 : 0.35;
      this.cool = 0.8;
      this.face(c.player.pos, 2, dt);
      this.sync();
      this.rig.update(dt, c.t, this.intro > 0.6 ? P.spreadArms : P.point, 5, 0);
      return;
    }
    if (!this.alive) {
      this.rig.spread = -0.25;
      this.down += dt;
    }
    super.think(dt, c);
  }
  protected override brain(dt: number, c: Ctx, d: number): [Pose, number] {
    this.face(c.player.pos, 3.4, dt);
    if (this.ward) {
      // held aloft by the seals: circles slowly and keeps the player moving
      const a = c.t * 0.25,
        tx = this.arena.x + Math.sin(a) * 7,
        tz = this.arena.z - 5 + Math.cos(a) * 5;
      this.pos.x = damp(this.pos.x, tx, 0.9, dt);
      this.pos.z = damp(this.pos.z, tz, 0.9, dt);
      this.speed = this.strafe = 0;
      this.altT = 4.2;
      this.volleyT -= dt;
      this.rig.spread = 1.15;
      if (this.volleyT < 0) {
        this.volleyT = 2.7;
        if (this.last === 'v') {
          this.last = 'r';
          this.ring(this, c);
        } else {
          this.last = 'v';
          this.volley(5, 0.7)(this, c);
        }
      }
      return [this.volleyT > 2.2 ? P.point : P.hover, 7];
    }
    this.altT = 0;
    if (this.cool <= 0) this.begin(this.pick(d));
    else if (d > 5) this.move(dt, 3.4 * this.rate, 0.6);
    else if (d < 3) this.move(dt, -1.4, 0.8);
    else this.move(dt, 0.4, Math.sin(c.t * 0.7) * 1.8);
    return [P.ready, 6];
  }
}
void easeInOut;
void lerp;
