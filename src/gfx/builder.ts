import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export type ColorIn = THREE.ColorRepresentation | ((x: number, y: number, z: number, ny: number) => THREE.Color);
export interface Opts {
  rx?: number;
  ry?: number;
  rz?: number;
  order?: THREE.EulerOrder;
  color?: ColorIn;
  smooth?: boolean;
  uv?: 'keep' | 'box';
  scale?: number;
  sx?: number;
  sy?: number;
  sz?: number;
}

const v = new THREE.Vector3(),
  n = new THREE.Vector3(),
  q = new THREE.Quaternion(),
  e = new THREE.Euler();

/** Collects primitive shapes by material name and merges them into a few meshes. */
export class Builder {
  parts = new Map<string, THREE.BufferGeometry[]>();
  private stack = [new THREE.Matrix4()];

  at(x: number, y: number, z: number, ry: number, fn: () => void, rx = 0, rz = 0, s = 1) {
    const m = new THREE.Matrix4().compose(
      v.set(x, y, z).clone(),
      q.setFromEuler(e.set(rx, ry, rz, 'YXZ')).clone(),
      new THREE.Vector3(s, s, s),
    );
    this.stack.push(this.stack[this.stack.length - 1].clone().multiply(m));
    fn();
    this.stack.pop();
    return this;
  }
  /** Position of a local point after the current transform. */
  world(x: number, y: number, z: number) {
    return new THREE.Vector3(x, y, z).applyMatrix4(this.stack[this.stack.length - 1]);
  }

  add(mat: string, geo: THREE.BufferGeometry, x = 0, y = 0, z = 0, o: Opts = {}) {
    let g = geo.index ? geo.toNonIndexed() : geo.clone();
    if (o.smooth) g = g;
    else g.computeVertexNormals();
    const pos = g.attributes.position as THREE.BufferAttribute,
      nor = g.attributes.normal as THREE.BufferAttribute;
    const count = pos.count;
    if (o.uv !== 'keep') {
      const s = o.scale ?? 0.5,
        uv = new Float32Array(count * 2);
      // one projection axis per triangle keeps the texture from tearing
      for (let i = 0; i < count; i += 3) {
        n.set(
          nor.getX(i) + nor.getX(i + 1) + nor.getX(i + 2),
          nor.getY(i) + nor.getY(i + 1) + nor.getY(i + 2),
          nor.getZ(i) + nor.getZ(i + 1) + nor.getZ(i + 2),
        );
        const ax = Math.abs(n.x),
          ay = Math.abs(n.y),
          az = Math.abs(n.z);
        for (let k = i; k < i + 3; k++) {
          v.fromBufferAttribute(pos, k);
          const a = ax >= ay && ax >= az ? [v.z, v.y] : ay >= az ? [v.x, v.z] : [v.x, v.y];
          uv[k * 2] = a[0] * s;
          uv[k * 2 + 1] = a[1] * s;
        }
      }
      g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    }
    const col = new Float32Array(count * 3);
    const c = new THREE.Color(typeof o.color === 'function' ? 0xffffff : (o.color ?? 0xffffff));
    for (let i = 0; i < count; i++) {
      const cc = typeof o.color === 'function' ? o.color(pos.getX(i), pos.getY(i), pos.getZ(i), nor.getY(i)) : c;
      col[i * 3] = cc.r;
      col[i * 3 + 1] = cc.g;
      col[i * 3 + 2] = cc.b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(k)) g.deleteAttribute(k);
    const m = new THREE.Matrix4().compose(
      new THREE.Vector3(x, y, z),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(o.rx ?? 0, o.ry ?? 0, o.rz ?? 0, o.order ?? 'YXZ')),
      new THREE.Vector3(o.sx ?? 1, o.sy ?? 1, o.sz ?? 1),
    );
    m.premultiply(this.stack[this.stack.length - 1]);
    g.applyMatrix4(m);
    if (!this.parts.has(mat)) this.parts.set(mat, []);
    this.parts.get(mat)!.push(g);
    return this;
  }
  box(mat: string, w: number, h: number, d: number, x = 0, y = 0, z = 0, o: Opts = {}) {
    return this.add(mat, new THREE.BoxGeometry(w, h, d), x, y, z, o);
  }
  cyl(mat: string, rt: number, rb: number, h: number, seg: number, x = 0, y = 0, z = 0, o: Opts = {}) {
    return this.add(mat, new THREE.CylinderGeometry(rt, rb, h, seg), x, y, z, o);
  }
  cone(mat: string, r: number, h: number, seg: number, x = 0, y = 0, z = 0, o: Opts = {}) {
    return this.add(mat, new THREE.ConeGeometry(r, h, seg), x, y, z, o);
  }
  ball(mat: string, r: number, x = 0, y = 0, z = 0, o: Opts & { ws?: number; hs?: number } = {}) {
    return this.add(mat, new THREE.SphereGeometry(r, o.ws ?? 10, o.hs ?? 7), x, y, z, o);
  }
  torus(mat: string, r: number, t: number, x = 0, y = 0, z = 0, o: Opts & { rs?: number; ts?: number; arc?: number } = {}) {
    return this.add(mat, new THREE.TorusGeometry(r, t, o.rs ?? 5, o.ts ?? 24, o.arc), x, y, z, o);
  }
  gem(mat: string, r: number, x = 0, y = 0, z = 0, o: Opts = {}) {
    return this.add(mat, new THREE.OctahedronGeometry(r), x, y, z, o);
  }
  /** Beam between two points. */
  beam(mat: string, a: [number, number, number], b: [number, number, number], w: number, d: number, o: Opts = {}) {
    const A = new THREE.Vector3(...a),
      B = new THREE.Vector3(...b),
      len = A.distanceTo(B);
    const g = new THREE.BoxGeometry(w, len, d);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.clone().sub(A).normalize()));
    return this.add(mat, g, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2, o);
  }
  prism(mat: string, w: number, h: number, d: number, x = 0, y = 0, z = 0, o: Opts = {}) {
    const s = new THREE.Shape([new THREE.Vector2(-w / 2, 0), new THREE.Vector2(w / 2, 0), new THREE.Vector2(0, h)]);
    const g = new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: false });
    g.translate(0, 0, -d / 2);
    return this.add(mat, g, x, y, z, o);
  }
  merged() {
    const out: Record<string, THREE.BufferGeometry> = {};
    for (const [k, list] of this.parts) out[k] = mergeGeometries(list, false)!;
    return out;
  }
  build(mats: Record<string, THREE.Material>, shadow = true) {
    const grp = new THREE.Group();
    const m = this.merged();
    for (const k in m) {
      if (!mats[k]) throw new Error(`Unknown material: ${k}`);
      const mesh = new THREE.Mesh(m[k], mats[k]);
      const glow = (mats[k] as THREE.MeshBasicMaterial).isMeshBasicMaterial;
      mesh.castShadow = shadow && !glow;
      mesh.receiveShadow = !glow;
      grp.add(mesh);
    }
    this.parts.clear();
    return grp;
  }
}
