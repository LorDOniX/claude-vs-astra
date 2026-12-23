import * as THREE from 'three';
import { Builder } from '../gfx/builder';
import { ActorUniforms, actorMaterial, Mats } from '../gfx/materials';
import { damp, TAU } from '../core/util';

export type Joint = 'hips' | 'torso' | 'head' | 'shR' | 'elR' | 'wrR' | 'shL' | 'elL' | 'thR' | 'knR' | 'thL' | 'knL';
export type Pose = Partial<Record<Joint, [number, number, number]>> & { y?: number };
export interface RigStyle {
  scale: number;
  plate: number;
  plate2: number;
  trim: number;
  under: number;
  cloth: number;
  glow: number;
  glowK: number;
  crown?: boolean;
  wings?: boolean;
  shield?: boolean;
}

export const KNIGHT: RigStyle = {
  scale: 1,
  plate: 0x6c74a2,
  plate2: 0x3a3e6c,
  trim: 0xaab2d4,
  under: 0x1b1728,
  cloth: 0x8e1232,
  glow: 0xff4412,
  glowK: 2.6,
};
export const GUARD: RigStyle = {
  scale: 1.2,
  plate: 0x54568a,
  plate2: 0x33335e,
  trim: 0xd09a50,
  under: 0x16122a,
  cloth: 0x4a1a6a,
  glow: 0xff7a1a,
  glowK: 2.6,
};
/** Rusty Casimir, the marked guard from the smith's quest. */
export const RUSTY = {
  scale: 1.38,
  plate: 0x9a4e30,
  plate2: 0x5c2a24,
  trim: 0xe0b060,
  cloth: 0x2f5a3a,
  glow: 0x7aff3a,
  glowK: 2.2,
};
export const ABBOT: RigStyle = {
  scale: 1.95,
  plate: 0x3c4a86,
  plate2: 0x20264e,
  trim: 0xe0a850,
  under: 0x0e0b1a,
  cloth: 0x6a0f32,
  glow: 0xffc81e,
  glowK: 2.8,
  crown: true,
  wings: true,
};

const REST: Record<Joint, [number, number, number]> = {
  hips: [0, 0, 0],
  torso: [0.05, 0, 0],
  head: [0, 0, 0],
  shR: [0.1, 0, -0.32],
  elR: [-0.5, 0, 0],
  wrR: [1.75, 0, 0.35],
  shL: [0.15, 0, 0.34],
  elL: [-0.45, 0, 0],
  thR: [-0.06, 0, -0.07],
  knR: [0.12, 0, 0],
  thL: [-0.06, 0, 0.07],
  knL: [0.12, 0, 0],
};

/** Jointed armoured figure. Front is +Z. Everything is solid geometry, so it holds up from any side. */
export class Rig {
  root = new THREE.Group();
  body = new THREE.Group();
  j = {} as Record<Joint, THREE.Group>;
  u: ActorUniforms = {
    uFlash: { value: new THREE.Color(0, 0, 0) },
    uRim: { value: new THREE.Color(0.16, 0.1, 0.34) },
    uFade: { value: 0 },
  };
  eye: THREE.MeshBasicMaterial;
  private eyeBase: THREE.Color;
  eyeK = 1;
  private cur = {} as Record<Joint, [number, number, number]>;
  private y = 0;
  private walk = 0;
  private cape!: THREE.Mesh;
  private capeRest!: Float32Array;
  private lag = new THREE.Vector3();
  private last = new THREE.Vector3();
  private lastYaw = 0;
  private yawLag = 0;
  wings: { side: number; root: THREE.Group; arm2: THREE.Group; feathers: THREE.Group[] }[] = [];
  spread = 0.35;
  private spreadCur = 0.2;
  jolt = new THREE.Vector2();
  private joltV = new THREE.Vector2();
  swordTip = new THREE.Object3D();
  halo: THREE.Group | null = null;

