import * as THREE from 'three';
import { Builder } from '../gfx/builder';
import { ActorUniforms, actorMaterial, Mats } from '../gfx/materials';
import { angleDelta, clamp, damp, TAU } from '../core/util';
import type { World } from '../world/world';

export type FolkId = 'tobias' | 'hana' | 'borek' | 'marta' | 'vitek' | 'lucie' | 'pilgrim';
interface Look {
  /** Height as a share of a grown person. */
  size: number;
  coat: number;
  under: number;
  trim: number;
  skin: number;
  hair: number;
  head: 'cap' | 'scarf' | 'bald' | 'bun' | 'mop' | 'veil' | 'hood';
  beard?: boolean;
  apron?: number;
  belly?: number;
  hold?: 'pole' | 'hammer' | 'stick' | 'basket' | 'staff';
  ghost?: boolean;
  pitch: number;
}
const LOOKS: Record<FolkId, Look> = {
  tobias: {
    size: 1,
    coat: 0x2f4a78,
    under: 0x5a3a34,
    trim: 0xd8a050,
    skin: 0xd9a27c,
    hair: 0x8c8390,
    head: 'cap',
    hold: 'pole',
    pitch: 170,
  },
  hana: {
    size: 0.96,
    coat: 0x9a3a34,
    under: 0xd8c8a8,
    trim: 0xe8c070,
    skin: 0xe2ae88,
    hair: 0x7a3a20,
    head: 'scarf',
    apron: 0xe6d8bc,
    hold: 'basket',
    pitch: 265,
  },
  borek: {
    size: 1.08,
    coat: 0x4c4248,
    under: 0x3a3a52,
    trim: 0xb87a40,
    skin: 0xc98a64,
    hair: 0x2c1c1c,
    head: 'bald',
    beard: true,
    apron: 0x6a3a26,
    belly: 1.18,
    hold: 'hammer',
    pitch: 125,
  },
  marta: {
    size: 0.86,
    coat: 0x54407c,
    under: 0x8a7aa0,
    trim: 0xd8b070,
    skin: 0xdcae92,
    hair: 0xd8d4dc,
    head: 'bun',
    hold: 'stick',
    pitch: 235,
  },
  vitek: { size: 0.64, coat: 0x3f7a58, under: 0x7a4a34, trim: 0xe8b850, skin: 0xe6b490, hair: 0xb8742c, head: 'mop', pitch: 370 },
  lucie: {
    size: 0.98,
    coat: 0x4a78c8,
    under: 0x2a4a98,
    trim: 0xb8d0ff,
    skin: 0xcfe0ff,
    hair: 0x3a60b0,
    head: 'veil',
    ghost: true,
    pitch: 310,
  },
  pilgrim: {
    size: 1,
    coat: 0x4a3434,
    under: 0x6a5048,
    trim: 0xc88a48,
    skin: 0xc89878,
    hair: 0xb8b0b0,
    head: 'hood',
    beard: true,
    hold: 'staff',
    pitch: 145,
  },
};

