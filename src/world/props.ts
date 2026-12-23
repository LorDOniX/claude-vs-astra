import * as THREE from 'three';
import { Builder } from '../gfx/builder';
import { makeRng, Rng, TAU, fbm2 } from '../core/util';
import type { World } from './world';

const TIMBER = 0x4a2a2c,
  TIMBER2 = 0x5a3230;
type P3 = [number, number, number];

export interface HouseOpts {
  w?: number;
  d?: number;
  h?: number;
  floors?: number;
  wall?: number;
  roof?: number;
  chimney?: boolean;
  stall?: boolean;
}

/** Half-timbered cottage; its gable front looks along local +Z. */
export function house(b: Builder, world: World, x: number, y: number, z: number, ry: number, rng: Rng, o: HouseOpts = {}) {
  const w = o.w ?? rng.range(5.2, 6.6),
    d = o.d ?? rng.range(6.5, 8.5),
    h = o.h ?? rng.range(2.9, 3.3),
    rh = w * rng.range(0.72, 0.86);
  const wall = o.wall ?? rng.pick([0xd8b893, 0xe2c8a0, 0xcaa886, 0xd9b48c]),
    roofC = o.roof ?? rng.pick([0xffffff, 0xffd8c8, 0xe8c0c0]);
  const floors = o.floors ?? 1,
    tw = 0.24;
  b.at(x, y, z, ry, () => {
    b.box('brick', w + 0.3, 2.4, d + 0.3, 0, -0.55, 0, { color: 0xa79bb8, scale: 0.42 });
    let base = 0.65,
      cw = w,
      cd = d;
    for (let f = 0; f < floors; f++) {
      if (f) {
        cw += 0.55;
        cd += 0.55;
      }
      b.box('plaster', cw, h, cd, 0, base + h / 2, 0, { color: wall, scale: 0.22 });
      const zf = cd / 2,
        xf = cw / 2;
      for (const s of [-1, 1])
        for (const t of [-1, 1]) b.box('wood', tw * 1.3, h, tw * 1.3, s * xf, base + h / 2, t * zf, { color: TIMBER, rz: 0 });
      for (const yy of [base + 0.1, base + h - 0.08]) {
        for (const t of [-1, 1]) {
          b.box('wood', cw + 0.4, tw, tw, 0, yy, t * (zf + 0.03), { color: TIMBER2 });
          b.box('wood', tw, tw, cd + 0.4, t * (xf + 0.03), yy, 0, { color: TIMBER2 });
        }
      }
      // braces and windows on every side
      for (const [len, rot, off] of [
        [cw, 0, zf],
        [cw, Math.PI, zf],
        [cd, Math.PI / 2, xf],
        [cd, -Math.PI / 2, xf],
      ] as const)
        b.at(0, base, 0, rot, () => {
          const Z = off + 0.04,
            L = len / 2,
            front = rot === 0 && f === 0;
          b.beam('wood', [-L + 0.1, 0.2, Z], [-L + 0.95, h - 0.2, Z], tw * 0.75, 0.12, { color: TIMBER });
          b.beam('wood', [L - 0.1, 0.2, Z], [L - 0.95, h - 0.2, Z], tw * 0.75, 0.12, { color: TIMBER });
          const slots = front ? [-len * 0.27, len * 0.27] : len > 7 ? [-len * 0.24, len * 0.24] : [0];
          for (const sx of slots) window(b, sx, h * 0.52, Z, front ? 0.95 : 1.1, 1.25);
          if (front) {
            b.box('wood', 1.35, 2.35, 0.16, 0, 1.1, Z, { color: TIMBER2 });
            b.box('wood', 1.08, 2.15, 0.2, 0, 1.05, Z + 0.03, { color: 0x3a2030, rz: 0 });
            b.ball('gold', 0.07, 0.38, 1.05, Z + 0.17, { color: 0xffc060 });
            b.box('brick', 1.7, 0.7, 0.9, 0, -0.42, Z + 0.4, { color: 0x9a90ac });
            b.box('wood', 1.8, 0.14, 0.75, 0, 2.42, Z + 0.32, { color: TIMBER2, rx: 0.32 });
          } else if (len > 7) b.box('wood', tw * 0.8, h, 0.12, 0, h / 2, Z, { color: TIMBER });
        });
      base += h;
    }
    // gable walls with braces and round window
    b.prism('plaster', cw, rh, cd, 0, base, 0, { color: wall, scale: 0.22 });
    for (const s of [1, -1])
      b.at(0, base, 0, s > 0 ? 0 : Math.PI, () => {
        const Z = cd / 2 + 0.05;
        b.box('wood', tw * 0.8, rh * 0.9, 0.12, 0, rh * 0.45, Z, { color: TIMBER });
        for (const t of [-1, 1])
          b.beam('wood', [t * cw * 0.34, 0.1, Z], [t * 0.12, rh * 0.62, Z], tw * 0.7, 0.12, { color: TIMBER });
        b.torus('wood', 0.42, 0.1, 0, rh * 0.42, Z + 0.06, { color: TIMBER, ts: 14 });
        b.cyl('window', 0.38, 0.38, 0.1, 14, 0, rh * 0.42, Z + 0.06, { rx: Math.PI / 2 });
      });
    // roof slabs: thick, overhanging, with fascia beams
    const slope = Math.atan2(rh, cw / 2),
      len = Math.hypot(rh, cw / 2) + 0.85,
      rd = cd + 1.5;
    for (const s of [-1, 1]) {
      const g = new THREE.BoxGeometry(len, 0.2, rd);
      const cx = s * (cw / 4 + 0.2 * Math.cos(slope)),
        cy = base + rh / 2 - 0.16 * Math.sin(slope) + 0.12;
      const uv = g.attributes.uv as THREE.BufferAttribute,
        pos = g.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < pos.count; i++) uv.setXY(i, pos.getZ(i) * 0.16, -s * pos.getX(i) * 0.19 + 0.3);
      const shade = new THREE.Color(roofC),
        low = new THREE.Color(roofC).multiplyScalar(0.72);
      b.add('roof', g, cx, cy, 0, { rz: -s * slope, uv: 'keep', color: (px) => (px * s > 0 ? low : shade) });
      for (const t of [-1, 1])
        b.at(cx, cy, (t * rd) / 2, 0, () => b.box('wood', len + 0.1, 0.34, 0.16, 0, 0, 0, { color: TIMBER, rz: -s * slope }));
    }
    b.box('wood', 0.34, 0.28, rd + 0.3, 0, base + rh + 0.2, 0, { color: TIMBER2 });
    if (o.chimney ?? rng() > 0.3) {
      const s = rng() > 0.5 ? 1 : -1,
        cz = rng.range(-0.25, 0.1) * cd;
      b.box('brick', 0.95, 2.6, 0.95, s * cw * 0.26, base + rh * 0.72, cz, { color: 0x8d8298, scale: 0.7 });
      b.box('brick', 1.15, 0.25, 1.15, s * cw * 0.26, base + rh * 0.72 + 1.35, cz, { color: 0x6e6480 });
    }
  });
  world.obb(x, z, w / 2 + 0.35 + (floors - 1) * 0.1, d / 2 + 0.35 + (floors - 1) * 0.1, ry);
}

