import * as THREE from 'three';
import { Builder } from '../gfx/builder';
import { flameMaterial } from '../gfx/fx';
import { Mats } from '../gfx/materials';
import { clamp, damp, easeInOut, makeRng, TAU } from '../core/util';
import type { Collider, World } from './world';

/** What a chest holds: a piece of gear by its id, or a number of lights. */
export type Loot = string | number;

/** Wooden chest with a sun lock. Thorns keep some of them shut until sunfire burns them away. */
export class Chest {
  group = new THREE.Group();
  opened = false;
  sealed: boolean;
  center = new THREE.Vector3();
  private lid = new THREE.Group();
  private thorns: THREE.Group | null = null;
  private inner = new THREE.MeshBasicMaterial({ color: 0x000000 });
  private a = 0;
  private burn = 0;
  constructor(
    mats: Mats,
    world: World,
    public p: THREE.Vector3,
    ry: number,
    public loot: Loot,
    sealed = false,
  ) {
    this.sealed = sealed;
    const W = 0x6b3a30,
      D = 0x3c2028,
      G = 0xd09a50,
      b = new Builder();
    b.box('wood', 1.2, 0.55, 0.78, 0, 0.32, 0, { color: W });
    b.box('i', 1.06, 0.02, 0.64, 0, 0.6, 0);
    for (const s of [-1, 1]) {
      b.box('gold', 0.1, 0.62, 0.84, s * 0.56, 0.32, 0, { color: G });
      b.box('wood', 0.14, 0.1, 0.86, s * 0.45, 0.05, 0, { color: D });
    }
    b.box('gold', 1.24, 0.07, 0.82, 0, 0.6, 0, { color: G });
    this.group.add(b.build({ ...mats, i: this.inner }));
    const l = new Builder();
    // half barrel, hinged at the back edge
    l.add('wood', new THREE.CylinderGeometry(0.39, 0.39, 1.18, 9, 1, false, 0, Math.PI), 0, 0, 0.39, {
      rz: Math.PI / 2,
      color: W,
      sx: 0.85,
    });
    for (const x of [-0.56, 0, 0.56])
      l.add('gold', new THREE.CylinderGeometry(0.415, 0.415, 0.1, 9, 1, false, 0, Math.PI), x, 0, 0.39, {
        rz: Math.PI / 2,
        color: G,
        sx: 0.86,
      });
    l.cyl('gold', 0.15, 0.15, 0.06, 10, 0, 0, 0.8, { rx: Math.PI / 2, color: 0xffd890 });
    l.gem('goldGlow', 0.08, 0, 0, 0.84);
    this.lid.add(l.build(mats));
    this.lid.position.set(0, 0.64, -0.39);
    this.group.add(this.lid);
    if (sealed) this.thorns = this.brambles(mats, Math.round(p.x * 7 + p.z));
    this.group.position.copy(p);
    this.group.rotation.y = ry;
    world.scene.add(this.group);
    world.obb(p.x, p.z, 0.62, 0.42, ry);
    this.center.copy(p).setY(p.y + 0.6);
  }
  private brambles(mats: Mats, seed: number) {
    const b = new Builder(),
      r = makeRng(seed);
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * TAU + r.range(-0.2, 0.2),
        a2 = a + r.range(1.2, 2.4),
        h = r.range(0.75, 1.25);
      let q: [number, number, number] = [Math.cos(a) * 0.95, 0, Math.sin(a) * 0.75];
      for (let k = 1; k <= 6; k++) {
        const t = k / 6,
          e: [number, number, number] = [
            Math.cos(a + (a2 - a) * t) * (0.95 - 0.35 * Math.sin(t * 3)),
            Math.sin(t * Math.PI) * h,
            Math.sin(a + (a2 - a) * t) * (0.75 - 0.25 * Math.sin(t * 3)),
          ];
        b.beam('wood', q, e, 0.09, 0.09, { color: 0x3a1c3a });
        b.cone('wood', 0.045, 0.24, 4, e[0], e[1] + 0.08, e[2], { rx: r.range(-1, 1), rz: r.range(-1, 1), color: 0x6a3050 });
        q = e;
      }
    }
    for (let i = 0; i < 5; i++) b.gem('red', 0.06, r.range(-0.6, 0.6), r.range(0.7, 1.1), r.range(-0.4, 0.4));
    const g = b.build(mats);
    this.group.add(g);
    return g;
  }
  /** Sunfire on the thorns. Returns true when it has just burnt them. */
  scorch() {
    if (!this.sealed) return false;
    this.sealed = false;
    this.burn = 0.001;
    return true;
  }
  /** Shows the chest as it was left in a saved journey. */
  empty() {
    this.opened = true;
    this.sealed = false;
    this.a = 1;
    if (this.thorns) this.thorns.visible = false;
  }
  update(dt: number, t: number) {
    this.a = damp(this.a, this.opened ? 1 : 0, 5, dt);
    this.lid.rotation.x = -easeInOut(clamp(this.a)) * 1.75;
    const k = this.opened ? Math.max(0, Math.sin(clamp(this.a) * Math.PI)) * 2.4 + 0.12 : 0;
    this.inner.color.setRGB(1.6 * k, 1.05 * k, 0.4 * k);
    if (this.thorns?.visible && this.burn) {
      this.burn += dt * 1.3;
      this.thorns.scale.set(1, Math.max(0.02, 1 - this.burn), 1);
      if (this.burn >= 1) this.thorns.visible = false;
    }
    void t;
  }
}

