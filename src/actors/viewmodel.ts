import * as THREE from 'three';
import { Builder } from '../gfx/builder';
import type { Mats } from '../gfx/materials';
import type { Sword } from '../game/gear';
import { flameMaterial } from '../gfx/fx';
import { damp, easeInOut, clamp, lerp, TAU } from '../core/util';

type Key = [t: number, x: number, y: number, z: number, rx: number, ry: number, rz: number];
const REST: Key = [0, 0.6, -0.27, -1.18, -0.06, -0.12, 0.02];
/** Each swing: wind up, cut across the view with the edge leading, follow through, return. */
const SWINGS: { keys: Key[]; dur: number; hit: number; side: number }[] = [
  {
    dur: 0.52,
    hit: 0.17,
    side: -1,
    keys: [
      REST,
      [0.09, 0.78, -0.08, -1.0, 0.25, -0.5, -0.75],
      [0.17, 0.34, -0.12, -1.08, -1.0, 0.1, 0.5],
      [0.25, -0.26, -0.34, -1.0, -1.35, 0.5, 1.5],
      [0.35, -0.32, -0.44, -0.98, -1.2, 0.6, 1.6],
      [0.52, ...REST.slice(1)] as Key,
    ],
  },
  {
    dur: 0.52,
    hit: 0.17,
    side: 1,
    keys: [
      REST,
      [0.09, -0.2, -0.2, -0.95, -0.4, 0.5, 1.45],
      [0.17, 0.22, -0.16, -1.08, -1.1, 0.1, 0.1],
      [0.25, 0.74, -0.3, -1.0, -1.2, -0.6, -0.95],
      [0.35, 0.8, -0.38, -1.0, -1.0, -0.6, -0.9],
      [0.52, ...REST.slice(1)] as Key,
    ],
  },
  {
    dur: 0.72,
    hit: 0.27,
    side: 0,
    keys: [
      REST,
      [0.17, 0.36, 0.12, -0.92, 0.75, 0.0, 0.16],
      [0.24, 0.24, 0.06, -1.05, -0.35, 0.05, 0.12],
      [0.31, 0.14, -0.42, -1.12, -1.75, 0.1, 0.1],
      [0.46, 0.15, -0.48, -1.08, -1.8, 0.1, 0.1],
      [0.72, ...REST.slice(1)] as Key,
    ],
  },
];

/** Colours and proportions of a blade; the movements are shared. */
interface Blade {
  /** Width and length as a multiple of the first sword. */
  w: number;
  l: number;
  light: number;
  dark: number;
  edge: number;
  edge2: number;
  gold: number;
  gold2: number;
  gem: number;
  hot: [number, number, number];
  dots: string;
  trail: [number, number, number];
}
const BLADES: Record<Sword, Blade> = {
  dawn: {
    w: 1,
    l: 1,
    light: 0x5468a4,
    dark: 0x36457c,
    edge: 0xb8c6ea,
    edge2: 0x8898c8,
    gold: 0xd89a4c,
    gold2: 0xb87a3c,
    gem: 0x1aa0a8,
    hot: [1.2, 1.9, 1.9],
    dots: 'goldGlow',
    trail: [0.55, 0.75, 1.2],
  },
  thorn: {
    w: 0.58,
    l: 1.1,
    light: 0x4f8a68,
    dark: 0x2c5a48,
    edge: 0xcdf0d0,
    edge2: 0x8cc0a0,
    gold: 0xb8b8c8,
    gold2: 0x7a7a94,
    gem: 0x4ab04a,
    hot: [1.1, 2, 0.8],
    dots: 'teal',
    trail: [0.45, 1.15, 0.7],
  },
  breaker: {
    w: 1.62,
    l: 1.02,
    light: 0x7a5436,
    dark: 0x4c3028,
    edge: 0xf0d098,
    edge2: 0xc09050,
    gold: 0x4a4a78,
    gold2: 0x2c2c54,
    gem: 0x5a78e0,
    hot: [0.9, 1.3, 2.2],
    dots: 'blueGlow',
    trail: [1.1, 0.8, 0.35],
  },
  ember: {
    w: 1.1,
    l: 0.9,
    light: 0x3a2430,
    dark: 0x22141e,
    edge: 0xff9a50,
    edge2: 0xc85a30,
    gold: 0xa05038,
    gold2: 0x6a2c28,
    gem: 0xd84a1a,
    hot: [2.4, 1.1, 0.4],
    dots: 'red',
    trail: [1.5, 0.5, 0.15],
  },
};