/** A person of the valley: stands at their place, turns to the wayfarer and talks with the hands. */
export class Folk {
  root = new THREE.Group();
  private body = new THREE.Group();
  private head = new THREE.Group();
  private armL = new THREE.Group();
  private armR = new THREE.Group();
  private mark: THREE.Mesh;
  private yaw: number;
  private look = 0;
  private nod = 0;
  private hands = 0;
  talking = false;
  /** The mark above the head: something new to say. */
  news = true;
  cheer = false;
  pitch: number;
  ghost: boolean;
  constructor(
    mats: Mats,
    world: World,
    public id: FolkId,
    public p: THREE.Vector3,
    private home: number,
  ) {
    const L = LOOKS[id];
    this.yaw = home;
    this.pitch = L.pitch;
    this.ghost = !!L.ghost;
    const u: ActorUniforms = {
      uFlash: { value: new THREE.Color(0, 0, 0) },
      uRim: { value: L.ghost ? new THREE.Color(0.3, 0.7, 1.8) : new THREE.Color(0.26, 0.15, 0.12) },
      uFade: { value: 0 },
    };
    const soft = (m: THREE.Material) => {
      const a = actorMaterial(m, u) as THREE.MeshStandardMaterial;
      if (L.ghost) {
        a.transparent = true;
        a.opacity = 0.62;
        a.emissive = new THREE.Color(0x183c80);
      }
      return a;
    };
    const m: Mats = { ...mats, cloth: soft(mats.cloth), gold: soft(mats.gold), wood: soft(mats.wood), metal: soft(mats.metal) },
      S = { smooth: true };
    this.build(L, m, S);
    this.root.add(this.body);
    this.root.scale.setScalar(L.size);
    this.root.position.copy(p);
    this.mark = new THREE.Mesh(new THREE.OctahedronGeometry(0.09), mats.goldGlow);
    this.mark.scale.y = 1.7;
    this.root.add(this.mark);
    world.scene.add(this.root);
    world.circle(p.x, p.z, 0.42);
  }
  private build(L: Look, m: Mats, S: { smooth: boolean }) {
    const fat = L.belly ?? 1,
      b = new Builder(),
      lathe = (pts: [number, number][], color: number, sz = 0.8) =>
        b.add(
          'cloth',
          new THREE.LatheGeometry(
            pts.map((q) => new THREE.Vector2(q[0], q[1])),
            12,
          ),
          0,
          0,
          0,
          { color, sz },
        );
    // boots, skirt of the coat, chest
    if (!L.ghost)
      for (const s of [-1, 1]) {
        b.cyl('cloth', 0.085, 0.09, 0.5, 8, s * 0.13, 0.27, 0, { color: 0x34222a });
        b.ball('cloth', 0.1, s * 0.13, 0.07, 0.06, { color: 0x2a1a22, sy: 0.7, sz: 1.6, ...S });
      }
    lathe(
      [
        [L.ghost ? 0.5 : 0.36, L.ghost ? 0.06 : 0.3],
        [0.33, 0.5],
        [0.26 * fat, 0.86],
        [0.225 * fat, 0.98],
      ],
      L.under,
    );
    lathe(
      [
        [0.35 * fat, 0.62],
        [0.27 * fat, 0.92],
        [0.262 * fat, 1.02],
        [0.29 * fat, 1.2],
        [0.27, 1.38],
        [0.16, 1.47],
        [0.09, 1.5],
      ],
      L.coat,
    );
    b.torus('gold', 0.268 * fat, 0.022, 0, 0.97, 0, { rx: Math.PI / 2, sy: 0.8, color: L.trim, ts: 18 });
    b.torus('cloth', 0.13, 0.05, 0, 1.47, 0, { rx: Math.PI / 2, color: L.trim, ts: 12 });
    b.box('cloth', 0.05, 0.42, 0.02, 0, 1.2, 0.235 * fat, { color: L.trim, rx: 0.06 });
    if (L.apron) b.box('cloth', 0.36, 0.72, 0.03, 0, 0.78, 0.27 * fat, { color: L.apron, rx: -0.12 });
    this.body.add(b.build(m));
    this.buildHead(L, m, S);
    for (const [s, a] of [
      [-1, this.armR],
      [1, this.armL],
    ] as const) {
      const q = new Builder();
      q.ball('cloth', 0.1, 0, 0, 0, { color: L.coat, ...S });
      q.cyl('cloth', 0.085, 0.07, 0.3, 8, 0, -0.16, 0, { color: L.coat });
      q.at(
        0,
        -0.32,
        0,
        0,
        () => {
          q.cyl('cloth', 0.07, 0.085, 0.27, 8, 0, -0.13, 0, { color: L.coat });
          q.torus('cloth', 0.08, 0.02, 0, -0.26, 0, { rx: Math.PI / 2, color: L.trim, ts: 10 });
          q.ball('cloth', 0.062, 0, -0.32, 0, { color: L.skin, sy: 1.25, ...S });
          if (s < 0) this.tool(q, L);
        },
        -0.75,
      );
      a.add(q.build(m));
      a.position.set(s * 0.29 * Math.min(fat, 1.1), 1.36, 0);
      this.body.add(a);
    }
  }
  /** What the right hand holds; the hand points forward along -Y of the forearm. */
  private tool(q: Builder, L: Look) {
    const up = 0.75 + 0.2;
    q.at(
      0,
      -0.33,
      0.02,
      0,
      () => {
        if (L.hold === 'pole' || L.hold === 'staff') {
          q.cyl('wood', 0.022, 0.026, 2.3, 6, 0, 0.2, 0, { color: 0x5a3428 });
          if (L.hold === 'pole') {
            q.torus('gold', 0.09, 0.016, 0, 1.42, 0, { color: 0xc89050, ts: 12 });
            q.cone('gold', 0.03, 0.14, 5, 0, 1.56, 0, { color: 0xe0b060 });
          } else {
            q.torus('gold', 0.14, 0.018, 0, 1.45, 0, { color: 0xb87a40, ts: 16 });
            q.gem('goldGlow', 0.05, 0, 1.45, 0);
          }
        } else if (L.hold === 'stick') q.cyl('wood', 0.02, 0.024, 0.95, 6, 0, -0.36, 0, { color: 0x4a2a24 });
        else if (L.hold === 'hammer') {
          q.cyl('wood', 0.022, 0.022, 0.6, 6, 0, -0.1, 0, { color: 0x5a3428 });
          q.box('metal', 0.14, 0.14, 0.3, 0, -0.42, 0, { color: 0x6a6a84 });
        } else if (L.hold === 'basket') {
          q.torus('wood', 0.17, 0.018, 0, -0.12, 0, { color: 0x8a5a34, ts: 14, arc: Math.PI });
          q.cyl('wood', 0.19, 0.14, 0.17, 10, 0, -0.2, 0, { color: 0xa87444 });
          for (let i = 0; i < 6; i++)
            q.ball('cloth', 0.06, Math.cos(i) * 0.09, -0.11, Math.sin(i) * 0.09, { color: 0xe8b050, ws: 6, hs: 5 });
        }
      },
      up,
    );
  }
  private buildHead(L: Look, m: Mats, S: { smooth: boolean }) {
    const b = new Builder(),
      H = L.hair,
      dark = 0x1c1018;
    b.cyl('cloth', 0.055, 0.065, 0.12, 8, 0, 0.02, 0, { color: L.skin });
    b.ball('cloth', 0.15, 0, 0.19, 0, { color: L.skin, sy: 1.16, sz: 0.98, ws: 14, hs: 10, ...S });
    b.cone('cloth', 0.026, 0.075, 5, 0, 0.18, 0.155, { rx: Math.PI / 2 - 0.5, color: L.skin });
    for (const s of [-1, 1]) {
      b.ball('cloth', 0.021, s * 0.055, 0.215, 0.13, { color: L.ghost ? 0xffffff : dark, sy: 1.3, ws: 6, hs: 5 });
      b.box('cloth', 0.058, 0.014, 0.02, s * 0.057, 0.262, 0.137, { color: H, rz: -s * 0.12 });
      b.ball('cloth', 0.03, s * 0.148, 0.19, 0, { color: L.skin, sx: 0.5, ws: 6, hs: 5 });
    }
    b.box('cloth', 0.055, 0.012, 0.014, 0, 0.112, 0.143, { color: 0x7a3030 });
    if (L.beard) {
      b.ball('cloth', 0.12, 0, 0.09, 0.055, { color: H, sy: 1.05, sz: 0.8, ws: 9, hs: 6 });
      b.cone('cloth', 0.085, 0.22, 7, 0, -0.04, 0.085, { rx: Math.PI - 0.15, color: H });
      b.box('cloth', 0.1, 0.022, 0.03, 0, 0.135, 0.147, { color: H });
    }
    const cap = (k: number, cut: number, color: number, y = 0.2) =>
      b.add('cloth', new THREE.SphereGeometry(0.16 * k, 12, 7, 0, TAU, 0, Math.PI * cut), 0, y, -0.012, {
        color,
        sy: 1.14,
        rx: -0.22,
      });
    if (L.head === 'cap') {
      cap(1, 0.5, H);
      b.cyl('cloth', 0.17, 0.19, 0.13, 10, 0, 0.35, -0.02, { color: L.coat, rx: -0.1 });
      b.cyl('cloth', 0.2, 0.2, 0.02, 10, 0, 0.29, 0.06, { color: 0x20304e, rx: 0.12 });
      b.gem('gold', 0.035, 0, 0.35, 0.17, { color: L.trim });
    } else if (L.head === 'scarf') {
      cap(1.08, 0.56, L.trim);
      b.cone('cloth', 0.12, 0.2, 5, 0, 0.1, -0.15, { rx: 2.6, color: L.trim });
      b.ball('cloth', 0.09, 0, 0.3, 0.075, { color: H, sy: 0.5, ws: 8, hs: 5 });
    } else if (L.head === 'bun') {
      cap(1.04, 0.52, H);
      b.ball('cloth', 0.085, 0, 0.36, -0.09, { color: H, ws: 8, hs: 6 });
      b.torus('cloth', 0.17, 0.05, 0, 0.0, 0, { rx: Math.PI / 2, color: L.under, ts: 12 });
    } else if (L.head === 'mop') {
      cap(1.1, 0.5, H);
      for (let i = 0; i < 9; i++) {
        const a = (i / 9) * TAU;
        b.cone('cloth', 0.055, 0.14, 4, Math.sin(a) * 0.14, 0.29, Math.cos(a) * 0.13, { ry: a, rx: 1.9, color: H });
      }
    } else if (L.head === 'veil' || L.head === 'hood') {
      const c = L.head === 'veil' ? 0x9ab8f0 : L.coat;
      cap(1.2, 0.62, c, 0.205);
      b.cone('cloth', 0.24, 0.42, 9, 0, 0.0, -0.06, { color: c });
      if (L.head === 'hood') b.cone('cloth', 0.1, 0.2, 6, 0, 0.4, -0.12, { rx: -0.9, color: c });
    } else for (const s of [-1, 1]) b.ball('cloth', 0.07, s * 0.115, 0.15, -0.04, { color: H, sy: 1.3, ws: 7, hs: 5 });
    this.head.add(b.build(m));
    this.head.position.y = 1.5;
    this.body.add(this.head);
  }
  /** Point the camera looks at during a talk. */
  face() {
    return new THREE.Vector3(this.p.x, this.p.y + 1.66 * this.root.scale.y, this.p.z);
  }
  update(dt: number, t: number, eye: THREE.Vector3) {
    const dx = eye.x - this.p.x,
      dz = eye.z - this.p.z,
      d = Math.hypot(dx, dz),
      to = Math.atan2(dx, dz),
      near = d < 7;
    // the body turns only when somebody is really close, the head a bit sooner
    const want = near && (this.talking || d < 4) ? to : this.home;
    this.yaw += clamp(angleDelta(this.yaw, want), -2.6 * dt, 2.6 * dt);
    this.look = damp(this.look, near ? clamp(angleDelta(this.yaw, to), -1, 1) : Math.sin(t * 0.4 + this.p.z) * 0.35, 5, dt);
    this.nod = damp(this.nod, this.talking ? 1 : 0, 6, dt);
    this.hands = damp(this.hands, this.cheer ? 2 : this.talking ? 1 : 0, 5, dt);
    const s = Math.sin(t * 1.6 + this.p.x);
    this.root.rotation.y = this.yaw;
    this.root.position.y = this.p.y + (this.ghost ? 0.16 + Math.sin(t * 1.1) * 0.07 : 0);
    this.body.rotation.z = s * 0.012;
    this.head.rotation.set(Math.sin(t * 5.2) * 0.05 * this.nod + s * 0.02, this.look, 0);
    const wave = Math.max(0, this.hands - 1),
      talk = Math.min(1, this.hands);
    this.armL.rotation.set(
      -0.1 - talk * (0.55 + Math.sin(t * 3.1) * 0.22) - wave * 1.9,
      0,
      0.14 + wave * (0.3 + Math.sin(t * 9) * 0.2),
    );
    this.armR.rotation.set(-0.12 + s * 0.02 - talk * 0.1 * Math.sin(t * 2.3), 0, -0.14);
    this.mark.visible = this.news && !this.talking && !this.cheer;
    this.mark.position.y = 2.25 + Math.sin(t * 2.4) * 0.05;
    this.mark.rotation.y = t * 1.6;
  }
}