export function window(b: Builder, x: number, y: number, z: number, w: number, h: number) {
  b.box('window', w, h, 0.06, x, y, z + 0.01);
  for (const s of [-1, 1]) {
    b.box('wood', 0.13, h + 0.24, 0.17, x + (s * w) / 2, y, z + 0.03, { color: TIMBER });
    b.box('wood', w + 0.24, 0.13, 0.2, x, y + (s * h) / 2, z + 0.03, { color: TIMBER });
  }
  b.box('wood', 0.07, h, 0.12, x, y, z + 0.02, { color: TIMBER });
  b.box('wood', w, 0.07, 0.12, x, y, z + 0.02, { color: TIMBER });
}

/** Street lamp with a pointed violet hat. */
export function lampPost(b: Builder, world: World, x: number, y: number, z: number, h = 3.1, light = 1) {
  b.at(x, y, z, x * 3, () => {
    b.cyl('plain', 0.2, 0.28, 0.6, 7, 0, 0.3, 0, { color: 0xb9b4cc });
    b.cyl('plain', 0.08, 0.12, h, 6, 0, h / 2, 0, { color: 0x4a3a5e });
    b.at(0, h, 0, 0, () => {
      b.cyl('gold', 0.42, 0.14, 0.26, 6, 0, 0.1, 0, { color: 0xf0a83c });
      b.cyl('lamp', 0.27, 0.32, 0.5, 6, 0, 0.45, 0);
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * TAU;
        b.box('plain', 0.05, 0.56, 0.05, Math.cos(a) * 0.32, 0.45, Math.sin(a) * 0.32, { color: 0x2c2036 });
      }
      b.cone('plain', 0.46, 0.7, 6, 0, 1.03, 0, { color: 0x6f63a0 });
    });
  });
  world.circle(x, z, 0.28);
  if (light) world.lamp(new THREE.Vector3(x, y + h + 0.45, z), 0xffa548, 18 * light, 14);
}