export type TokenKind = 'lamp' | 'flower' | 'voice';
/** Something a side quest asks for: a dark lantern to light, a marigold to pick or a caught voice to free. */
export class Token {
  group = new THREE.Group();
  done = false;
  center = new THREE.Vector3();
  private flame: THREE.Mesh | null = null;
  private float: THREE.Object3D | null = null;
  private k = 0;
  constructor(
    mats: Mats,
    private world: World,
    public kind: TokenKind,
    public p: THREE.Vector3,
    side = 1,
  ) {
    const b = new Builder();
    let h = 0.5;
    if (kind === 'lamp') {
      const D = 0x33283c;
      b.cyl('brick', 0.26, 0.36, 0.4, 8, 0, 0.2, 0, { color: 0x6c6284 });
      b.cyl('wood', 0.075, 0.1, 2.5, 7, 0, 1.5, 0, { color: 0x4a2a2c });
      b.beam('wood', [0, 2.6, 0], [side * 0.75, 2.75, 0], 0.09, 0.09, { color: 0x4a2a2c });
      b.beam('wood', [0, 2.15, 0], [side * 0.45, 2.7, 0], 0.06, 0.06, { color: 0x4a2a2c });
      b.at(side * 0.72, 2.2, 0, 0, () => {
        b.cone('metal', 0.27, 0.22, 6, 0, 0.42, 0, { color: D });
        b.cyl('metal', 0.2, 0.16, 0.06, 6, 0, -0.06, 0, { color: D });
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * TAU;
          b.beam(
            'metal',
            [Math.cos(a) * 0.17, -0.05, Math.sin(a) * 0.17],
            [Math.cos(a) * 0.21, 0.33, Math.sin(a) * 0.21],
            0.025,
            0.025,
            {
              color: D,
            },
          );
        }
        b.torus('gold', 0.21, 0.022, 0, 0.32, 0, { rx: Math.PI / 2, color: 0xc89050, ts: 6 });
      });
      this.flame = new THREE.Mesh(new THREE.PlaneGeometry(0.75, 0.95), flameMaterial(1));
      this.flame.position.set(side * 0.72, 2.45, 0);
      this.group.add(b.build(mats), this.flame);
      this.group.position.copy(p);
      this.center.copy(p).add(new THREE.Vector3(side * 0.72, 2.35, 0));
      world.circle(p.x, p.z, 0.3);
    } else if (kind === 'flower') {
      const r = makeRng(Math.round(p.x * 31 + p.z * 7));
      for (let i = 0; i < 5; i++) {
        const a = i * 1.26 + r(),
          d = i ? 0.26 : 0,
          H = r.range(0.42, 0.66),
          x = Math.cos(a) * d,
          z = Math.sin(a) * d;
        b.beam('plain', [x * 0.3, 0, z * 0.3], [x, H, z], 0.022, 0.022, { color: 0x3f7a3a });
        for (let k = 0; k < 9; k++) {
          const f = (k / 9) * TAU;
          b.gem('petal', 0.07, x + Math.cos(f) * 0.095, H + 0.02, z + Math.sin(f) * 0.095, {
            ry: -f,
            sx: 1.25,
            sy: 0.35,
            sz: 0.55,
          });
        }
        b.ball('goldGlow', 0.05, x, H + 0.04, z, { ws: 6, hs: 4 });
      }
      const g = b.build({ ...mats, petal: new THREE.MeshBasicMaterial({ color: new THREE.Color(1.9, 0.72, 0.1) }) });
      this.float = g;
      this.group.add(g);
      this.group.position.copy(p);
      this.center.copy(p).setY(p.y + 0.5);
    } else {
      b.gem('blueGlow', 0.2, 0, 0, 0, { sy: 1.4 });
      b.torus('blueGlow', 0.42, 0.015, 0, 0, 0, { ts: 28 });
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * TAU;
        b.beam(
          'metal',
          [Math.cos(a) * 0.62, -0.62, Math.sin(a) * 0.62],
          [Math.cos(a) * 0.62, 0.62, Math.sin(a) * 0.62],
          0.035,
          0.035,
          {
            color: 0x2a2648,
          },
        );
      }
      for (const y of [-0.62, 0.62]) b.torus('metal', 0.62, 0.045, 0, y, 0, { rx: Math.PI / 2, color: 0x2a2648, ts: 16 });
      b.cone('metal', 0.62, 0.5, 8, 0, 0.88, 0, { color: 0x2a2648 });
      b.cyl('brick', 0.4, 0.5, 0.6, 8, 0, -1.2, 0, { color: 0x6a62a0 });
      b.cyl('metal', 0.09, 0.09, 0.4, 6, 0, -0.8, 0, { color: 0x2a2648 });
      this.group.add(b.build(mats));
      h = 1.5;
      this.group.position.copy(p).setY(p.y + h);
      this.center.copy(this.group.position);
      world.circle(p.x, p.z, 0.55);
    }
    world.scene.add(this.group);
  }
  finish() {
    if (this.done) return false;
    this.done = true;
    if (this.kind === 'lamp') this.world.lamp(this.center.clone(), 0xffa040, 26, 13, 0.14);
    return true;
  }
  update(dt: number, t: number) {
    this.k = damp(this.k, this.done ? 1 : 0, 5, dt);
    if (this.flame) {
      this.flame.visible = this.k > 0.02;
      this.flame.scale.setScalar(Math.max(0.01, this.k));
    } else {
      this.group.visible = this.k < 0.97;
      this.group.scale.setScalar(this.kind === 'voice' ? 1 + this.k * 0.4 : 1 - this.k);
      if (this.float) this.float.rotation.y = Math.sin(t * 1.3 + this.p.x) * 0.25;
      else this.group.rotation.y = t * 0.4;
    }
  }
}

export type { Collider };
