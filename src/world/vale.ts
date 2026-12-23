import * as THREE from 'three';
import { Builder } from '../gfx/builder';
import { cobble, grass } from '../gfx/textures';
import { Mats, time } from '../gfx/materials';
import { motes } from '../gfx/fx';
import { makeRng, smoothstep, fbm2, noise2, clamp, lerp, TAU, Rng } from '../core/util';
import { World, Bell, GlassHeart } from './world';
import { Chest, Loot, Token, TokenKind } from './finds';
import { Folk, FolkId } from '../actors/folk';
import { sky } from './sky';
import * as P from './props';

export const PLAZA = { z: -118, r: 11.5 };
const RIVER_Z = -176,
  BRIDGE = { z0: -163.5, z1: -188.5, hw: 3.9 };
export const GATE_Z = -243;

const env = (z: number) => smoothstep(-154, -128, z) * (1 - smoothstep(-14, 6, z));
export const pathX = (z: number) => env(z) * (Math.sin(z * 0.045) * 6.5 + Math.sin(z * 0.021 + 1) * 4);
const baseY = (z: number) => 22 * smoothstep(-112, 6, z) + 5 * smoothstep(-196, -238, z);

/** Height of the bare land, before the bridge is considered. */
export function land(x: number, z: number) {
  const d = Math.abs(x - pathX(z));
  let y = baseY(z);
  const room = z < -205 ? 24 : 20;
  y += (fbm2(x * 0.07 + 40, z * 0.07) - 0.42) * 3.4 * smoothstep(3, 13, d);
  y += Math.pow(Math.max(0, d - room) / 14, 1.35) * 9 * (0.7 + 0.6 * noise2(x * 0.03 + 9, z * 0.03));
  y += fbm2(x * 0.02, z * 0.02 + 5) * 26 * smoothstep(30, 90, d);
  // flat yard before the plaza bell and the castle gate
  const pd = Math.hypot(x - pathX(PLAZA.z), z - PLAZA.z);
  y = lerp(baseY(z), y, smoothstep(PLAZA.r, PLAZA.r + 6, pd));
  // river gorge
  const g = 1 - smoothstep(7.5, 13, Math.abs(z - RIVER_Z));
  y = lerp(y, -7.5 + noise2(x * 0.2, z * 0.2), g * (1 - 0.0 * d));
  return Math.min(y, 60);
}
const deckY = (z: number) => 0.35 + 0.9 * Math.sin(clamp((BRIDGE.z0 - z) / (BRIDGE.z0 - BRIDGE.z1)) * Math.PI);

export class Vale extends World {
  sky = sky();
  gate = { group: new THREE.Group(), open: 0, target: 0, light: null as THREE.Mesh | null };
  private gateCol;
  dragon = new THREE.Group();
  hemi = new THREE.HemisphereLight(0x9484d0, 0x34442a, 1.9);
  constructor(
    private mats: Mats,
    private q: { grass: number },
  ) {
    super();
    const S = this.scene;
    S.fog = new THREE.FogExp2(0x3f2c5e, 0.0092);
    S.background = null;
    S.add(this.sky.mesh, this.hemi);
    this.sun.color.set(0xffe0a0);
    this.sun.intensity = 3.1;
    this.sun.position.set(38, 46, -20);
    S.add(this.sun, this.sun.target);
    this.start = { x: 0, z: 2, yaw: 0 };
    const rng = makeRng(1234);
    this.terrain();
    this.village(rng);
    this.castle();
    this.gateCol = this.obb(0, GATE_Z + 1, 5.2, 1.0);
    this.people();
    this.nature(rng);
    this.grassField(makeRng(8));
    this.water();
    this.makeDragon();
    this.finishFlames();
    S.add(motes(170, new THREE.Color(1.5, 1.15, 0.5), new THREE.Vector3(46, 16, 46)));
    this.shafts();
  }

  ground(x: number, z: number) {
    if (Math.abs(x) < BRIDGE.hw + 0.6 && z < BRIDGE.z0 && z > BRIDGE.z1) return deckY(z);
    return land(x, z);
  }
  confine(p: THREE.Vector3) {
    p.z = clamp(p.z, GATE_Z - 4, 7);
    const c = pathX(p.z),
      w = p.z < -160 && p.z > -192 ? BRIDGE.hw - 0.75 : p.z < -205 ? 19 : 19.5;
    p.x = clamp(p.x, c - w, c + w);
    if (p.z < GATE_Z + 3) p.x = clamp(p.x, -3.4, 3.4);
  }
  setDawn(v: number) {
    this.sky.u.uDawn.value = v;
    (this.scene.fog as THREE.FogExp2).color.set(0x3f2c5e).lerp(new THREE.Color(0xa8607a), v);
    this.sun.color.set(0xffe0a0).lerp(new THREE.Color(0xffb070), v);
    this.sun.intensity = lerp(3.1, 4.6, v);
    this.hemi.color.set(0x8c7cc8).lerp(new THREE.Color(0xffa8a0), v);
    this.hemi.intensity = lerp(1.9, 2.5, v);
  }