export function fence(b: Builder, world: World, pts: [number, number][], ground: (x: number, z: number) => number, rng: Rng) {
  for (let i = 0; i < pts.length; i++) {
    const [x, z] = pts[i],
      y = ground(x, z);
    b.box('wood', 0.22, 1.35, 0.22, x, y + 0.52, z, { color: 0x7a3a34, ry: rng() * 0.4, rz: rng.range(-0.06, 0.06) });
    if (!i) continue;
    const [px, pz] = pts[i - 1],
      py = ground(px, pz);
    for (const h of [0.45, 0.92])
      b.beam('wood', [px, py + h + rng.range(-0.06, 0.06), pz], [x, y + h + rng.range(-0.06, 0.06), z], 0.12, 0.16, {
        color: 0x8a4238,
      });
    world.obb((x + px) / 2, (z + pz) / 2, 0.12, Math.hypot(x - px, z - pz) / 2, Math.atan2(x - px, z - pz));
  }
}

export function bunting(b: Builder, a: P3, c: P3, rng: Rng) {
  const n = Math.round(Math.hypot(c[0] - a[0], c[2] - a[2]) / 0.62),
    cols = [0xc22f38, 0xe0913c, 0x2f7a68, 0xd8b060, 0xb02a50];
  const at = (t: number): P3 => [
    a[0] + (c[0] - a[0]) * t,
    a[1] + (c[1] - a[1]) * t - Math.sin(t * Math.PI) * 1.1,
    a[2] + (c[2] - a[2]) * t,
  ];
  const dir = new THREE.Vector3(c[0] - a[0], 0, c[2] - a[2]).normalize();
  for (let i = 0; i < n; i++) {
    const p = at(i / n),
      q = at((i + 1) / n);
    b.beam('plain', p, q, 0.025, 0.025, { color: 0x3a2430 });
    const g = new THREE.BufferGeometry(),
      sw = rng.range(-0.12, 0.12),
      m = [(p[0] + q[0]) / 2 - dir.z * sw, p[1] - 0.66, (p[2] + q[2]) / 2 + dir.x * sw];
    g.setAttribute('position', new THREE.Float32BufferAttribute([...p, ...m, ...q], 3));
    b.add('cloth', g, 0, 0, 0, { color: cols[i % cols.length] });
  }
}

/** Two brick pillars and a bowed beam that carry a valley bell across the road. */
export function bellShrine(b: Builder, world: World, x: number, y: number, z: number, ry: number, half = 2.3, h = 4.1) {
  b.at(x, y, z, ry, () => {
    for (const s of [-1, 1]) {
      b.cyl('brick', 0.42, 0.5, h + 1, 9, s * half, h / 2 - 0.5, 0, { color: 0x9086b4, scale: 0.8 });
      for (const yy of [0.35, h * 0.55, h - 0.3]) b.cyl('gold', 0.54, 0.54, 0.2, 9, s * half, yy, 0, { color: 0xc8904a });
      b.cyl('brick', 0.62, 0.5, 0.35, 9, s * half, h + 0.05, 0, { color: 0x6a6090 });
      b.cone('plain', 0.55, 1.0, 9, s * half, h + 0.72, 0, { color: 0x3c3560 });
      const w = b.world(s * half, 0, 0);
      world.circle(w.x, w.z, 0.62);
    }
    const n = 9;
    for (let i = 0; i < n; i++) {
      const f = (t: number): P3 => [(-1 + 2 * t) * (half + 0.55), h + 0.25 + Math.sin(t * Math.PI) * 0.95, 0];
      b.beam('wood', f(i / n), f((i + 1.08) / n), 0.34, 0.42, { color: 0xa8623c });
    }
    b.gem('goldGlow', 0.22, 0, h + 1.62, 0);
    b.box('wood', 0.16, 0.7, 0.16, 0, h + 0.8, 0, { color: TIMBER });
  });
  world.lamp(new THREE.Vector3(x, y + h - 0.6, z), 0xffa030, 21, 13);
}