export class ViewModel {
  scene = new THREE.Scene();
  cam = new THREE.PerspectiveCamera(50, 16 / 9, 0.05, 20);
  private sword = new THREE.Group();
  private hand = new THREE.Group();
  private arm = new THREE.Group();
  private orb = new THREE.Group();
  private orbRings: THREE.Object3D[] = [];
  private core: THREE.Mesh;
  private flame: THREE.Mesh;
  private light = new THREE.PointLight(0xff8030, 2.4, 4, 1.4);
  private hemi = new THREE.HemisphereLight(0xb0a8ff, 0x503050, 1.5);
  private key = new THREE.DirectionalLight(0xe0e4ff, 2.2);
  swing = -1;
  private swingT = 0;
  private cast = 0;
  private castT = 9;
  orbSize = 1;
  private sway = new THREE.Vector2();
  private bob = 0;
  dashT = 0;
  private riposte = 0;
  private trail: THREE.Mesh;
  private trailPts: THREE.Vector3[][] = [];
  private fingers: THREE.Group[] = [];

  /** Speed of the cuts, set by the blade in the hand. */
  rate = 1;
  private blade = BLADES.dawn;

  constructor(private mats: Mats) {
    this.scene.add(this.hemi, this.key, this.cam);
    this.key.position.set(0.6, 1.6, 1.4);
    this.buildSword(mats);
    this.buildArm(mats);
    this.buildHand(mats);
    const om = {
      glow: new THREE.MeshBasicMaterial({ color: new THREE.Color(1.5, 0.42, 0.05) }),
      hot: new THREE.MeshBasicMaterial({ color: new THREE.Color(1.75, 1.05, 0.06) }),
    };
    this.core = new THREE.Mesh(new THREE.IcosahedronGeometry(0.062, 1), om.hot);
    this.core.scale.set(0.9, 1.15, 0.9);
    this.orb.add(this.core);
    for (let k = 0; k < 2; k++) {
      const b = new Builder(),
        r = k ? 0.1 : 0.115;
      b.torus('glow', r, 0.0042, 0, 0, 0, { ts: 36 });
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * TAU;
        if (i % 2)
          b.cone('glow', 0.008, 0.05, 4, Math.cos(a) * (r + 0.026), Math.sin(a) * (r + 0.026), 0, { rz: a - Math.PI / 2 });
        else b.box('glow', 0.02, 0.018, 0.014, Math.cos(a) * (r + 0.006), Math.sin(a) * (r + 0.006), 0, { rz: a });
      }
      const g = b.build(om, false);
      this.orbRings.push(g);
      this.orb.add(g);
    }
    this.flame = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.36), flameMaterial(0.3));
    this.flame.position.set(0, 0.03, -0.02);
    (this.flame.material as THREE.ShaderMaterial).depthTest = false;
    this.flame.renderOrder = -1;
    this.orb.add(this.flame);
    this.scene.add(this.orb, this.light);
    const tg = new THREE.BufferGeometry();
    tg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(14 * 2 * 3), 3));
    const al = new Float32Array(28);
    for (let i = 0; i < 28; i++) al[i] = (1 - Math.floor(i / 2) / 13) * (i & 1 ? 1 : 0.05);
    tg.setAttribute('a', new THREE.BufferAttribute(al, 1));
    const ix: number[] = [];
    for (let i = 0; i < 13; i++) ix.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    tg.setIndex(ix);
    this.trail = new THREE.Mesh(
      tg,
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        uniforms: { k: { value: 0 }, c: { value: new THREE.Color(0.55, 0.75, 1.2) } },
        vertexShader:
          'attribute float a; varying float vA; void main(){ vA=a; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
        fragmentShader: 'varying float vA; uniform float k; uniform vec3 c; void main(){ gl_FragColor = vec4(c*vA*vA*k, 1.); }',
      }),
    );
    this.trail.frustumCulled = false;
    this.scene.add(this.trail);
  }

  /** Swaps the sword in the hand. */
  wield(s: Sword) {
    if (this.blade === BLADES[s]) return;
    this.blade = BLADES[s];
    for (const o of [...this.sword.children]) {
      o.traverse((x) => (x as THREE.Mesh).geometry?.dispose());
      o.removeFromParent();
    }
    this.buildSword(this.mats);
  }
  private buildSword(mats: Mats) {
    const b = new Builder(),
      K = this.blade;
    // diamond section blade with bright bevels
    const pr = (
        [
          [0, 0.075],
          [0.06, 0.066],
          [0.62, 0.052],
          [0.74, 0.05],
          [0.9, 0],
        ] as const
      ).map(([y, w]) => [y * K.l, w * K.w]),
      tri: number[] = [],
      col: THREE.Color[] = [];
    const C = {
      a: new THREE.Color(K.light),
      b: new THREE.Color(K.dark),
      e: new THREE.Color(K.edge),
      e2: new THREE.Color(K.edge2),
    };
    const quad = (p: number[][], c: THREE.Color) => {
      for (const i of [0, 1, 2, 0, 2, 3]) {
        tri.push(...p[i]);
        col.push(c);
      }
    };
    for (let i = 0; i < pr.length - 1; i++) {
      const [y0, w0] = pr[i],
        [y1, w1] = pr[i + 1],
        f = 0.7,
        d0 = 0.017 * Math.min(1, w0 / 0.05),
        d1 = 0.017 * Math.min(1, w1 / 0.05);
      for (const zs of [1, -1])
        for (const s of [-1, 1]) {
          const flip = zs * s > 0,
            o = (q: number[][]) => (flip ? q : [q[1], q[0], q[3], q[2]]);
          quad(
            o([
              [0, y0, zs * d0],
              [s * w0 * f, y0, zs * d0 * 0.62],
              [s * w1 * f, y1, zs * d1 * 0.62],
              [0, y1, zs * d1],
            ]),
            s > 0 ? C.a : C.b,
          );
          quad(
            o([
              [s * w0 * f, y0, zs * d0 * 0.62],
              [s * w0, y0, 0],
              [s * w1, y1, 0],
              [s * w1 * f, y1, zs * d1 * 0.62],
            ]),
            s > 0 ? C.e : C.e2,
          );
        }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(tri, 3));
    let ci = 0;
    b.add('metal', g, 0, 0.1, 0, { color: () => col[ci++] });
    for (let i = 0; i < 8; i++) b.gem(K.dots, 0.0075, 0, 0.27 + i * 0.056 * K.l, 0.0185, { sz: 0.4 });
    for (const s of [-1, 1]) {
      b.beam('gold', [s * 0.012, 0.13, 0.02], [s * 0.027, 0.33, 0.017], 0.005, 0.004, { color: 0xf0b050 });
      b.beam('gold', [s * 0.05, 0.13, 0.012], [s * 0.027, 0.33, 0.017], 0.005, 0.004, { color: 0xf0b050 });
    }
    const G = K.gold,
      G2 = K.gold2;
    for (const s of [-1, 1]) {
      const pts: [number, number, number][] = [
        [0.03, 0.075, 0],
        [0.11, 0.1, 0],
        [0.2, 0.072, 0],
        [0.265, 0.05, 0],
      ];
      for (let i = 0; i < 3; i++) {
        const w = 0.044 - i * 0.008;
        b.beam('gold', [s * pts[i][0], pts[i][1], 0], [s * (pts[i + 1][0] + 0.004), pts[i + 1][1], 0], w, 0.036, {
          color: i & 1 ? G : G2,
        });
        b.beam('gold', [s * pts[i][0], pts[i][1] - 0.012, 0.02], [s * pts[i + 1][0], pts[i + 1][1] - 0.012, 0.02], 0.008, 0.008, {
          color: 0xffd890,
        });
      }
      b.ball('gold', 0.027, s * 0.275, 0.047, 0, { color: G, smooth: true });
      b.cone('gold', 0.018, 0.13, 4, s * 0.085, 0.155, 0.005, { rz: -s * 0.72, color: 0xf0b860 });
      b.cone('gold', 0.016, 0.09, 4, s * 0.075, 0.03, 0.005, { rz: -s * 2.3, color: 0xf0b860 });
    }
    b.box('gold', 0.105, 0.105, 0.05, 0, 0.09, 0, { rz: Math.PI / 4, color: G });
    b.box('metal', 0.082, 0.082, 0.056, 0, 0.09, 0, { rz: Math.PI / 4, color: 0x24305c });
    b.ball('gem', 0.034, 0, 0.09, 0.02, { smooth: true, ws: 14, hs: 10 });
    b.gem('gemhot', 0.012, 0, 0.092, 0.051, { sy: 1.6 });
    b.cyl('wood', 0.02, 0.022, 0.2, 8, 0, -0.03, 0, { color: 0x3a2030 });
    b.ball('gold', 0.032, 0, -0.15, 0, { color: G, smooth: true });
    // fist and forearm
    b.box('cloth', 0.085, 0.1, 0.09, 0, -0.02, 0.012, { color: 0x3a1822 });
    for (let i = 0; i < 4; i++) {
      b.box('cloth', 0.036, 0.021, 0.05, -0.034, 0.018 - i * 0.025, 0.05, { color: 0x4a1c28, ry: 0.3 });
      b.box('metal', 0.02, 0.018, 0.012, -0.046, 0.018 - i * 0.025, 0.068, { color: 0x8a90b0 });
    }
    const gem = new THREE.MeshStandardMaterial({
      vertexColors: true,
      color: K.gem,
      roughness: 0.12,
      metalness: 0.3,
      emissive: new THREE.Color(K.gem).multiplyScalar(0.55),
      emissiveIntensity: 0.9,
      envMap: (mats.metal as THREE.MeshStandardMaterial).envMap,
    });
    this.sword.add(b.build({ ...mats, gem, gemhot: new THREE.MeshBasicMaterial({ color: new THREE.Color(...K.hot) }) }, false));
    this.scene.add(this.sword);
    this.sword.scale.setScalar(0.76);
  }
  /** The forearm is its own part, so it always runs from the grip back to the shoulder. */
  private buildArm(mats: Mats) {
    const c = new Builder(),
      G = 0xd89a4c,
      G2 = 0xb87a3c;
    c.cyl('cloth', 0.036, 0.047, 0.36, 10, 0, 0, 0.24, { rx: Math.PI / 2, color: 0x27406a, smooth: true });
    for (const [z, r] of [
      [0.075, 0.041],
      [0.17, 0.044],
      [0.27, 0.048],
      [0.38, 0.052],
    ])
      c.cyl('gold', r, r, 0.018, 10, 0, 0, z, { rx: Math.PI / 2, color: G });
    for (let i = 0; i < 4; i++) {
      const a = i * 1.57 + 0.6;
      c.beam(
        'gold',
        [Math.cos(a) * 0.038, Math.sin(a) * 0.038, 0.07],
        [Math.cos(a) * 0.05, Math.sin(a) * 0.05, 0.4],
        0.008,
        0.008,
        { color: G2 },
      );
    }
    c.cyl('cloth', 0.06, 0.05, 0.5, 10, 0, 0, 0.64, { rx: -Math.PI / 2, color: 0x6a1c26, smooth: true });
    this.arm.add(c.build(mats, false));
    this.scene.add(this.arm);
  }

  private buildHand(mats: Mats) {
    const b = new Builder(),
      RED = 0x8a2226,
      DARK = 0x451620;
    // open palm facing the orb, cuff and bracer below
    b.ball('cloth', 0.075, 0, 0, 0, { sx: 1.05, sy: 0.72, sz: 0.9, color: RED, smooth: true, ws: 12, hs: 9 });
    b.cone('cloth', 0.09, 0.14, 7, -0.02, -0.06, 0.05, { rx: 2.4, color: 0xa02c2c });
    b.cyl('cloth', 0.068, 0.085, 0.09, 9, -0.02, -0.085, 0.075, { rx: 0.75, color: 0x9a8876 });
    b.at(
      -0.03,
      -0.14,
      0.13,
      0.25,
      () => {
        b.cyl('cloth', 0.06, 0.078, 0.34, 10, 0, -0.14, 0, { color: 0x27406a, smooth: true });
        for (const y of [0, -0.09, -0.18, -0.27])
          b.cyl('gold', 0.066 - y * 0.05, 0.068 - y * 0.05, 0.024, 10, 0, y, 0, { color: 0xd89a4c });
        for (let i = 0; i < 5; i++) {
          const a = i * 1.26;
          b.beam(
            'gold',
            [Math.cos(a) * 0.064, 0, Math.sin(a) * 0.064],
            [Math.cos(a) * 0.08, -0.29, Math.sin(a) * 0.08],
            0.01,
            0.01,
            { color: 0xb87a3c },
          );
        }
      },
      0.85,
    );
    this.hand.add(b.build(mats, false));
    for (let i = 0; i < 5; i++) {
      const f = new THREE.Group(),
        th = i === 4,
        c = new Builder(),
        k = [0.92, 1.06, 1.0, 0.84, 0.85][i];
      c.box('metal', 0.036, 0.022, 0.036, 0, 0.012, 0, { color: 0xaab0cc });
      c.cyl('cloth', 0.0165, 0.019, 0.045 * k, 8, 0, 0.04, 0, { color: DARK, smooth: true });
      c.cyl('gold', 0.0195, 0.0195, 0.011, 8, 0, 0.066 * k, 0, { color: 0xc8743c });
      const tip = new Builder();
      tip.cyl('cloth', 0.0155, 0.0165, 0.034, 8, 0, 0.016, 0, { color: DARK, smooth: true });
      tip.ball('cloth', 0.0175, 0, 0.038 * k, 0, { color: 0x34101a, smooth: true, sy: 1.25 });
      const t = tip.build(mats, false);
      t.position.y = 0.071 * k;
      t.rotation.x = 0.35;
      f.add(c.build(mats, false), t);
      f.userData.tip = t;
      if (th) {
        f.position.set(0.078, 0.008, 0.02);
        f.rotation.set(0.2, 0, -0.75);
      } else {
        f.position.set(-0.058 + i * 0.038, 0.042 - Math.abs(i - 1.3) * 0.006, -0.018);
        f.rotation.set(-0.05, 0, 0.16 - i * 0.1);
      }
      f.userData.base = f.rotation.clone();
      this.fingers.push(f);
      this.hand.add(f);
    }
    this.scene.add(this.hand);
  }

  start(i: number) {
    this.swing = i;
    this.swingT = 0;
    this.trailPts.length = 0;
    return SWINGS[i];
  }
  static info(i: number) {
    return SWINGS[i];
  }
  castNow() {
    this.castT = 0;
  }
  parry() {
    this.riposte = 1;
  }
  setLight(warm: number, sky: THREE.Color, inten: number) {
    this.hemi.color.copy(sky);
    this.hemi.intensity = inten;
    void warm;
  }

  update(dt: number, t: number, s: { speed: number; run: boolean; dx: number; dy: number; ground: boolean; ready: number }) {
    const E = (k: Key[], tt: number) => {
      let i = 0;
      while (i < k.length - 2 && tt > k[i + 1][0]) i++;
      const a = k[i],
        b = k[i + 1],
        u = easeInOut(clamp((tt - a[0]) / (b[0] - a[0])));
      return a.map((v, j) => lerp(v, b[j], u)) as Key;
    };
    let p: Key = REST;
    if (this.swing >= 0) {
      this.swingT += dt * this.rate;
      const w = SWINGS[this.swing];
      if (this.swingT >= w.dur) this.swing = -1;
      else p = E(w.keys, this.swingT);
    }
    this.sway.x = damp(this.sway.x, clamp(-s.dx * 0.0009, -0.06, 0.06), 9, dt);
    this.sway.y = damp(this.sway.y, clamp(s.dy * 0.0009, -0.05, 0.05), 9, dt);
    this.bob += dt * (s.speed > 0.4 ? (s.run ? 11.5 : 8.2) : 0);
    const ba = clamp(s.speed / 6) * (s.run ? 1.5 : 1),
      bx = Math.sin(this.bob * 0.5) * 0.013 * ba,
      by = -Math.abs(Math.cos(this.bob * 0.5)) * 0.016 * ba + Math.sin(t * 1.5) * 0.003;
    this.dashT = Math.max(0, this.dashT - dt);
    const dk = clamp(this.dashT / 0.25);
    const calm = this.swing >= 0 ? 0.25 : 1;
    this.sword.position.set(p[1] + (bx + this.sway.x) * calm, p[2] + (by + this.sway.y) * calm - dk * 0.05, p[3] + dk * 0.08);
    this.sword.rotation.set(
      p[4] + this.sway.y * 1.5 + dk * 0.25,
      p[5] + this.sway.x * 2,
      p[6] - this.sway.x * 1.4 - dk * 0.25,
      'YXZ',
    );
    this.riposte = damp(this.riposte, 0, 5, dt);
    // left hand and orb
    this.castT += dt;
    const ct = this.castT,
      thrust = ct < 0.09 ? easeInOut(ct / 0.09) : ct < 0.2 ? 1 : 1 - easeInOut(clamp((ct - 0.2) / 0.32));
    this.cast = thrust;
    const hx = -0.565 - bx + this.sway.x + thrust * 0.19,
      hy = -0.36 + by * 1.2 + this.sway.y + thrust * 0.12 - dk * 0.06,
      hz = -1.14 - thrust * 0.2;
    this.hand.position.set(hx, hy, hz);
    this.hand.rotation.set(-0.28 - thrust * 0.42, 0.32 - thrust * 0.2, -0.1 + thrust * 0.15);
    this.fingers.forEach((f, i) => {
      const b = f.userData.base as THREE.Euler,
        w = Math.sin(t * 1.4 + i * 0.8) * 0.05;
      f.rotation.set(b.x + w - thrust * 0.25 + (1 - this.orbSize) * 0.4, b.y, b.z * (1 + thrust * 0.8));
      (f.userData.tip as THREE.Object3D).rotation.x = 0.35 + w - thrust * 0.4 + (1 - this.orbSize) * 0.5;
    });
    this.orbSize = damp(this.orbSize, s.ready >= 1 ? 1 : 0.05 + s.ready * 0.62, 14, dt);
    const o = this.orbSize * 0.9 * (1 + Math.sin(t * 5) * 0.03);
    this.orb.position.set(hx - thrust * 0.05 - 0.005, hy + 0.235 + Math.sin(t * 1.8) * 0.006, hz - 0.02);
    this.orb.scale.setScalar(Math.max(0.02, o));
    this.orbRings[0].rotation.set(t * 0.9, t * 1.3, 0);
    this.orbRings[1].rotation.set(1.2 - t * 1.1, 0.4, t * 0.8);
    this.core.rotation.y = t * 2;
    this.light.position.copy(this.orb.position).add(new THREE.Vector3(0.03, 0, 0.16));
    this.light.intensity = (1.0 + Math.sin(t * 13) * 0.12) * this.orbSize * 0.62;
    this.sword.updateMatrixWorld();
    this.arm.position.set(0, -0.035, 0.01).applyMatrix4(this.sword.matrixWorld);
    this.arm.lookAt(0.46, -0.72, -0.12);
    // ribbon behind the blade
    const tip = new THREE.Vector3(0, 0.1 + 0.88 * this.blade.l, 0).applyMatrix4(this.sword.matrixWorld),
      mid = new THREE.Vector3(0, 0.42, 0).applyMatrix4(this.sword.matrixWorld);
    this.trailPts.unshift([mid, tip]);
    if (this.trailPts.length > 14) this.trailPts.pop();
    const a = this.trail.geometry.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < 14; i++) {
      const q = this.trailPts[Math.min(i, this.trailPts.length - 1)];
      a.setXYZ(i * 2, q[0].x, q[0].y, q[0].z);
      a.setXYZ(i * 2 + 1, q[1].x, q[1].y, q[1].z);
    }
    a.needsUpdate = true;
    const inCut = this.swing >= 0 && this.swingT > 0.06 && this.swingT < SWINGS[this.swing].hit + 0.16;
    const m = this.trail.material as THREE.ShaderMaterial;
    m.uniforms.k.value = damp(m.uniforms.k.value, inCut ? 0.42 : 0, inCut ? 30 : 12, dt);
    const [cr, cg, cb] = this.blade.trail;
    m.uniforms.c.value.setRGB(cr + this.riposte * 1.2, cg + this.riposte * 0.4, Math.max(0.2, cb - this.riposte * 0.7));
  }
  orbNdc() {
    return new THREE.Vector3().copy(this.orb.position).project(this.cam);
  }
}