  private terrain() {
    const x0 = -125,
      x1 = 125,
      z0 = -330,
      z1 = 46,
      nx = 110,
      nz = 190;
    const g = new THREE.PlaneGeometry(1, 1, nx, nz),
      p = g.attributes.position as THREE.BufferAttribute;
    for (let j = 0; j <= nz; j++)
      for (let i = 0; i <= nx; i++) {
        // denser columns near the road
        const u = (i / nx) * 2 - 1,
          k = j * (nx + 1) + i;
        const z = lerp(z0, z1, j / nz),
          x =
            (Math.sign(u) * (Math.abs(u) * 0.38 + Math.pow(Math.abs(u), 3) * 0.62) * (x1 - x0)) / 2 +
            pathX(z) * (1 - Math.abs(u));
        p.setXYZ(k, x, land(x, z) - 0.03, z);
      }
    const idx = g.index!;
    for (let i = 0; i < idx.count; i += 3) {
      const a = idx.getX(i);
      idx.setX(i, idx.getX(i + 1));
      idx.setX(i + 1, a);
    }
    g.computeVertexNormals();
    const n = g.attributes.normal as THREE.BufferAttribute;
    if (n.getY(500) < 0) {
      for (let i = 0; i < idx.count; i += 3) {
        const a = idx.getX(i);
        idx.setX(i, idx.getX(i + 1));
        idx.setX(i + 1, a);
      }
      g.computeVertexNormals();
    }
    const m = new THREE.MeshLambertMaterial({ color: 0xffffff });
    m.onBeforeCompile = (s) => {
      s.uniforms.tG = { value: grass() };
      s.uniforms.tC = { value: cobble() };
      s.vertexShader =
        'varying vec3 vW; varying vec3 vN2;\n' +
        s.vertexShader.replace(
          '#include <begin_vertex>',
          '#include <begin_vertex>\n vW = (modelMatrix*vec4(position,1.)).xyz; vN2 = normal;',
        );
      s.fragmentShader =
        `varying vec3 vW; varying vec3 vN2; uniform sampler2D tG, tC;
        float hh(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
        float nn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(hh(i),hh(i+vec2(1,0)),f.x), mix(hh(i+vec2(0,1)),hh(i+vec2(1,1)),f.x), f.y); }
        float env(float z){ return smoothstep(-154.,-128.,z)*(1.-smoothstep(-14.,6.,z)); }
        float px(float z){ return env(z)*(sin(z*.045)*6.5 + sin(z*.021+1.)*4.); }\n` +
        s.fragmentShader.replace(
          '#include <map_fragment>',
          `
        vec2 w = vW.xz; float e = (nn(w*1.7)-.5)*1.0 + (nn(w*5.)-.5)*.45;
        float dx = w.x - px(w.y);
        float d = abs(dx) - 2.25 + e;
        d = min(d, length(w - vec2(px(${PLAZA.z.toFixed(1)}), ${PLAZA.z.toFixed(1)})) - ${(PLAZA.r - 2).toFixed(1)} + e*1.4);
        if (w.y < -226.) d = min(d, abs(w.x) - 6. + e);
        vec3 gr = texture2D(tG, w*.115).rgb; vec3 g2 = texture2D(tG, w*.031 + .3).rgb;
        gr = gr * (0.55 + g2*1.9) * mix(vec3(.80,.95,.92), vec3(1.42,1.26,.66), nn(w*.10)*nn(w*.03+7.)*1.7);
        vec3 co = texture2D(tC, vec2(dx*.17, w.y*.17)).rgb * (0.72 + .55*nn(w*.35));
        co = mix(co, gr*.8, smoothstep(.60,.78, nn(w*2.3))*.5*smoothstep(-1.6,-.3,d));
        vec3 dirt = mix(vec3(.16,.115,.08), vec3(.26,.19,.12), nn(w*3.));
        vec3 rk = mix(vec3(.17,.14,.22), vec3(.30,.25,.36), nn(w*vec2(.5,.9)+vW.y*.8)) * (.7+.6*nn(vec2(w.x+w.y, vW.y*2.2)));
        vec3 c = mix(gr, dirt, 1.-smoothstep(.0,.75,d)); c = mix(co, c, smoothstep(-.12,.10,d));
        c = mix(c, rk, smoothstep(.80,.62, normalize(vN2).y) * smoothstep(1.,4.,d));
        diffuseColor.rgb = c;`,
        );
    };
    const mesh = new THREE.Mesh(g, m);
    mesh.receiveShadow = true;
    this.scene.add(mesh);
  }

  private village(rng: Rng) {
    const m = this.mats;
    let b = new Builder();
    const flush = () => {
      this.scene.add(b.build(m));
      b = new Builder();
    };
    const put = (z: number, side: number, dist: number, o: P.HouseOpts = {}, twist = 0) => {
      const x = pathX(z) + side * dist;
      P.house(
        b,
        this,
        x,
        Math.min(land(x, z), land(x - side * 3, z)) - 0.15,
        z,
        (side > 0 ? -Math.PI / 2 : Math.PI / 2) + twist,
        rng,
        o,
      );
    };
    // first bell and the windmill
    const L = (z: number, side: number, h = 3.1, light = 1) => {
      const x = pathX(z) + side * 3.3;
      P.lampPost(b, this, x, land(x, z), z, h, light);
    };
    this.windmill(b, pathX(-50) - 15, -50);
    L(-20, -1);
    L(-41, 1);
    L(-68, -1);
    const bellAt = (z: number, s: number, pitch: number, half: number) => {
      const x = pathX(z),
        y = land(x, z);
      P.bellShrine(b, this, x, y, z, 0, half);
      this.bells.push(new Bell(m, s, pitch).place(this.scene, x, y + 4.15, z));
    };
    bellAt(-46, 1.05, 196, 2.5);
    put(-61, 1, 9.5, {}, 0.35);
    put(-71, 1, 9, { roof: 0xffd8c8 }, 0.1);
    flush();
    put(-79, -1, 9.2, {}, -0.1);
    put(-84, 1, 9.6, { floors: 2, w: 6, d: 7, h: 2.7 });
    put(-91, -1, 9.4, { w: 6.4 }, 0.12);
    put(-97, 1, 10, {}, -0.1);
    put(-101.5, -1, 10.2, { floors: 2, w: 5.8, d: 6.8, h: 2.7 }, 0.1);
    const wallAt = (z: number, s: number, h = 4.4): [number, number, number] => [pathX(z) + s * 5.8, land(pathX(z), z) + h, z];
    for (const z of [-78, -86, -94, -103]) P.bunting(b, wallAt(z, -1, 4.8), wallAt(z - 2, 1, 4.6), rng);
    P.stall(b, this, pathX(-85.5) - 6, land(pathX(-85.5) - 6, -85.5), -85.5, Math.PI / 2, rng);
    L(-88, -1);
    P.cart(b, this, pathX(-74) - 7.4, land(pathX(-74) - 7.4, -74), -74, 0.7);
    for (const [z, s, d] of [
      [-90, 1, 5],
      [-91, 1, 5.3],
      [-98, -1, 5.2],
    ] as const) {
      const x = pathX(z) + s * d;
      P.barrel(b, this, x, land(x, z), z);
    }
    flush();
    // plaza
    const cx = pathX(PLAZA.z),
      py = land(cx, PLAZA.z);
    bellAt(PLAZA.z, 1.25, 174, 2.9);
    const ring = (a: number, r: number, o: P.HouseOpts = {}) => {
      const x = cx + Math.sin(a) * r,
        z = PLAZA.z + Math.cos(a) * r;
      P.house(b, this, x, py - 0.1, z, a + Math.PI, rng, o);
    };
    ring(Math.PI / 2 + 0.15, 16.5, { floors: 2, h: 2.7 });
    ring(-Math.PI / 2 - 0.1, 16.5, { w: 6.8 });
    ring(Math.PI / 2 - 0.55, 17, {});
    ring(-Math.PI / 2 + 0.52, 17, {});
    ring(-2.35, 16.5, { floors: 2, h: 2.7, w: 6 });
    ring(2.3, 16.8, {});
    for (const [a, r] of [
      [0.75, 9.2],
      [-0.8, 9.4],
      [2.45, 9.4],
      [-2.4, 9.3],
    ])
      P.lampPost(b, this, cx + Math.sin(a) * r, py, PLAZA.z + Math.cos(a) * r, 3.2);
    P.stall(b, this, cx + 8.6, py, PLAZA.z - 2.5, -Math.PI / 2, rng);
    P.stall(b, this, cx - 8.4, py, PLAZA.z + 3, Math.PI / 2, rng);
    P.cart(b, this, cx - 7.2, py, PLAZA.z - 5.6, 1.1);
    P.crate(b, this, cx + 7.4, py, PLAZA.z + 5.4, 0.9, 0.3);
    P.crate(b, this, cx + 8.5, py, PLAZA.z + 5.1, 0.7, 0.9);
    P.barrel(b, this, cx + 8, py, PLAZA.z + 6.6);
    for (const [a, c] of [
      [0.7, -0.7],
      [1.5, -1.5],
      [2.4, -2.4],
    ])
      P.bunting(
        b,
        [cx + Math.sin(a) * 11, py + 5.2, PLAZA.z + Math.cos(a) * 11],
        [cx + Math.sin(c) * 11, py + 5.4, PLAZA.z + Math.cos(c) * 11],
        rng,
      );
    flush();
    // way to the bridge
    put(-141, -1, 10, {}, -0.15);
    put(-140, 1, 10, { floors: 2, h: 2.7, w: 6 }, 0.12);
    put(-151, 1, 11, {}, 0.05);
    put(-152, -1, 11, {}, 0);
    L(-147, -1);
    L(-156, 1);
    this.bridge(b);
    flush();
    put(-203, -1, 14, {}, 0.3);
    put(-208, 1, 15, { floors: 2, h: 2.7 }, -0.3);
    bellAt(-215, 1.35, 147, 3.0);
    L(-200, 1);
    L(-206, -1);
    L(-228, 1, 3.4);
    L(-228, -1, 3.4);
    // fences
    const edge = (z0: number, z1: number, s: number, d: number) => {
      const pts: [number, number][] = [];
      for (let z = z0; z >= z1; z -= 2.6) pts.push([pathX(z) + s * (d + rng() * 0.4), z]);
      P.fence(b, this, pts, land, rng);
    };
    edge(-4, -18, -1, 3.9);
    edge(-24, -37, -1, 4.2);
    edge(-9, -17, 1, 5);
    edge(-54, -64, -1, 4.6);
    edge(-55, -59, 1, 4.6);
    edge(-131, -137, 1, 4.6);
    edge(-131, -148, -1, 4.4);
    edge(-193, -199, -1, 4.6);
    flush();
    const H = (x: number, z: number) => this.hearts.push(new GlassHeart(m, new THREE.Vector3(x, land(x, z), z)));
    H(pathX(-56) - 18.4, -58);
    H(cx - 11.2, PLAZA.z + 13.5);
    for (const h of this.hearts) {
      this.scene.add(h.group);
      this.lamp(h.p.clone().add(new THREE.Vector3(0, 1.3, 0)), 0x30e8b0, 9, 7);
    }
    const K = (kind: 'knight' | 'chorister' | 'guard', z: number, dx: number, hold = false) =>
      this.spawns.push({ kind, x: pathX(z) + dx, z, yaw: 0, hold });
    K('knight', -40, -3);
    K('knight', -76, 0.5);
    K('knight', -109, -3.5);
    K('chorister', -124, 3.5);
    K('knight', -96, 1.2);
    K('knight', -137, -0.6);
    K('knight', -182, -1.2);
    K('chorister', -190, 1.6);
    K('knight', -219, 3.4);
    K('chorister', -227, 0.5);
    K('guard', -223, -3.2);
    // new foes go to the end, a saved journey remembers the fallen by their place in this list
    this.spawns.push({ kind: 'guard', x: pathX(-146) + 13, z: -146, yaw: Math.PI / 2, elite: true });
    const more = (kind: 'knight' | 'chorister' | 'guard', z: number, dx: number) =>
      this.spawns.push({ kind, x: pathX(z) + dx, z, yaw: 0, plus: 1 });
    more('knight', -62, 1);
    more('chorister', -99, -1.5);
    more('guard', -131, 1.5);
    more('knight', -198, 1);
    more('knight', -224, 4);
  }