  constructor(
    mats: Mats,
    public st: RigStyle,
  ) {
    this.eyeBase = new THREE.Color(st.glow).multiplyScalar(st.glowK);
    this.eye = new THREE.MeshBasicMaterial({ color: this.eyeBase.clone() });
    const m: Mats = {
      metal: actorMaterial(mats.metal, this.u),
      gold: actorMaterial(mats.gold, this.u),
      cloth: actorMaterial(mats.cloth, this.u),
      glow: this.eye,
    };
    for (const k of Object.keys(REST) as Joint[]) {
      this.j[k] = new THREE.Group();
      this.cur[k] = [...REST[k]];
    }
    const J = this.j,
      at = (p: THREE.Object3D, c: THREE.Object3D, x: number, y: number, z: number) => {
        c.position.set(x, y, z);
        p.add(c);
      };
    this.root.add(this.body);
    this.root.scale.setScalar(st.scale);
    at(this.body, J.hips, 0, 0.94, 0);
    at(J.hips, J.torso, 0, 0.08, 0);
    at(J.torso, J.head, 0, 0.62, 0.02);
    at(J.torso, J.shR, -0.37, 0.48, 0);
    at(J.shR, J.elR, 0, -0.32, 0);
    at(J.elR, J.wrR, 0, -0.32, 0);
    at(J.torso, J.shL, 0.37, 0.48, 0);
    at(J.shL, J.elL, 0, -0.32, 0);
    at(J.hips, J.thR, -0.15, -0.04, 0);
    at(J.thR, J.knR, 0, -0.42, 0);
    at(J.hips, J.thL, 0.15, -0.04, 0);
    at(J.thL, J.knL, 0, -0.42, 0);
    const put = (j: Joint, f: (b: Builder) => void) => {
      const b = new Builder();
      f(b);
      J[j].add(b.build(m));
    };
    const { plate: P, plate2: P2, trim: T, under: U, cloth: C } = st,
      gm = st.crown || st.scale > 1.1 ? 'gold' : 'metal',
      S = { smooth: true };

    put('hips', (b) => {
      b.cyl('metal', 0.2, 0.23, 0.2, 10, 0, 0.02, 0, { color: U });
      b.cyl('metal', 0.245, 0.255, 0.09, 12, 0, 0.09, 0, { color: P2, sz: 0.82 });
      b.box(gm, 0.15, 0.13, 0.05, 0, 0.07, 0.22, { color: T });
      b.box('metal', 0.1, 0.08, 0.06, 0, 0.07, 0.222, { color: U });
      for (const s of [-1, 1]) {
        b.ball('metal', 0.15, s * 0.19, -0.09, 0.06, { sx: 0.62, sy: 1.1, sz: 0.85, color: P2, ...S });
        b.ball('metal', 0.15, s * 0.18, -0.08, -0.09, { sx: 0.66, sy: 1, sz: 0.7, color: P2, ...S });
      }
    });
    put('torso', (b) => {
      const prof = [
        [0.2, 0],
        [0.235, 0.1],
        [0.285, 0.24],
        [0.325, 0.38],
        [0.31, 0.48],
        [0.2, 0.56],
        [0.1, 0.58],
      ].map((p) => new THREE.Vector2(p[0], p[1]));
      b.add('metal', new THREE.LatheGeometry(prof, 14), 0, 0, 0, { sz: 0.78, color: st.crown ? P2 : P, ...S });
      for (let i = 0; i < 4; i++) {
        const y = 0.05 + i * 0.095,
          r = 0.236 + i * 0.028;
        b.torus(gm, r, 0.016, 0, y, 0, { rx: Math.PI / 2, sy: 0.8, color: i === 3 ? P2 : T, ts: 20, ...S });
      }
      b.gem(gm, 0.115, 0, 0.36, 0.245, { sz: 0.5, sy: 1.3, color: T });
      b.gem('glow', 0.085, 0, 0.36, 0.272, { sz: 0.55, sy: 1.3 });
      // scarf
      b.torus('cloth', 0.17, 0.075, 0, 0.55, 0, { rx: Math.PI / 2, color: C, ts: 14, rs: 7 });
      b.torus('cloth', 0.2, 0.05, 0, 0.5, 0.01, { rx: Math.PI / 2 + 0.12, color: C, ts: 14 });
      for (const s of [-1, 1]) b.gem(gm, 0.045, s * 0.17, 0.47, 0.2, { color: 0xffe0a0 });
    });
    put('head', (b) => {
      const H = st.crown ? 0xc89040 : P,
        hm = st.crown ? 'gold' : 'metal';
      b.add(hm, new THREE.SphereGeometry(0.205, 14, 9, 0, TAU, 0, Math.PI * 0.56), 0, 0.2, 0, {
        color: H,
        sy: 1.12,
        sz: 1.06,
        ...S,
      });
      b.cyl(hm, 0.206, 0.165, 0.2, 12, 0, 0.09, 0, { color: H, sz: 1.05 });
      b.torus(gm, 0.208, 0.014, 0, 0.245, 0, { rx: Math.PI / 2, color: T, sy: 1.06, ts: 20 });
      // visor
      b.box('metal', 0.31, 0.1, 0.1, 0, 0.185, 0.165, { color: 0x08060e });
      for (const s of [-1, 1]) b.box('glow', 0.1, 0.034, 0.03, s * 0.066, 0.186, 0.216, { rz: s * 0.32, ry: s * 0.22 });
      b.add(hm, new THREE.CylinderGeometry(0.212, 0.15, 0.17, 12, 1, false, -1.05, 2.1), 0, 0.05, 0.016, {
        color: st.crown ? 0xb07a38 : P2,
        sz: 1.08,
      });
      b.box('metal', 0.018, 0.13, 0.03, 0, 0.06, 0.225, { color: 0x08060e, rx: 0.25 });
      for (const s of [-1, 1])
        for (let i = 1; i < 4; i++)
          b.box('metal', 0.013, 0.09, 0.03, s * i * 0.036, 0.055, 0.218 - i * i * 0.0065, {
            color: 0x08060e,
            ry: s * i * 0.18,
            rx: 0.25,
          });
      b.box(gm, 0.035, 0.05, 0.28, 0, 0.42, -0.02, { color: T, rx: -0.1 });
      b.gem('glow', 0.036, 0, 0.335, 0.196, { sy: 1.9, sz: 0.6 });
      if (st.crown) {
        b.torus('gold', 0.225, 0.028, 0, 0.29, 0, { rx: Math.PI / 2, color: 0xe8b050, ts: 20 });
        for (let i = 0; i < 13; i++) {
          const a = (i / 13) * TAU,
            l = i % 2 ? 0.2 : 0.32;
          b.cone('gold', 0.032, l, 4, Math.sin(a) * (0.235 + l * 0.22), 0.32 + l * 0.42, Math.cos(a) * (0.235 + l * 0.22), {
            ry: a,
            rx: 0.42,
            color: 0xffd98c,
          });
        }
      } else
        for (const s of [-1, 1]) {
          const A = (p: [number, number, number], q: [number, number, number], w: number) =>
            b.beam('cloth', p, q, w, w, { color: st.scale > 1.1 ? 0x6a5048 : 0x9a7470 });
          A([s * 0.16, 0.3, 0], [s * 0.3, 0.42, -0.03], 0.05);
          A([s * 0.3, 0.42, -0.03], [s * 0.37, 0.6, 0], 0.04);
          A([s * 0.37, 0.6, 0], [s * 0.35, 0.74, 0.04], 0.026);
          A([s * 0.3, 0.42, -0.03], [s * 0.44, 0.47, 0.04], 0.03);
          A([s * 0.36, 0.55, 0], [s * 0.47, 0.64, -0.02], 0.026);
          A([s * 0.22, 0.36, 0], [s * 0.22, 0.5, 0.03], 0.028);
        }
    });
    for (const s of [-1, 1] as const) {
      const sh: Joint = s < 0 ? 'shR' : 'shL',
        el: Joint = s < 0 ? 'elR' : 'elL',
        th: Joint = s < 0 ? 'thR' : 'thL',
        kn: Joint = s < 0 ? 'knR' : 'knL';
      put(sh, (b) => {
        b.cyl('metal', 0.075, 0.068, 0.3, 8, 0, -0.15, 0, { color: U });
        b.ball('metal', 0.155, s * 0.03, 0.03, 0, { color: P, sy: 0.92, ...S });
        for (let i = 0; i < 3; i++) {
          b.add(
            'metal',
            new THREE.CylinderGeometry(0.135 + i * 0.012, 0.16 + i * 0.004, 0.085, 10),
            s * (0.045 + i * 0.016),
            -0.02 - i * 0.075,
            0,
            { color: i & 1 ? P2 : P, rz: s * 0.2 },
          );
          b.torus(gm, 0.158 + i * 0.006, 0.011, s * (0.05 + i * 0.016), -0.058 - i * 0.075, 0, {
            rx: Math.PI / 2,
            color: T,
            ts: 14,
          });
        }
        for (let i = 0; i < 3; i++)
          b.cone(gm, 0.024, 0.15 - Math.abs(i - 1) * 0.03, 5, s * (0.1 + 0.02 * i), 0.15 - 0.02 * i, (i - 1) * 0.085, {
            rz: -s * 0.5,
            color: T,
          });
      });
      put(el, (b) => {
        b.ball('metal', 0.078, 0, 0, 0, { color: P2, ...S });
        b.cyl('metal', 0.105, 0.075, 0.24, 10, 0, -0.16, 0, { color: P });
        for (const y of [-0.06, -0.255])
          b.cyl(gm, y > -0.1 ? 0.11 : 0.083, y > -0.1 ? 0.107 : 0.08, 0.028, 10, 0, y, 0, { color: T });
        if (s > 0) {
          b.box('metal', 0.1, 0.12, 0.09, 0, -0.35, 0, { color: U });
          for (let i = 0; i < 4; i++) b.box(gm, 0.022, 0.035, 0.025, -0.035 + i * 0.023, -0.335, 0.05, { color: T });
        }
        if (st.shield && s > 0) {
          b.cyl('metal', 0.4, 0.4, 0.06, 8, 0.12, -0.18, 0.08, { rz: Math.PI / 2, color: P2 });
          b.torus('gold', 0.4, 0.03, 0.14, -0.18, 0.08, { ry: Math.PI / 2, color: T, ts: 16 });
          b.gem('glow', 0.12, 0.17, -0.18, 0.08, { sx: 0.5 });
        }
      });
      put(th, (b) => {
        b.cyl('metal', 0.1, 0.085, 0.4, 9, 0, -0.2, 0, { color: U });
        b.ball('metal', 0.115, s * 0.015, -0.13, 0.03, { color: P2, sy: 1.35, sx: 0.9, sz: 0.85, ...S });
      });
      put(kn, (b) => {
        b.ball(gm, 0.098, 0, 0, 0.028, { color: st.crown ? 0xe0a850 : T, ...S });
        b.cyl('metal', 0.092, 0.075, 0.33, 10, 0, -0.2, 0, { color: P });
        for (const y of [-0.09, -0.32]) b.cyl(gm, 0.1, 0.095, 0.028, 10, 0, y, 0, { color: T });
        b.ball(st.crown ? 'gold' : 'metal', 0.105, 0, -0.42, 0.055, { color: st.crown ? 0xd8a048 : P, sy: 0.58, sz: 1.45, ...S });
        b.box('metal', 0.16, 0.035, 0.28, 0, -0.465, 0.05, { color: U });
      });
    }
    put('wrR', (b) => {
      b.box('metal', 0.1, 0.1, 0.11, 0, 0, 0, { color: U });
      for (let i = 0; i < 4; i++) b.box(gm, 0.025, 0.022, 0.03, -0.055, 0, -0.037 + i * 0.025, { color: T });
      // broad cleaver sword along +Y
      const L = 1.18,
        w = 0.085,
        sh = new THREE.Shape([
          new THREE.Vector2(-w, 0),
          new THREE.Vector2(w, 0),
          new THREE.Vector2(w * 1.12, L * 0.86),
          new THREE.Vector2(-w * 0.95, L * 1.12),
        ]),
        g = new THREE.ExtrudeGeometry(sh, {
          depth: 0.03,
          bevelEnabled: true,
          bevelSize: 0.014,
          bevelThickness: 0.012,
          bevelSegments: 1,
        });
      g.translate(0, 0.16, -0.015);
      b.add('metal', g, 0, 0, 0, { color: st.crown ? 0x4a5a9c : 0x7f88b4 });
      for (const z of [-0.031, 0.031]) b.box('glow', 0.024, L * 0.74, 0.004, 0.012, 0.18 + L * 0.42, z);
      b.box(gm, 0.34, 0.075, 0.09, 0, 0.12, 0, { color: st.crown ? 0xf0d9a0 : T });
      b.cyl('cloth', 0.024, 0.024, 0.24, 7, 0, -0.02, 0, { color: 0x3a1c28 });
      b.gem(gm, 0.05, 0, -0.17, 0, { color: T });
    });
    this.swordTip.position.y = 1.35;
    J.wrR.add(this.swordTip);
    this.makeCape(m, C);
    if (st.wings) this.makeWings(m);
    this.root.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) (o as THREE.Mesh).frustumCulled = false;
    });
  }

  private makeCape(m: Mats, color: number) {
    const nx = 8,
      ny = 6,
      g = new THREE.PlaneGeometry(0.62, 1.05, nx, ny);
    g.translate(0, -0.525, 0);
    const p = g.attributes.position as THREE.BufferAttribute,
      c = new THREE.Color(color),
      col = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) {
      const row = Math.floor(i / (nx + 1)),
        f = row / ny;
      p.setX(i, p.getX(i) * (1 + f * 0.55));
      if (row === ny) p.setY(i, p.getY(i) + ((i % (nx + 1)) & 1 ? 0.17 : -0.04));
      const k = 1.15 - f * 0.55 + (i & 1 ? 0.12 : 0);
      col.set([c.r * k, c.g * k, c.b * k], i * 3);
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    this.capeRest = (p.array as Float32Array).slice();
    this.cape = new THREE.Mesh(g, m.cloth);
    this.cape.position.set(0, 0.52, -0.22);
    this.cape.castShadow = true;
    this.j.torso.add(this.cape);
  }
  private makeWings(m: Mats) {
    for (const s of [-1, 1]) {
      const root = new THREE.Group(),
        arm2 = new THREE.Group(),
        feathers: THREE.Group[] = [];
      root.position.set(s * 0.16, 0.45, -0.2);
      this.j.torso.add(root);
      const spine = (n: number, len: number) => {
        const b = new Builder();
        for (let i = 0; i < n; i++) {
          const f = i / n;
          b.box('gold', 0.1 - f * 0.025, len / n + 0.02, 0.09 - f * 0.02, 0, (i + 0.5) * (len / n), 0, {
            color: i & 1 ? 0xc08a48 : 0xecc078,
            rz: 0.12 * (i & 1 ? 1 : -1),
          });
          b.cone('gold', 0.025, 0.12, 4, 0, (i + 0.5) * (len / n), 0.07, { rx: 1.3, color: 0xffdf9c });
        }
        return b.build(m);
      };
      root.add(spine(6, 0.72));
      arm2.position.y = 0.7;
      root.add(arm2);
      arm2.add(spine(6, 0.66));
      for (let i = 0; i < 15; i++) {
        const f = new THREE.Group(),
          b = new Builder(),
          L = 0.62 + Math.sin((i / 14) * Math.PI * 0.75 + 0.3) * 0.62,
          c = [0x3a1a4c, 0x541c50, 0x24303e, 0x6a1f4c][i % 4];
        const g = new THREE.BufferGeometry(),
          w = 0.062;
        g.setAttribute(
          'position',
          new THREE.Float32BufferAttribute(
            [-w * 0.5, 0, 0, w, -L * 0.55, 0.012, 0, -L, 0, -w * 0.5, 0, 0, 0, -L, 0, -w, -L * 0.6, 0.012],
            3,
          ),
        );
        b.add('cloth', g, 0, 0, 0, { color: c });
        b.beam('metal', [0, 0, 0.004], [0, -L * 0.96, 0.004], 0.011, 0.011, { color: 0x2a2038 });
        f.add(b.build(m));
        const on2 = i >= 6;
        f.position.y = on2 ? ((i - 6) / 8) * 0.64 : 0.12 + (i / 6) * 0.6;
        f.position.z = -0.012 - (i % 3) * 0.012;
        (on2 ? arm2 : root).add(f);
        feathers.push(f);
      }
      this.wings.push({ side: s, root, arm2, feathers });
    }
    const h = new Builder();
    h.torus('gold', 0.44, 0.016, 0, 0, 0, { color: 0xffd070, ts: 36 });
    for (let i = 0; i < 20; i++) {
      const a = (i / 20) * TAU;
      h.cone('gold', 0.016, i & 1 ? 0.1 : 0.17, 4, Math.cos(a) * 0.51, Math.sin(a) * 0.51, 0, {
        rz: a - Math.PI / 2,
        color: 0xffd070,
      });
    }
    this.halo = h.build(m, false) as THREE.Group;
    this.halo.position.set(0, 0.26, -0.24);
    this.j.head.add(this.halo);
  }

  kick(x: number, z: number) {
    this.joltV.x += z;
    this.joltV.y += x;
  }

  /** Blends every joint towards the pose; walking is layered on top from real movement. */
  update(dt: number, t: number, pose: Pose, k: number, speed: number, strafe = 0) {
    const J = this.j;
    this.walk += dt * (2.2 + Math.abs(speed) * 1.9) * Math.sign(speed || 1);
    const mv = Math.min(1, Math.hypot(speed, strafe) / 1.8),
      s = Math.sin(this.walk * 2),
      c = Math.cos(this.walk * 2);
    const add: Pose = {
      thR: [s * 0.62 * mv, 0, strafe * 0.12 * c],
      thL: [-s * 0.62 * mv, 0, strafe * 0.12 * c],
      knR: [Math.max(0, c) * 0.85 * mv, 0, 0],
      knL: [Math.max(0, -c) * 0.85 * mv, 0, 0],
      shL: [s * 0.35 * mv, 0, 0],
      shR: [-s * 0.16 * mv, 0, 0],
      torso: [Math.sin(t * 1.7) * 0.018 + mv * 0.05, s * 0.1 * mv, 0],
      hips: [0, -s * 0.09 * mv, c * 0.03 * mv],
      head: [Math.sin(t * 1.7 + 0.6) * 0.02, Math.sin(t * 0.7) * 0.06 - s * 0.05 * mv, 0],
    };
    this.joltV.x += (-this.jolt.x * 190 - this.joltV.x * 15) * dt;
    this.joltV.y += (-this.jolt.y * 190 - this.joltV.y * 15) * dt;
    this.jolt.addScaledVector(this.joltV, dt);
    for (const n of Object.keys(REST) as Joint[]) {
      const tgt = pose[n] ?? REST[n],
        a = add[n],
        cu = this.cur[n];
      for (let i = 0; i < 3; i++) cu[i] = damp(cu[i], tgt[i], k, dt);
      J[n].rotation.set(
        cu[0] + (a ? a[0] : 0) + (n === 'torso' ? this.jolt.x : n === 'head' ? this.jolt.x * 1.4 : 0),
        cu[1] + (a ? a[1] : 0),
        cu[2] + (a ? a[2] : 0) + (n === 'torso' ? this.jolt.y : 0),
        'YXZ',
      );
    }
    this.y = damp(this.y, pose.y ?? 0, k, dt);
    J.hips.position.y = 0.94 + this.y + Math.abs(c) * 0.035 * mv + Math.sin(t * 1.7) * 0.006;
    this.eye.color.copy(this.eyeBase).multiplyScalar(this.eyeK);
    const f = this.u.uFlash.value;
    f.multiplyScalar(Math.exp(-dt * 11));
    // cape swings with movement and turns
    const wp = this.root.position;
    const v = wp.clone().sub(this.last).divideScalar(Math.max(dt, 0.001));
    this.last.copy(wp);
    if (v.length() > 30) v.set(0, 0, 0);
    this.lag.lerp(v, 1 - Math.exp(-6 * dt));
    let dy = this.root.rotation.y - this.lastYaw;
    this.lastYaw = this.root.rotation.y;
    dy = Math.atan2(Math.sin(dy), Math.cos(dy));
    this.yawLag = damp(this.yawLag, dy / Math.max(dt, 0.001), 7, dt);
    const ry = this.root.rotation.y,
      fw = this.lag.x * Math.sin(ry) + this.lag.z * Math.cos(ry),
      sd = this.lag.x * Math.cos(ry) - this.lag.z * Math.sin(ry),
      p = this.cape.geometry.attributes.position as THREE.BufferAttribute,
      R = this.capeRest;
    for (let i = 0; i < p.count; i++) {
      const x = R[i * 3],
        y = R[i * 3 + 1],
        h = -y,
        w = Math.sin(t * 3 + h * 4 + x * 5) * 0.035 * h * (1 + mv);
      p.setXYZ(
        i,
        x - (sd * 0.07 + this.yawLag * 0.05) * h * h + w * 0.5,
        y + Math.abs(fw) * 0.05 * h * h,
        -0.09 * h - Math.max(-0.12, fw * 0.17) * h * h + w - Math.cos(x * 4) * 0.07,
      );
    }
    p.needsUpdate = true;
    this.cape.geometry.computeVertexNormals();
    this.spreadCur = damp(this.spreadCur, this.spread, 6, dt);
    const W = this.spreadCur;
    for (const w of this.wings) {
      const flap = Math.sin(t * 2.1) * 0.05 + (W > 1.05 ? Math.sin(t * 9) * 0.28 : 0);
      w.root.rotation.set(-0.3, -w.side * 0.35, -w.side * (0.42 + W * 0.42 + flap));
      w.arm2.rotation.z = -w.side * (-0.12 + W * 0.42 + flap * 0.6);
      w.feathers.forEach((f, i) => {
        const u = i / 14;
        f.rotation.z =
          w.side * (0.32 + W * 0.42 + flap + W * (u - 0.25) * 1.15 + (i >= 6 ? -0.1 + W * 0.42 : 0)) +
          Math.sin(t * 2.4 + i * 0.6) * 0.03;
        f.rotation.x = 0.1 * Math.sin(t * 2 + i);
      });
    }
    if (this.halo) this.halo.rotation.z = t * 0.35;
  }
}