export function stall(b: Builder, world: World, x: number, y: number, z: number, ry: number, rng: Rng) {
  b.at(x, y, z, ry, () => {
    b.box('wood', 3.2, 0.95, 1.1, 0, 0.45, 0, { color: 0x6a3a34 });
    for (const s of [-1, 1])
      for (const t of [-1, 1])
        b.box('wood', 0.12, t > 0 ? 2.4 : 2.9, 0.12, s * 1.6, t > 0 ? 1.2 : 1.45, t * 0.7, { color: TIMBER });
    for (let i = 0; i < 8; i++)
      b.box('cloth', 0.44, 0.05, 1.95, -1.54 + i * 0.44, 2.66, 0.05, { rx: 0.32, color: i & 1 ? 0xe9d9a0 : 0x3f8a5a });
    for (let i = 0; i < 34; i++)
      b.ball('plain', rng.range(0.1, 0.16), rng.range(-1.45, 1.45), 1 + rng() * 0.12, rng.range(-0.4, 0.42), {
        color: rng.pick([0xe87a2a, 0xf0b030, 0xd84030, 0x7ab040]),
        ws: 6,
        hs: 5,
        smooth: true,
      });
  });
  world.obb(x, z, 1.7, 0.75, ry);
}

export function cart(b: Builder, world: World, x: number, y: number, z: number, ry: number) {
  b.at(x, y, z, ry, () => {
    b.at(
      0,
      0.85,
      0,
      0,
      () => {
        b.box('wood', 1.5, 0.12, 2.6, 0, 0, 0, { color: 0x6f3e36 });
        for (const s of [-1, 1]) {
          b.box('wood', 0.1, 0.6, 2.6, s * 0.75, 0.3, 0, { color: 0x7a4438, rz: -s * 0.15 });
          b.torus('wood', 0.58, 0.075, s * 0.92, -0.2, -0.2, { ry: Math.PI / 2, color: TIMBER, ts: 14 });
          for (let i = 0; i < 4; i++)
            b.box('wood', 0.06, 1.1, 0.06, s * 0.92, -0.2, -0.2, { rx: (i * Math.PI) / 4, color: TIMBER2 });
        }
        b.box('wood', 1.5, 0.55, 0.1, 0, 0.3, -1.3, { color: 0x7a4438 });
        for (const s of [-1, 1]) b.beam('wood', [s * 0.55, 0, 1.3], [s * 0.45, -0.7, 3], 0.1, 0.1, { color: TIMBER2 });
      },
      0.14,
    );
  });
  world.obb(x, z, 1, 1.5, ry);
}

export function barrel(b: Builder, world: World, x: number, y: number, z: number) {
  b.cyl('wood', 0.42, 0.42, 1.0, 9, x, y + 0.5, z, { color: 0x7d4a3a });
  for (const h of [0.2, 0.8]) b.cyl('metal', 0.45, 0.45, 0.08, 9, x, y + h, z, { color: 0x55506a });
  world.circle(x, z, 0.45);
}

export function crate(b: Builder, world: World, x: number, y: number, z: number, s: number, ry: number) {
  b.at(x, y + s / 2, z, ry, () => {
    b.box('wood', s, s, s, 0, 0, 0, { color: 0x7a4c3c });
    for (const t of [-1, 1]) {
      b.box('wood', s * 1.06, s * 0.14, s * 1.06, 0, t * s * 0.45, 0, { color: TIMBER });
    }
  });
  world.obb(x, z, s / 2, s / 2, ry);
}

/** Rounded violet boulder. */
export function rockGeo(seed: number, detail = 2) {
  const g = new THREE.IcosahedronGeometry(1, detail),
    p = g.attributes.position as THREE.BufferAttribute,
    v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const k = 0.78 + fbm2(v.x * 1.4 + seed * 9 + v.z, v.y * 1.6 + seed) * 0.5;
    v.multiplyScalar(k);
    v.y *= 0.78;
    if (v.y < -0.3) v.y = -0.3;
    p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  return g;
}