  /** Villagers, chests and the things their side quests ask for. */
  private people() {
    const at = (dx: number, z: number) => {
      const x = pathX(z) + dx;
      return new THREE.Vector3(x, land(x, z), z);
    };
    const who = (id: FolkId, dx: number, z: number, yaw: number) => this.folk.push(new Folk(this.mats, this, id, at(dx, z), yaw));
    who('tobias', -2.9, -11, 1.1);
    who('hana', -8.6, -54, 1.3);
    who('borek', 3.9, -83.5, -1.4);
    who('marta', -5, -112, 0.9);
    who('vitek', 4.2, -123, -0.5);
    const chest = (dx: number, z: number, ry: number, loot: Loot, sealed = false) => {
      const c = new Chest(this.mats, this, at(dx, z), ry, loot, sealed);
      this.chests.push(c);
      this.lamp(c.center.clone().add(new THREE.Vector3(0, 0.9, 0)), 0xffb050, 7, 6);
    };
    chest(-18, -14.3, Math.PI / 2, 4);
    chest(18.2, -54.5, -Math.PI / 2, 'thorn', true);
    chest(16.5, -215, -Math.PI / 2, 'wind');
    const thing = (kind: TokenKind, dx: number, z: number, side = 1) =>
      this.tokens.push(new Token(this.mats, this, kind, at(dx, z), side));
    thing('lamp', 4.2, -31, -1);
    thing('lamp', -4.2, -66, 1);
    thing('lamp', -4.4, -104, 1);
    thing('lamp', 4.2, -133, -1);
    thing('flower', -14, -65);
    thing('flower', 18.5, -104.3);
    thing('flower', -17.5, -147);
  }

  private windmill(b: Builder, x: number, z: number) {
    const y = land(x, z) - 0.4;
    b.at(x, y, z, 0.75, () => {
      b.cyl('brick', 3.7, 4.0, 1.8, 12, 0, 0.5, 0, { color: 0xa79bb8, scale: 0.42 });
      b.cyl('plaster', 2.5, 3.6, 9, 12, 0, 5.4, 0, { color: 0xd8bb98, scale: 0.22 });
      for (const [yy, r] of [
        [2.4, 3.5],
        [6.4, 2.98],
        [9.8, 2.6],
      ])
        b.cyl('wood', r, r + 0.05, 0.3, 12, 0, yy, 0, { color: 0x4a2a2c });
      b.cone('roof', 3.5, 4.2, 12, 0, 12, 0, { scale: 0.16, color: 0xfff0e8 });
      b.ball('gold', 0.25, 0, 14.2, 0, { color: 0xe0a040 });
      for (const [yy, a, r] of [
        [4.2, 0, 3.22],
        [4.2, 0.55, 3.22],
        [4.2, -0.75, 3.22],
        [7.8, 0.35, 2.78],
        [7.8, -0.4, 2.78],
      ])
        b.at(0, yy, 0, a, () => P.window(b, 0, 0, r, 0.7, 1.5));
      b.at(0, 0, 0, 1.25, () => {
        b.box('wood', 1.5, 2.6, 0.3, 0, 2.2, 3.55, { color: 0x3a2030 });
      });
      b.cyl('wood', 0.34, 0.34, 1.6, 8, 0, 9.0, 2.9, { rx: Math.PI / 2, color: 0x4a2a2c });
    });
    this.circle(x, z, 3.9);
    const s = new Builder();
    s.cyl('wood', 0.5, 0.5, 0.5, 8, 0, 0, 0, { rx: Math.PI / 2, color: 0x3a2028 });
    for (let i = 0; i < 4; i++)
      s.at(
        0,
        0,
        0,
        0,
        () => {
          s.box('wood', 0.2, 7, 0.16, 0, 3.5, 0, { color: 0x4a2a2c });
          s.box('wood', 1.25, 5.2, 0.05, 0.72, 4.2, 0, { color: 0xb8a088 });
          for (let k = 0; k < 8; k++) s.box('wood', 1.4, 0.09, 0.12, 0.72, 1.62 + k * 0.74, 0.02, { color: 0x4a2a2c });
          s.box('wood', 0.09, 5.3, 0.12, 1.38, 4.2, 0.02, { color: 0x4a2a2c });
        },
        0,
        (i * Math.PI) / 2,
      );
    const sails = s.build(this.mats),
      off = new THREE.Vector3(0, 9.0, 3.9).applyAxisAngle(new THREE.Vector3(0, 1, 0), 0.75);
    const pivot = new THREE.Group();
    pivot.position.set(x + off.x, y + off.y, z + off.z);
    pivot.rotation.y = 0.75;
    pivot.add(sails);
    this.scene.add(pivot);
    this.updaters.push((dt) => {
      sails.rotation.z -= dt * 0.28;
    });
  }