/** Robed singer that floats and throws notes of cold light. */
export class ChoirRig {
  root = new THREE.Group();
  body = new THREE.Group();
  private hem: THREE.Mesh;
  private rest: Float32Array;
  armL = new THREE.Group();
  armR = new THREE.Group();
  private halo: THREE.Group;
  head = new THREE.Group();
  orb: THREE.Mesh;
  charge = 0;
  u: ActorUniforms = {
    uFlash: { value: new THREE.Color(0, 0, 0) },
    uRim: { value: new THREE.Color(0.08, 0.25, 0.8) },
    uFade: { value: 0 },
  };
  jolt = 0;
  private jv = 0;
  eye: THREE.MeshBasicMaterial;
  constructor(mats: Mats) {
    this.eye = (mats.blueGlow as THREE.MeshBasicMaterial).clone();
    const m: Mats = {
        metal: actorMaterial(mats.metal, this.u),
        gold: actorMaterial(mats.gold, this.u),
        cloth: actorMaterial(mats.cloth, this.u),
        glow: this.eye,
      },
      B = 0x2f55b0,
      D = 0x1a2a66,
      W = 0xb8cdf6;
    this.root.add(this.body);
    const b = new Builder();
    b.add(
      'cloth',
      new THREE.LatheGeometry(
        [
          [0.3, 1.02],
          [0.3, 1.18],
          [0.25, 1.4],
          [0.13, 1.56],
          [0.0, 1.58],
        ].map((p) => new THREE.Vector2(p[0], p[1])),
        12,
      ),
      0,
      0,
      0,
      { color: B },
    );
    b.torus('metal', 0.17, 0.06, 0, 1.52, 0, { rx: Math.PI / 2, color: W, ts: 14 });
    b.torus('gold', 0.305, 0.022, 0, 1.12, 0, { rx: Math.PI / 2, color: 0xd8a858 });
    b.gem('glow', 0.075, 0, 1.32, 0.25, { sy: 1.5 });
    b.box('cloth', 0.2, 0.78, 0.02, 0, 0.75, 0.36, { color: W, rx: -0.13 });
    this.body.add(b.build(m));
    const g = new THREE.CylinderGeometry(0.29, 0.62, 1.05, 18, 6, true);
    g.translate(0, 0.55, 0);
    const p = g.attributes.position as THREE.BufferAttribute,
      c = new Float32Array(p.count * 3),
      A = new THREE.Color(B),
      E = new THREE.Color(D);
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i),
        f = Math.max(0, Math.min(1, (1.07 - y) / 1.05)),
        k = A.clone()
          .lerp(E, f)
          .multiplyScalar(i & 1 ? 1.25 : 0.85);
      c.set([k.r, k.g, k.b], i * 3);
      if (y < 0.1) p.setY(i, i & 1 ? 0.24 : -0.02);
    }
    g.setAttribute('color', new THREE.BufferAttribute(c, 3));
    this.rest = (p.array as Float32Array).slice();
    this.hem = new THREE.Mesh(g, m.cloth);
    this.hem.castShadow = true;
    this.body.add(this.hem);
    const h = new Builder();
    h.add('cloth', new THREE.SphereGeometry(0.2, 12, 9), 0, 0.14, -0.02, { color: B, sy: 1.2, smooth: true });
    h.cone('cloth', 0.13, 0.3, 8, 0, 0.36, -0.1, { rx: -0.5, color: D });
    h.ball('metal', 0.155, 0, 0.12, 0.065, { sy: 1.18, sz: 0.8, color: 0xdfe8ff, smooth: true });
    for (const s of [-1, 1]) h.box('glow', 0.055, 0.02, 0.02, s * 0.058, 0.15, 0.182, { rz: -s * 0.35 });
    h.ball('metal', 0.03, 0, 0.05, 0.178, { color: 0x101430, sy: 1.5, sz: 0.5 });
    this.head.add(h.build(m));
    this.head.position.y = 1.56;
    this.body.add(this.head);
    const r = new Builder();
    r.torus('glow', 0.42, 0.012, 0, 0, 0, { ts: 32 });
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * TAU;
      r.cone('metal', 0.02, i & 1 ? 0.12 : 0.24, 4, Math.cos(a) * 0.52, Math.sin(a) * 0.52, 0, { rz: a - Math.PI / 2, color: W });
    }
    this.halo = r.build(m, false);
    this.halo.position.set(0, 0.16, -0.17);
    this.head.add(this.halo);
    for (const [s, a] of [
      [-1, this.armR],
      [1, this.armL],
    ] as const) {
      const q = new Builder();
      q.cyl('cloth', 0.07, 0.17, 0.52, 9, 0, -0.26, 0, { color: B });
      q.torus('gold', 0.165, 0.016, 0, -0.51, 0, { rx: Math.PI / 2, color: 0xd8a858, ts: 14 });
      q.cyl('metal', 0.035, 0.045, 0.16, 6, 0, -0.56, 0, { color: W });
      for (let i = 0; i < 4; i++) q.box('metal', 0.015, 0.11, 0.018, -0.03 + i * 0.02, -0.68, 0, { color: 0xdfe8ff, rx: 0.2 });
      a.add(q.build(m));
      a.position.set(s * 0.27, 1.42, 0);
      this.body.add(a);
    }
    this.orb = new THREE.Mesh(new THREE.IcosahedronGeometry(0.2, 1), mats.blueGlow);
    this.orb.position.set(0, 1.5, 0.75);
    this.body.add(this.orb);
    this.root.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) (o as THREE.Mesh).frustumCulled = false;
    });
  }
  update(dt: number, t: number, arms: number, lean: number) {
    this.jv += (-this.jolt * 150 - this.jv * 12) * dt;
    this.jolt += this.jv * dt;
    this.u.uFlash.value.multiplyScalar(Math.exp(-dt * 11));
    this.body.position.y = 0.18 + Math.sin(t * 1.6) * 0.09;
    this.body.rotation.x = damp(this.body.rotation.x, lean, 5, dt) + this.jolt * 0.2;
    this.halo.rotation.z = t * 0.5;
    this.head.rotation.set(-0.1 * arms + Math.sin(t * 1.1) * 0.05, Math.sin(t * 0.8) * 0.12, 0);
    for (const [a, s] of [
      [this.armR, -1],
      [this.armL, 1],
    ] as const) {
      a.rotation.x = damp(a.rotation.x, -0.45 - arms * 1.35 + Math.sin(t * 1.5 + s) * 0.06, 8, dt);
      a.rotation.z = damp(a.rotation.z, s * (0.38 + arms * 0.1), 8, dt);
    }
    this.orb.scale.setScalar(Math.max(0.001, this.charge));
    this.orb.rotation.set(t * 3, t * 4, 0);
    const p = this.hem.geometry.attributes.position as THREE.BufferAttribute,
      R = this.rest;
    for (let i = 0; i < p.count; i++) {
      const x = R[i * 3],
        y = R[i * 3 + 1],
        z = R[i * 3 + 2],
        h = Math.max(0, 1.07 - y),
        a = Math.atan2(z, x),
        w = 1 + Math.sin(a * 5 + t * 2.4 + y * 3) * 0.1 * h;
      p.setXYZ(i, x * w, y + Math.sin(a * 3 + t * 2) * 0.03 * h, z * w - lean * h * 0.5);
    }
    p.needsUpdate = true;
    this.hem.geometry.computeVertexNormals();
  }
}