/** Leafy clump: a lumpy core covered in outward facing leaves. Real geometry from every side. */
export function leafClump(b: Builder, seed: number, leaves: number, dark: number, light: number) {
  const rng = makeRng(seed),
    d = new THREE.Color(dark),
    l = new THREE.Color(light),
    c = new THREE.Color(),
    v = new THREE.Vector3();
  const core = new THREE.IcosahedronGeometry(1, 3),
    p = core.attributes.position as THREE.BufferAttribute;
  const lump = (q: THREE.Vector3) => 0.72 + fbm2(q.x * 2.2 + seed + q.z * 1.7, q.y * 2.2 - q.z) * 0.5;
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    v.multiplyScalar(lump(v));
    p.setXYZ(i, v.x, v.y * 0.86, v.z);
  }
  core.computeVertexNormals();
  const shade = (_x: number, y: number) =>
    c
      .copy(d)
      .lerp(l, Math.min(1, Math.max(0, y * 0.62 + 0.42)))
      .clone();
  b.add('leaf', core, 0, 0, 0, { color: shade, scale: 0.55, smooth: true });
  const pos: number[] = [],
    nor: number[] = [],
    uv: number[] = [],
    up = new THREE.Vector3(),
    a = new THREE.Vector3(),
    t = new THREE.Vector3();
  for (let i = 0; i < leaves; i++) {
    const u = rng() * 2 - 0.85,
      an = rng() * TAU,
      s = Math.sqrt(Math.max(0, 1 - Math.min(1, u) ** 2));
    v.set(Math.cos(an) * s, Math.min(1, u), Math.sin(an) * s);
    const n = v.clone();
    v.multiplyScalar(lump(v) * rng.range(0.94, 1.06));
    v.y *= 0.86;
    up.set(rng.range(-1, 1), rng.range(-0.2, 1), rng.range(-1, 1));
    t.crossVectors(n, up).normalize();
    a.crossVectors(t, n).addScaledVector(n, rng.range(0.25, 0.9)).normalize();
    const L = rng.range(0.16, 0.3),
      W = L * 0.42;
    const A = v.clone().addScaledVector(t, -W),
      B = v.clone().addScaledVector(t, W),
      C = v.clone().addScaledVector(a, L),
      D = v.clone().addScaledVector(a, -L * 0.3);
    for (const q of [D, B, C, D, C, A]) {
      pos.push(q.x, q.y, q.z);
      nor.push(n.x, n.y, n.z);
      uv.push(rng() * 0.05 + (i % 10) / 10, q === C ? 0.12 : 0);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  b.add('leaf', g, 0, 0, 0, { color: (x, y) => shade(x, y + 0.25), uv: 'keep', smooth: true });
}

/** Pine with ragged, drooping skirts. */
export function pineGeo(b: Builder, seed: number, tiers: number, seg: number) {
  const rng = makeRng(seed);
  b.cyl('bark', 0.1, 0.34, 3.4, 6, 0, 1.4, 0, { color: 0x6a4448 });
  for (let i = 0; i < tiers; i++) {
    const t = i / tiers,
      r = (1 - t) * 2.5 + 0.35,
      y = 1.7 + t * 8.6,
      h = 2.6 - t * 0.7;
    const pos: number[] = [],
      cols: THREE.Color[] = [];
    const ring: THREE.Vector3[] = [];
    for (let k = 0; k < seg; k++) {
      const a = ((k + rng() * 0.35) / seg) * TAU,
        rr = r * (k & 1 ? rng.range(0.6, 0.76) : rng.range(0.95, 1.18));
      ring.push(new THREE.Vector3(Math.cos(a) * rr, y - (k & 1 ? 0 : 0.55) - rng() * 0.25, Math.sin(a) * rr));
    }
    const top = new THREE.Vector3(rng.range(-0.08, 0.08), y + h, rng.range(-0.08, 0.08));
    for (let k = 0; k < seg; k++) {
      const A = ring[k],
        B = ring[(k + 1) % seg];
      pos.push(...top.toArray(), ...B.toArray(), ...A.toArray());
      pos.push(0, y + 0.35, 0, ...A.toArray(), ...B.toArray());
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.computeVertexNormals();
    const lo = new THREE.Color(0x1e4a48),
      hi = new THREE.Color(0x4a8a66);
    b.add('pine', g, 0, 0, 0, {
      scale: 0.3,
      color: (_x, yy) => lo.clone().lerp(hi, Math.min(1, Math.max(0, 1 - (yy - y + 0.6) / h)) * 0.85),
    });
    void cols;
  }
}