  private bridge(b: Builder) {
    const { z0, z1, hw } = BRIDGE,
      n = 16;
    for (let i = 0; i < n; i++) {
      const a = lerp(z0, z1, i / n),
        c = lerp(z0, z1, (i + 1) / n),
        y = (deckY(a) + deckY(c)) / 2,
        zc = (a + c) / 2,
        l = Math.abs(c - a) + 0.06;
      const rx = Math.atan2(deckY(c) - deckY(a), a - c);
      b.box('brick', hw * 2 + 1, 0.5, l, 0, y - 0.27, zc, { color: 0xb89aa8, scale: 0.33, rx });
      const under = 1.2 + 6 * Math.pow(Math.abs(((i + 0.5) / n) * 2 - 1), 3);
      b.box('brick', hw * 2 + 0.9, under, l, 0, y - 0.5 - under / 2, zc, { color: 0x8a7a9c, scale: 0.33 });
      for (const s of [-1, 1]) {
        b.box('brick', 0.55, 1.15, l, s * (hw + 0.2), y + 0.5, zc, { color: 0xa88a9c, scale: 0.55 });
        b.box('brick', 0.75, 0.2, l, s * (hw + 0.2), y + 1.12, zc, { color: 0xc0a4ae, scale: 0.55 });
      }
    }
    for (const z of [z0 + 0.2, z1 - 0.2])
      for (const s of [-1, 1]) {
        b.box('brick', 1.7, 3.2, 1.7, s * (hw + 0.4), 0.2, z, { color: 0xa88a9c, scale: 0.5 });
        b.box('brick', 2.0, 0.3, 2.0, s * (hw + 0.4), 1.9, z, { color: 0xc0a4ae, scale: 0.5 });
        P.lampPost(b, this, s * (hw + 0.4), 2.0, z, 2.3);
        this.obb(s * (hw + 0.4), z, 0.95, 0.95);
      }
  }