/** The dawn bird that flies over the valley at the end. */
export function phoenix() {
  const g = new THREE.Group(),
    hot = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 1.6, 0.35), side: THREE.DoubleSide }),
    mid = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.1, 1.0, 0.18), side: THREE.DoubleSide }),
    red = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.8, 0.42, 0.12), side: THREE.DoubleSide }),
    m: Mats = { hot, mid, red };
  const b = new Builder();
  b.ball('hot', 0.5, 0, 0, 0, { sz: 2.2, sy: 0.8, smooth: true });
  b.ball('hot', 0.3, 0, 0.32, 1.25, { smooth: true });
  b.cone('mid', 0.1, 0.5, 5, 0, 0.3, 1.7, { rx: Math.PI / 2 });
  for (let i = 0; i < 3; i++) b.cone('mid', 0.05, 0.5, 4, 0, 0.62, 1.05 - i * 0.13, { rx: -0.6 - i * 0.2 });
  for (let i = -3; i <= 3; i++)
    b.add(i % 2 ? 'mid' : 'red', new THREE.ConeGeometry(0.13, 2.6 - Math.abs(i) * 0.25, 4), i * 0.16, 0, -2.1, {
      rx: -Math.PI / 2,
      ry: 0,
      rz: 0,
      sy: 1,
    });
  g.add(b.build(m, false));
  const wings: { s: number; a: THREE.Group; b: THREE.Group }[] = [];
  for (const s of [-1, 1]) {
    const A = new THREE.Group(),
      B = new THREE.Group();
    const F = (n: number, len: number, L0: number, L1: number) => {
      const w = new Builder();
      for (let i = 0; i < n; i++) {
        const f = i / (n - 1),
          L = L0 + (L1 - L0) * f;
        w.add(f > 0.6 ? 'mid' : 'hot', new THREE.ConeGeometry(0.15, L, 4), s * len * f, 0, -L / 2 + 0.3, {
          rx: -Math.PI / 2,
          sz: 0.3,
        });
        w.add('red', new THREE.ConeGeometry(0.1, L * 0.5, 4), s * len * f, -0.03, -L * 0.8, { rx: -Math.PI / 2, sz: 0.3 });
      }
      w.beam('hot', [0, 0, 0.3], [s * len, 0, 0.3], 0.18, 0.22);
      return w.build(m, false);
    };
    A.add(F(7, 1.8, 1.4, 2.0));
    B.add(F(9, 2.4, 2.0, 1.1));
    B.position.x = s * 1.8;
    A.position.x = s * 0.3;
    A.add(B);
    g.add(A);
    wings.push({ s, a: A, b: B });
  }
  return {
    group: g,
    update(t: number) {
      const f = Math.sin(t * 4.2);
      for (const w of wings) {
        w.a.rotation.z = w.s * (0.25 + f * 0.6);
        w.b.rotation.z = w.s * (0.1 + Math.sin(t * 4.2 - 0.9) * 0.55);
      }
      g.position.y += 0;
    },
  };
}