  private water() {
    const flow = new THREE.ShaderMaterial({
      side: THREE.DoubleSide,
      uniforms: { uTime: time, fogC: { value: (this.scene.fog as THREE.FogExp2).color } },
      vertexShader:
        'varying vec2 vUv; varying float vD; varying vec3 vN; void main(){ vUv = uv; vN = normal; vec4 m = modelViewMatrix*vec4(position,1.); vD = -m.z; gl_Position = projectionMatrix*m; }',
      fragmentShader: `varying vec2 vUv; varying float vD; varying vec3 vN; uniform float uTime; uniform vec3 fogC;
        float h(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
        float n(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x), mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x), f.y); }
        void main(){ vec2 u = vUv; float a = n(vec2(u.x*14., u.y*2.+uTime*1.6)), b = n(vec2(u.x*34., u.y*3.5+uTime*2.6));
        float k = a*.6+b*.5; vec3 c = mix(vec3(.06,.20,.27), vec3(.34,.68,.76), smoothstep(.3,.7,k)); c = mix(c, vec3(1.05,1.25,1.3), smoothstep(.70,.86,k));
        c *= .72 + .28*abs(vN.x+vN.z); float f = (1.-exp(-pow(vD*.0092,2.)))*.8; gl_FragColor = vec4(mix(c*.85, fogC, f), 1.); }`,
    });
    // faceted falls on both banks, upstream of the bridge
    for (const [cx, w] of [
      [-17, 17],
      [17.5, 18],
    ] as const) {
      const g = new THREE.PlaneGeometry(w, 9.5, 12, 6).toNonIndexed(),
        p = g.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i),
          y = p.getY(i);
        p.setZ(i, noise2(x * 0.8 + cx, y * 0.25) * 2.4 + (4.75 - y) * 0.2);
      }
      g.computeVertexNormals();
      const m = new THREE.Mesh(g, flow);
      m.position.set(cx, -2.4, -187.5);
      this.scene.add(m);
    }
    const r = new THREE.Mesh(new THREE.PlaneGeometry(130, 26), flow);
    r.rotation.set(-Math.PI / 2, 0, 0);
    r.position.set(0, -5.6, RIVER_Z);
    const uv = r.geometry.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getY(i) * 0.9, uv.getX(i) * 7);
    this.scene.add(r);
  }

  private castle() {
    const b = new Builder(),
      rng = makeRng(99),
      W = 0x7d74a8,
      D = 0x554a80,
      R = 0x3d3a70;
    const tower = (x: number, z: number, r: number, h: number, y = 0, seg = 10) => {
      const cone = r * rng.range(2.6, 3.6);
      b.cyl('brick', r * 0.94, r * 1.08, h, seg, x, y + h / 2, z, { color: W, scale: 0.16 });
      b.cyl('brick', r * 1.24, r * 0.96, r * 0.7, seg, x, y + h + r * 0.2, z, { color: D, scale: 0.16 });
      b.cone('plain', r * 1.38, cone, seg, x, y + h + r * 0.5 + cone / 2, z, { color: R });
      b.cyl('plain', 0.06, 0.1, r * 1.6, 4, x, y + h + r * 0.5 + cone + r * 0.6, z, { color: 0x2a2444 });
      const fl = new THREE.BufferGeometry();
      const fy = y + h + r * 0.5 + cone + r * 1.2,
        fs = Math.max(1.1, r * 0.8);
      fl.setAttribute(
        'position',
        new THREE.Float32BufferAttribute([x, fy, z, x, fy - fs * 0.6, z, x + fs * 1.5, fy - fs * 0.25, z], 3),
      );
      b.add('cloth', fl, 0, 0, 0, { color: 0xc02840 });
      const rows = Math.floor(h / 7);
      for (let i = 1; i <= rows; i++)
        for (let k = 0; k < 3; k++)
          if (rng() < 0.62) {
            const a = rng.range(-1.2, 1.2);
            b.box(
              'farwin',
              0.55 * Math.min(1.5, r * 0.3),
              1.9,
              0.3,
              x + Math.sin(a) * r,
              y + (i / (rows + 0.6)) * h + rng.range(-1, 1),
              z + Math.cos(a) * r,
              { ry: a },
            );
          }
    };
    const g = GATE_Z,
      gy = 5;
    // gatehouse
    const wall = (x: number, w: number, h: number, z: number, d = 5) => {
      b.box('brick', w, h, d, x, gy + h / 2 - 3, z, { color: W, scale: 0.2 });
      const n = Math.floor(w / 1.8);
      for (let i = 0; i < n; i++)
        b.box('brick', 1.0, 1.4, d + 0.4, x - w / 2 + (i + 0.5) * (w / n), gy + h - 2.4, z, { color: D, scale: 0.3 });
    };
    wall(-21, 32, 17, g - 2.5);
    wall(21, 32, 17, g - 2.5);
    b.box('brick', 13, 9, 6, 0, gy + 14.5, g - 2.5, { color: W, scale: 0.2 });
    for (const s of [-1, 1]) {
      tower(s * 7.8, g - 1.5, 3.1, 23, gy - 2, 12);
      tower(s * 24, g - 3, 4, 26, gy - 3);
      tower(s * 38, g - 6, 4.5, 30, gy - 3);
      this.circle(s * 7.8, g - 1.5, 3.5);
      this.obb(s * 24, g - 2, 14, 3);
    }
    // pointed gate arch
    for (let i = 0; i < 9; i++)
      for (const s of [-1, 1]) {
        const a0 = (i / 9) * 1.1,
          a1 = ((i + 1) / 9) * 1.1,
          f = (a: number): [number, number, number] => [s * (4.6 - (1 - Math.cos(a)) * 8.4), gy + 5 + Math.sin(a) * 6.2, g + 0.9];
        b.beam('gold', f(a0), f(a1), 0.5, 0.7, { color: 0xb08860 });
      }
    for (const s of [-1, 1]) b.box('gold', 0.55, 5.4, 0.7, s * 4.6, gy + 2.5, g + 0.9, { color: 0xb08860 });
    for (let i = -2; i <= 2; i++) b.box('farwin', 0.7, 3.6 - Math.abs(i) * 0.5, 0.3, i * 1.7, gy + 15, g + 0.6);
    P.window;
    for (const s of [-1, 1]) {
      b.add('banner', new THREE.PlaneGeometry(2.6, 6), s * 13.5, gy + 7.5, g + 0.25, { uv: 'keep' });
    }
    // the keep itself climbs behind the wall
    const mass = (x: number, z: number, w: number, h: number, d: number, y = gy) => {
      b.box('brick', w, h, d, x, y + h / 2, z, { color: W, scale: 0.13 });
      const cols = Math.floor(w / 3.4),
        rows = Math.floor(h / 8);
      for (let i = 0; i < cols; i++)
        for (let j = 0; j < rows; j++)
          if (rng() < 0.55)
            b.box('farwin', 0.8, 2.6, 0.3, x - w / 2 + (i + 0.5) * (w / cols), y + 5 + j * 8 + rng() * 2, z + d / 2 + 0.05);
    };
    mass(0, g - 34, 46, 34, 26);
    mass(0, g - 46, 28, 58, 22);
    mass(-34, g - 40, 24, 24, 22);
    mass(34, g - 40, 24, 26, 22);
    const T: [number, number, number, number][] = [
      [0, -48, 7.5, 86],
      [-13, -44, 4.6, 66],
      [13, -44, 4.6, 70],
      [-22, -30, 4.2, 46],
      [22, -30, 4.2, 49],
      [-8, -26, 3, 45],
      [8, -26, 3, 43],
      [-34, -36, 5, 40],
      [34, -36, 5, 42],
      [-46, -44, 4.5, 34],
      [47, -44, 4.5, 33],
      [-27, -52, 4, 58],
      [27, -52, 4, 56],
      [-60, -50, 5, 26],
      [61, -52, 5, 27],
      [-15, -24, 2.4, 36],
      [16, -24, 2.4, 35],
    ];
    for (const [x, z, r, h] of T) tower(x, g + z, r, h, gy - 2);
    const grp = b.build(this.mats, false);
    this.scene.add(grp);
    // portcullis
    const p = new Builder();
    for (let i = -4; i <= 4; i++) p.box('metal', 0.22, 10.5, 0.22, i * 1.02, 5, 0, { color: 0x4a4668 });
    for (let j = 0; j < 9; j++) p.box('metal', 9, 0.2, 0.2, 0, 0.6 + j * 1.15, 0.05, { color: 0x4a4668 });
    p.torus('gold', 1.3, 0.12, 0, 4.2, 0.2, { color: 0xc89850, ts: 24 });
    p.gem('gold', 0.5, 0, 4.2, 0.25, { color: 0xffd080 });
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * TAU;
      p.cone('gold', 0.12, 0.6, 4, Math.cos(a) * 1.65, 4.2 + Math.sin(a) * 1.65, 0.2, { rz: a - Math.PI / 2, color: 0xc89850 });
    }
    this.gate.group = p.build(this.mats);
    this.gate.group.position.set(0, gy - 0.4, g + 0.2);
    this.scene.add(this.gate.group);
    const portal = new THREE.Mesh(
      new THREE.PlaneGeometry(9.6, 12),
      new THREE.ShaderMaterial({
        uniforms: { uTime: time, k: { value: 0 } },
        vertexShader:
          'varying vec2 vUv; void main(){ vUv=uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
        fragmentShader:
          'varying vec2 vUv; uniform float uTime,k; void main(){ vec2 c = vUv-vec2(.5,.35); float r = length(c*vec2(1.,1.1)); float ray = .75+.25*sin(atan(c.y,c.x)*14.+uTime*.7); vec3 col = mix(vec3(.02,.015,.05), mix(vec3(.25,.08,.5), vec3(1.6,1.0,.9), smoothstep(.5,.0,r)*ray), k); gl_FragColor = vec4(col,1.); }',
      }),
    );
    portal.position.set(0, gy + 5.2, g - 2);
    this.scene.add(portal);
    this.gate.light = portal;
    this.updaters.push((dt) => {
      const G = this.gate;
      G.open += Math.sign(G.target - G.open) * Math.min(Math.abs(G.target - G.open), dt * 0.28);
      G.group.position.y = gy - 0.4 + G.open * 10.5;
      (portal.material as THREE.ShaderMaterial).uniforms.k.value = G.open;
      this.gateCol.on = G.open < 0.35;
    });
    for (const s of [-1, 1]) this.lamp(new THREE.Vector3(s * 5, gy + 3.5, g + 3), 0xff9040, 30, 16);
  }

  private nature(rng: Rng) {
    const S = this.scene,
      m = this.mats,
      clear = (x: number, z: number, r: number) => {
        if (Math.abs(x - pathX(z)) < 3.6 + r) return false;
        if (
          Math.abs(z - RIVER_Z) < 13 + r * 0.5 ||
          Math.hypot(x - pathX(PLAZA.z), z - PLAZA.z) < PLAZA.r + 1 + r ||
          (z < GATE_Z + 9 && Math.abs(x) < 50)
        )
          return false;
        for (const h of this.hearts) if (Math.hypot(x - h.p.x, z - h.p.z) < 1.8 + r) return false;
        const p = new THREE.Vector3(x, 0, z);
        for (const o of this.colliders)
          if (Math.hypot(p.x - o.x, p.z - o.z) < (o.kind === 'c' ? o.r : Math.hypot(o.hx, o.hz) * 0.85) + r) return false;
        return true;
      };
    const inst = (parts: Record<string, THREE.BufferGeometry>, list: { m: THREE.Matrix4; c?: THREE.Color }[], shadow = true) => {
      for (const k in parts) {
        const im = new THREE.InstancedMesh(parts[k], m[k], list.length);
        list.forEach((l, i) => {
          im.setMatrixAt(i, l.m);
          im.setColorAt(i, l.c ?? new THREE.Color(1, 1, 1));
        });
        im.castShadow = shadow;
        im.receiveShadow = true;
        im.computeBoundingSphere();
        S.add(im);
      }
    };
    const M = (x: number, y: number, z: number, s: number, ry: number, sy = s, rx = 0) =>
      new THREE.Matrix4().compose(
        new THREE.Vector3(x, y, z),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, 0)),
        new THREE.Vector3(s, sy, s),
      );
    // boulders
    const rocks: { m: THREE.Matrix4; c: THREE.Color }[][] = [[], [], []];
    for (let i = 0; i < 420; i++) {
      const z = rng.range(-236, 8),
        side = rng() > 0.5 ? 1 : -1,
        near = rng() < 0.45,
        x = pathX(z) + side * (near ? rng.range(5, 12) : rng.range(11, 30)),
        s = near ? rng.range(0.35, 1.25) : rng.range(0.8, 3.1);
      if (!clear(x, z, s)) continue;
      rocks[i % 3].push({
        m: M(x, land(x, z) - s * 0.05, z, s, rng() * TAU),
        c: new THREE.Color(rng.pick([0x7c6c94, 0x6c6088, 0x8a7698, 0x746a8c])),
      });
      if (s > 0.45) this.circle(x, z, s * 0.88);
    }
    rocks.forEach((l, i) => {
      const b = new Builder();
      b.add('rock', P.rockGeo(i + 1), 0, 0, 0, { scale: 0.6, smooth: true });
      const parts = b.merged();
      for (let c = 0; c < 3; c++)
        inst(
          parts,
          l.filter((_, k) => k % 3 === c),
        );
    });
    // bushes and broad-leaved trees share the same leafy clumps
    const kinds: { m: THREE.Matrix4; c: THREE.Color }[][] = [[], [], [], []];
    const clump = (k: number, x: number, y: number, z: number, s: number, sy = s) =>
      kinds[k].push({ m: M(x, y, z, s, rng() * TAU, sy), c: new THREE.Color(1, 1, 1).multiplyScalar(rng.range(0.82, 1.15)) });
    for (let i = 0; i < 200; i++) {
      const z = rng.range(-236, 6),
        side = rng() > 0.5 ? 1 : -1,
        x = pathX(z) + side * rng.range(4.8, 19),
        s = rng.range(0.6, 1.5);
      if (!clear(x, z, s * 0.7)) continue;
      clump(rng() < 0.72 ? (rng() < 0.6 ? 0 : 1) : 2, x, land(x, z) + s * 0.35, z, s);
      if (s > 0.8) this.circle(x, z, s * 0.6);
    }
    const tb = new Builder();
    const tree = (x: number, z: number, s: number, k: number) => {
      const y = land(x, z),
        h = 4.2 * s;
      tb.at(x, y, z, rng() * TAU, () => {
        tb.cyl('bark', 0.26 * s, 0.5 * s, h, 8, 0, h / 2 - 0.2, 0, { color: 0x6e4a4c, rz: 0.06 });
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * TAU + rng();
          tb.beam(
            'bark',
            [Math.cos(a) * 0.3 * s, 0.5 * s, Math.sin(a) * 0.3 * s],
            [Math.cos(a) * 1.1 * s, -0.25, Math.sin(a) * 1.1 * s],
            0.24 * s,
            0.24 * s,
            { color: 0x6e4a4c },
          );
        }
        for (let i = 0; i < 5; i++) {
          const a = (i / 5) * TAU + rng(),
            r = rng.range(1.1, 1.9) * s,
            yy = h * rng.range(0.95, 1.25),
            w = tb.world(Math.cos(a) * r, yy, Math.sin(a) * r);
          tb.beam('bark', [0, h * 0.66, 0], [Math.cos(a) * r, yy, Math.sin(a) * r], 0.2 * s, 0.2 * s, { color: 0x6e4a4c });
          clump(k, w.x, w.y, w.z, rng.range(1.25, 1.7) * s, 1.15 * s);
        }
        const w = tb.world(0, h * 1.42, 0);
        clump(k, w.x, w.y, w.z, 1.8 * s, 1.4 * s);
      });
      this.circle(x, z, 0.65 * s);
    };
    for (const [z, d, s, k] of [
      [-58, -8.4, 1.35, 1],
      [-33, 12, 1.2, 1],
      [-70, -14, 1.1, 0],
      [-90, 16.5, 1.1, 0],
      [-107, -17.5, 1.2, 3],
      [-133, 9.5, 1.15, 0],
      [-134, -10, 1.05, 3],
      [-159, -13, 1.1, 0],
      [-160, 13.5, 1.1, 0],
      [-196, -9.8, 1.25, 3],
      [-197, 10.5, 1.15, 0],
      [-214, -12, 1.2, 3],
      [-224, 14, 1.1, 3],
    ] as const) {
      const x = pathX(z) + d;
      if (clear(x, z, 0.7)) tree(x, z, s, k);
    }
    // giants of the dark wood at the start
    for (const [x, z, s] of [
      [-8.6, -7, 1.7],
      [9.4, -5, 1.9],
      [12.5, -19, 1.7],
      [-13, -21, 1.8],
      [-9, 6, 1.8],
      [8, 9, 1.8],
    ] as const) {
      const y = land(x, z);
      tb.at(x, y, z, x, () => {
        tb.cyl('bark', 0.4 * s, 0.85 * s, 15, 9, 0, 7, 0, { color: 0x5c3a44, scale: 0.35 });
        for (let i = 0; i < 7; i++) {
          const a = (i / 7) * TAU;
          tb.beam(
            'bark',
            [Math.cos(a) * 0.5 * s, 1.3 * s, Math.sin(a) * 0.5 * s],
            [Math.cos(a) * 1.7 * s, -0.4, Math.sin(a) * 1.7 * s],
            0.42 * s,
            0.42 * s,
            { color: 0x5c3a44 },
          );
        }
      });
      this.circle(x, z, 0.95 * s);
    }
    S.add(tb.build(m));
    const COL: [number, number][] = [
      [0x24502c, 0x8cc84a],
      [0x7a4a16, 0xf0c040],
      [0x4a5a1c, 0xd0cc40],
      [0x7a2a18, 0xf08038],
    ];
    kinds.forEach((l, i) => {
      const b = new Builder();
      P.leafClump(b, i * 7 + 2, 340, ...COL[i]);
      inst(b.merged(), l);
    });
    // pines: a wall of forest up both slopes
    const pines: { m: THREE.Matrix4; c: THREE.Color }[][] = [[], [], []];
    for (let i = 0; i < 1500; i++) {
      const z = rng.range(-300, 30),
        side = rng() > 0.5 ? 1 : -1,
        dist = 13 + Math.pow(rng(), 0.8) * 75,
        x = pathX(z) + side * dist;
      const s = rng.range(0.75, 1.9) * (dist < 20 ? 0.8 : 1);
      if (dist < 24 ? !clear(x, z, 1.4) : z < GATE_Z + 14 && Math.abs(x) < 72) continue;
      if (Math.abs(z - RIVER_Z) < 12) continue;
      pines[i % 3].push({
        m: M(x, land(x, z) - 0.3, z, s, rng() * TAU, s * rng.range(0.9, 1.35)),
        c: new THREE.Color(rng.range(0.7, 1.1), rng.range(0.85, 1.1), rng.range(0.8, 1.1)),
      });
      if (dist < 22) this.circle(x, z, 0.5);
    }
    for (const [x, z, s] of [
      [-8.6, -7, 2.3],
      [9.4, -5, 2.5],
      [12.5, -19, 2.2],
      [-13, -21, 2.3],
      [-9, 6, 2.3],
      [8, 9, 2.3],
    ])
      for (let k = 0; k < 1; k++)
        pines[0].push({ m: M(x, land(x, z) + 5.2, z, s, x, s * 0.9), c: new THREE.Color(0.62, 0.72, 0.8) });
    pines.forEach((l, i) => {
      const b = new Builder();
      P.pineGeo(b, i + 5, 6 + i, 14);
      const parts = b.merged();
      const near = l.filter((e) => new THREE.Vector3().setFromMatrixPosition(e.m).z > -110),
        far = l.filter((e) => !near.includes(e));
      inst(parts, near, true);
      inst(parts, far, false);
    });
  }

  private grassField(rng: Rng) {
    // one tuft: seven bent blades
    const pos: number[] = [],
      nor: number[] = [],
      h: number[] = [];
    for (let i = 0; i < 7; i++) {
      const a = rng() * TAU,
        r = rng() * 0.28,
        x = Math.cos(a) * r,
        z = Math.sin(a) * r,
        b = rng() * TAU,
        w = 0.034,
        H = rng.range(0.3, 0.7),
        lean = rng.range(0.08, 0.34),
        cx = Math.cos(b),
        cz = Math.sin(b),
        lx = -cz * lean,
        lz = cx * lean;
      const A = [x - cx * w, 0, z - cz * w],
        B = [x + cx * w, 0, z + cz * w],
        C = [x - cx * w * 0.75 + lx * 0.35, H * 0.55, z - cz * w * 0.75 + lz * 0.35],
        D = [x + cx * w * 0.75 + lx * 0.35, H * 0.55, z + cz * w * 0.75 + lz * 0.35],
        E = [x + lx, H, z + lz];
      for (const v of [A, B, D, A, D, C, C, D, E]) {
        pos.push(...v);
        nor.push(0, 1, 0);
        h.push(v[1] / 0.85);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute('h', new THREE.Float32BufferAttribute(h, 1));
    const mat = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide });
    mat.onBeforeCompile = (s) => {
      s.uniforms.uTime = time;
      s.vertexShader =
        'attribute float h; varying float vH; uniform float uTime;\n' +
        s.vertexShader.replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
        vH = h; vec2 ip = instanceMatrix[3].xz; float w = sin(uTime*1.7 + ip.x*.35 + ip.y*.28) + .5*sin(uTime*3.1 + ip.x*1.3); transformed.xz += vec2(.075,.05)*w*h*h;
        float far = distance((modelMatrix*instanceMatrix[3]).xyz, cameraPosition); transformed *= 1. - smoothstep(48., 66., far);`,
        );
      s.fragmentShader =
        'varying float vH;\n' +
        s.fragmentShader
          .replace(
            '#include <color_fragment>',
            `#include <color_fragment>\n diffuseColor.rgb *= mix(vec3(.10,.17,.06), vec3(.52,.64,.22), vH);`,
          )
          .replace('float faceDirection = gl_FrontFacing ? 1.0 : - 1.0;', 'float faceDirection = 1.0;');
    };
    const bins = new Map<number, { m: THREE.Matrix4; c: THREE.Color }[]>(),
      fl = new Map<number, { m: THREE.Matrix4; c: THREE.Color }[]>();
    const n = Math.round(30000 * this.q.grass),
      P2 = new THREE.Vector3(),
      Q = new THREE.Quaternion(),
      up = new THREE.Vector3(0, 1, 0),
      nrm = new THREE.Vector3();
    const plaza = pathX(PLAZA.z);
    const add = (bin: typeof bins, x: number, z: number, s: number, sy: number, c: THREE.Color) => {
      const k = Math.floor(z / 14);
      if (!bin.has(k)) bin.set(k, []);
      const y = land(x, z),
        e = 0.5;
      nrm.set(land(x - e, z) - land(x + e, z), 2 * e, land(x, z - e) - land(x, z + e)).normalize();
      Q.setFromUnitVectors(up, nrm).multiply(new THREE.Quaternion().setFromAxisAngle(up, rng() * TAU));
      bin.get(k)!.push({ m: new THREE.Matrix4().compose(P2.set(x, y - 0.03, z), Q, new THREE.Vector3(s, sy, s)), c });
    };
    const ok = (x: number, z: number) =>
      Math.hypot(x - plaza, z - PLAZA.z) > PLAZA.r - 1.4 &&
      Math.abs(z - RIVER_Z) > 12.4 &&
      !(z < -224 && Math.abs(x) < 6.4) &&
      !(z < GATE_Z + 1);
    for (let i = 0; i < n; i++) {
      const z = rng.range(-240, 9),
        side = rng() > 0.5 ? 1 : -1,
        d = 2.35 + Math.pow(rng(), 1.5) * 21,
        x = pathX(z) + side * d;
      if (!ok(x, z)) continue;
      const dens = fbm2(x * 0.16, z * 0.16);
      if (dens < 0.34 && d > 4) continue;
      const s = rng.range(0.7, 1.25),
        hot = noise2(x * 0.1, z * 0.1);
      add(
        bins,
        x,
        z,
        s,
        s * rng.range(0.7, 1.35) * (d < 3.2 ? 0.55 : 1),
        new THREE.Color().setHSL(lerp(0.27, 0.17, hot), 0.0, 1).lerp(new THREE.Color(hot > 0.5 ? 0xffe28a : 0xa8e0a0), 0.5),
      );
    }
    for (const [k, l] of bins) {
      const im = new THREE.InstancedMesh(g, mat, l.length);
      l.forEach((e, i) => {
        im.setMatrixAt(i, e.m);
        im.setColorAt(i, e.c);
      });
      im.receiveShadow = true;
      im.computeBoundingSphere();
      this.scene.add(im);
      this.updaters.push((_d, _t, cam) => {
        im.visible = Math.abs(cam.position.z - (k + 0.5) * 14) < 76;
      });
    }
    // flowers
    const f = new THREE.BufferGeometry(),
      fp: number[] = [],
      fc: number[] = [];
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * TAU,
        b = ((i + 1) / 5) * TAU,
        r = 0.105,
        y = 0.36;
      fp.push(0, y - 0.03, 0, Math.cos(b) * r, y + 0.03, Math.sin(b) * r, Math.cos(a) * r, y + 0.03, Math.sin(a) * r);
      for (let k = 0; k < 3; k++) fc.push(1, 1, 1);
    }
    fp.push(-0.012, 0, 0, 0.012, 0, 0, 0, 0.36, 0);
    for (let k = 0; k < 3; k++) fc.push(0.15, 0.3, 0.1);
    f.setAttribute('position', new THREE.Float32BufferAttribute(fp, 3));
    f.setAttribute('color', new THREE.Float32BufferAttribute(fc, 3));
    f.computeVertexNormals();
    const cols = [0xffe9c8, 0xf4c838, 0xe85a30, 0xa060e0, 0xffffff];
    for (let i = 0; i < 1500; i++) {
      const cz = rng.range(-238, 6),
        cx = pathX(cz) + (rng() > 0.5 ? 1 : -1) * (3 + rng() * 11),
        c = new THREE.Color(rng.pick(cols));
      for (let k = 0; k < 3; k++) {
        const x = cx + rng.range(-1, 1),
          z = cz + rng.range(-1, 1);
        if (Math.abs(x - pathX(z)) > 2.6 && ok(x, z)) add(fl, x, z, rng.range(0.8, 1.5), rng.range(0.7, 1.4), c);
      }
    }
    const fm = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, emissive: 0x111111 });
    for (const [k, l] of fl) {
      const im = new THREE.InstancedMesh(f, fm, l.length);
      l.forEach((e, i) => {
        im.setMatrixAt(i, e.m);
        im.setColorAt(i, e.c);
      });
      im.computeBoundingSphere();
      this.scene.add(im);
      this.updaters.push((_d, _t, cam) => {
        im.visible = Math.abs(cam.position.z - (k + 0.5) * 14) < 50;
      });
    }
  }

  /** Slanted beams of light between the trees. */
  private shafts() {
    const g = new THREE.CylinderGeometry(0.7, 2.6, 26, 10, 1, true);
    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      uniforms: { uTime: time },
      vertexShader:
        'varying vec2 vUv; varying float f; void main(){ vUv=uv; vec4 m = modelViewMatrix*vec4(position,1.); f = pow(abs(dot(normalize(normalMatrix*normal), normalize(-m.xyz))),2.) * smoothstep(3.,12.,-m.z); gl_Position = projectionMatrix*m; }',
      fragmentShader:
        'varying vec2 vUv; varying float f; uniform float uTime; void main(){ float a = f*smoothstep(0.,.35,vUv.y)*smoothstep(1.,.7,vUv.y)*(.8+.2*sin(uTime*.6+vUv.x*12.)); gl_FragColor = vec4(vec3(.95,.72,.42)*a*.105, 1.); }',
    });
    for (const [z, d] of [
      [-14, 6],
      [-29, -7],
      [-52, 6],
      [-66, 5],
      [-95, -7],
      [-128, 7],
      [-150, -8],
      [-205, 8],
      [-222, -9],
    ]) {
      const m = new THREE.Mesh(g, mat);
      const x = pathX(z) + d;
      m.position.set(x + 5, land(x, z) + 9, z - 2.6);
      m.rotation.set(0.28, 0, -0.62);
      this.scene.add(m);
    }
  }

  /** The red dragon that circles the castle. */
  private makeDragon() {
    const b = new Builder(),
      R = 0x8a2030,
      D = 0x4a1424;
    b.at(0, 0, 0, 0, () => {
      b.ball('plain', 1, 0, 0, 0, { sx: 0.8, sy: 0.75, sz: 2.4, color: R });
      for (let i = 0; i < 9; i++)
        b.cone('plain', 0.62 - i * 0.06, 1.3, 6, 0, Math.sin(i * 0.5) * 0.15, -2.2 - i * 0.95, {
          rx: -Math.PI / 2,
          color: i & 1 ? R : D,
        });
      for (let i = 0; i < 5; i++)
        b.cyl('plain', 0.42 - i * 0.03, 0.5 - i * 0.03, 0.8, 7, 0, 0.3 + i * 0.26, 2.2 + i * 0.6, { rx: 1.2, color: R });
      b.box('plain', 0.6, 0.5, 1.3, 0, 1.75, 5.4, { color: R });
      for (const s of [-1, 1]) {
        b.cone('plain', 0.13, 1.1, 5, s * 0.28, 2.2, 4.6, { rx: -1.1, color: 0xd8b090 });
        b.ball('red', 0.09, s * 0.3, 1.85, 5.6);
      }
    });
    const body = b.build(this.mats, false);
    this.dragon.add(body);
    const wing = (s: number) => {
      const w = new Builder(),
        pts = [
          [0, 0, 1.2],
          [3.4, 0.5, 1.9],
          [7.4, 0, 0.6],
          [6.3, -0.1, -1.6],
          [4.6, 0, -1.1],
          [3.6, -0.1, -2.6],
          [2.1, 0, -1.5],
          [0.2, 0, -1.8],
        ];
      const pos: number[] = [];
      for (let i = 1; i < pts.length - 1; i++) {
        pos.push(...pts[0], ...pts[i], ...pts[i + 1]);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute(
        'position',
        new THREE.Float32BufferAttribute(
          pos.map((v, i) => (i % 3 === 0 ? v * s : v)),
          3,
        ),
      );
      w.add('cloth', g, 0, 0, 0, { color: 0xa83040 });
      w.beam('plain', [0, 0, 1.2], [3.4 * s, 0.5, 1.9], 0.3, 0.3, { color: D });
      w.beam('plain', [3.4 * s, 0.5, 1.9], [7.4 * s, 0, 0.6], 0.2, 0.2, { color: D });
      const grp = w.build(this.mats, false);
      grp.position.set(s * 0.6, 0.5, 0);
      this.dragon.add(grp);
      return grp;
    };
    const L = wing(-1),
      R2 = wing(1);
    this.scene.add(this.dragon);
    this.updaters.push((_dt, t) => {
      const a = t * 0.13,
        r = 62;
      this.dragon.position.set(Math.cos(a) * r * 0.9, 50 + Math.sin(t * 0.21) * 9, -170 + Math.sin(a) * r);
      this.dragon.rotation.set(Math.cos(t * 0.21) * 0.15, -a, 0.35, 'YXZ');
      const f = Math.sin(t * 2.6) * 0.55;
      L.rotation.z = -f - 0.1;
      R2.rotation.z = f + 0.1;
    });
  }
}
