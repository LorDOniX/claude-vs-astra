import * as THREE from 'three';
import { Builder } from '../gfx/builder';
import { hexFloor, lightPools } from '../gfx/textures';
import { Mats, time } from '../gfx/materials';
import { motes } from '../gfx/fx';
import { clamp, damp, lerp, makeRng, TAU } from '../core/util';
import { Chest, Loot, Token } from './finds';
import { Folk } from '../actors/folk';
import { Bell, Collider, GlassHeart, World } from './world';

/** Nave runs along -Z, two side galleries, a crossing with three bells, stairs, then the round choir. */
export const K = {
  hw: 15,
  crossZ: -66,
  gateZ: -84,
  stair0: -88,
  stair1: -102,
  choirY: 5,
  choirZ: -130,
  choirR: 25,
  galleryZ: -30,
  galHalf: 9,
  galX: 34,
  wallH: 21,
};
type P3 = [number, number, number];

export class SunWheel {
  group = new THREE.Group();
  spin = 0;
  turned = false;
  center = new THREE.Vector3();
  private a = 0;
  private mat = new THREE.MeshBasicMaterial({ color: 0x802020 });
  constructor(
    mats: Mats,
    public name: string,
  ) {
    const b = new Builder();
    b.torus('gold', 1.5, 0.13, 0, 0, 0, { color: 0xc88a48, ts: 32 });
    b.cyl('gold', 0.42, 0.42, 0.35, 10, 0, 0, 0, { rx: Math.PI / 2, color: 0xe0a850 });
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU;
      b.beam('gold', [Math.cos(a) * 0.3, Math.sin(a) * 0.3, 0], [Math.cos(a) * 1.5, Math.sin(a) * 1.5, 0], 0.1, 0.1, {
        color: 0xb87c40,
      });
      b.cone('gold', 0.14, 0.6, 5, Math.cos(a) * 1.85, Math.sin(a) * 1.85, 0, { rz: a - Math.PI / 2, color: 0xe0a850 });
    }
    b.torus('w', 1.12, 0.05, 0, 0, 0.06, { ts: 32 });
    b.gem('w', 0.34, 0, 0, 0.2);
    this.group.add(b.build({ ...mats, w: this.mat }));
  }
  turn() {
    if (this.turned) return false;
    this.turned = true;
    this.spin = 9;
    return true;
  }
  update(dt: number, t: number) {
    this.spin = damp(this.spin, this.turned ? 0.5 : 0, 0.9, dt);
    this.a += this.spin * dt;
    this.group.rotation.z = this.a;
    const k = this.turned ? 2 : 0.7 + 0.25 * Math.sin(t * 2.4);
    this.mat.color.setRGB(this.turned ? 1.4 * k : 1.7 * k, this.turned ? 0.8 * k : 0.12 * k, 0.16 * k);
  }
}

export class Seal {
  group = new THREE.Group();
  alive = false;
  hp = 2;
  center = new THREE.Vector3();
  flash = 0;
  private mat = new THREE.MeshBasicMaterial({ color: 0xff2030 });
  constructor(x: number, y: number, z: number) {
    const b = new Builder();
    b.gem('w', 0.85, 0, 0, 0, { sy: 1.7 });
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * TAU;
      b.gem('w', 0.26, Math.cos(a) * 1.35, Math.sin(i * 2) * 0.4, Math.sin(a) * 1.35, { sy: 1.8 });
    }
    b.torus('w', 1.5, 0.03, 0, 0, 0, { rx: Math.PI / 2, ts: 36 });
    this.group.add(b.build({ w: this.mat }, false));
    this.group.position.set(x, y, z);
    this.center.set(x, y, z);
    this.group.visible = false;
  }
  update(dt: number, t: number) {
    this.group.visible = this.alive;
    this.flash = damp(this.flash, 0, 6, dt);
    this.group.rotation.y = t * 1.1;
    const k = 1.3 + Math.sin(t * 5) * 0.25 + this.flash * 3;
    this.mat.color.setRGB(1.6 * k, 0.1 * k + this.flash, 0.2 * k + this.flash);
    this.group.position.y = this.center.y + Math.sin(t * 1.7 + this.center.x) * 0.2;
  }
}

export class Keep extends World {
  wheels: SunWheel[] = [];
  seals: Seal[] = [];
  chimes: Bell[] = [];
  lastBell!: Bell;
  gate = { open: 0, target: 0 };
  arenaGate = { open: 1, target: 1 };
  private reflect = {
    rt: new THREE.WebGLRenderTarget(640, 360, { type: THREE.HalfFloatType }),
    cam: new THREE.PerspectiveCamera(),
    m: { value: new THREE.Matrix4() },
    y: { value: 0 },
    on: { value: 1 },
  };
  floors: THREE.Mesh[] = [];
  constructor(private mats: Mats) {
    super();
    const S = this.scene;
    S.fog = new THREE.FogExp2(0x3c2c84, 0.0135);
    S.background = new THREE.Color(0x140e2a);
    S.add(new THREE.HemisphereLight(0x9a88f0, 0x7a4aa0, 2.9));
    this.sun.color.set(0xb090ff);
    this.sun.intensity = 2.2;
    this.sun.position.set(20, 40, 14);
    S.add(this.sun, this.sun.target);
    this.start = { x: 0, z: 4, yaw: 0 };
    this.floor();
    this.walls();
    this.choir();
    this.furniture();
    this.puzzle();
    this.finishFlames();
    S.add(motes(150, new THREE.Color(1.1, 0.9, 1.3), new THREE.Vector3(40, 16, 40)));
    const E = (kind: 'knight' | 'chorister' | 'guard', x: number, z: number, group = '') =>
      this.spawns.push({ kind, x, z, yaw: 0, group });
    E('knight', 1.5, -21);
    E('chorister', -5, -33);
    E('chorister', 26, -31, 'east');
    E('knight', 22, -28, 'east');
    E('guard', -23, -30, 'west');
    for (const [kind, x, z, group] of [
      ['knight', -5, -46, ''],
      ['chorister', 5, -52, ''],
      ['knight', -26, -34, 'west'],
    ] as const)
      this.spawns.push({ kind, x, z, yaw: 0, group, plus: 1 });
    const at = (x: number, z: number) => new THREE.Vector3(x, 0, z);
    this.folk.push(new Folk(mats, this, 'lucie', at(-11.4, -14.5), Math.PI / 2));
    const chest = (x: number, z: number, ry: number, loot: Loot, sealed = false) => {
      const c = new Chest(mats, this, at(x, z), ry, loot, sealed);
      this.chests.push(c);
      this.lamp(c.center.clone().add(new THREE.Vector3(0, 0.9, 0)), 0xffb050, 9, 7);
    };
    chest(12.2, -3, -Math.PI / 2, 5);
    chest(28.2, -35.2, 0, 'breaker', true);
    for (const [x, z] of [
      [11.4, -45],
      [27, -25.4],
      [-27, -35],
    ])
      this.tokens.push(new Token(mats, this, 'voice', at(x, z)));
  }
  ground(_x: number, z: number) {
    return K.choirY * clamp((K.stair0 - z) / (K.stair0 - K.stair1));
  }
  confine(p: THREE.Vector3) {
    p.z = Math.min(p.z, 6.5);
    if (p.z < K.stair1 - 3.2) {
      const dx = p.x,
        dz = p.z - K.choirZ,
        d = Math.hypot(dx, dz),
        R = K.choirR - 1.6;
      if (d > R && !(Math.abs(p.x) < 5 && p.z > K.choirZ + 20)) {
        p.x = (dx / d) * R;
        p.z = K.choirZ + (dz / d) * R;
      }
    }
  }

  private floor() {
    const hex = hexFloor(),
      pools = lightPools(5),
      R = this.reflect;
    const mk = (g: THREE.BufferGeometry, y: number, pool: number) => {
      const m = new THREE.MeshLambertMaterial({ color: 0xffffff });
      m.onBeforeCompile = (s) => {
        Object.assign(s.uniforms, {
          tH: { value: hex },
          tP: { value: pools },
          tR: { value: R.rt.texture },
          uRM: R.m,
          uOn: R.on,
          uRY: R.y,
          uTime: time,
          uPool: { value: pool },
          uY: { value: y },
        });
        s.vertexShader =
          'varying vec3 vW; varying vec4 vR; uniform mat4 uRM;\n' +
          s.vertexShader.replace(
            '#include <begin_vertex>',
            '#include <begin_vertex>\n vW = (modelMatrix*vec4(position,1.)).xyz; vR = uRM*vec4(vW,1.);',
          );
        s.fragmentShader =
          'varying vec3 vW; varying vec4 vR; uniform sampler2D tH,tP,tR; uniform float uOn,uTime,uPool,uRY,uY;\n' +
          s.fragmentShader
            .replace('#include <map_fragment>', 'vec3 hx = texture2D(tH, vW.xz*.105).rgb; diffuseColor.rgb = hx*1.25;')
            .replace(
              '#include <opaque_fragment>',
              `
            vec3 pl = texture2D(tP, vec2(vW.x/34.+.5, vW.z/64.)).rgb; pl = pl*pl*2.6 + pl*.22;
            outgoingLight += pl * (0.25 + hx*2.6) * uPool * (.9+.1*sin(uTime*.5+vW.x*.3+vW.z*.2));
            float fr = pow(1.-clamp(dot(normalize(cameraPosition-vW), vec3(0.,1.,0.)),0.,1.), 2.2);
            if(uOn>.5 && abs(uRY-uY)<.1){ vec2 u = vR.xy/vR.w*.5+.5; vec2 j = (hx.rg-.28)*.05; vec3 r = vec3(0.); for(int i=-2;i<=2;i++) r += min(texture2D(tR, u + j + vec2(0., float(i)*.012)).rgb, vec3(3.)); outgoingLight += r/5. * mix(.16,.75,fr) * (.4+hx*1.6); }
            #include <opaque_fragment>`,
            );
      };
      const f = new THREE.Mesh(g, m);
      f.receiveShadow = true;
      this.scene.add(f);
      this.floors.push(f);
    };
    const nave = new THREE.PlaneGeometry(110, 118);
    nave.rotateX(-Math.PI / 2);
    nave.translate(0, 0, -40);
    mk(nave, 0, 1);
    const ch = new THREE.CircleGeometry(K.choirR + 1, 48);
    ch.rotateX(-Math.PI / 2);
    ch.translate(0, K.choirY, K.choirZ);
    mk(ch, K.choirY, 1.25);
    const ap = new THREE.PlaneGeometry(12, 8);
    ap.rotateX(-Math.PI / 2);
    ap.translate(0, K.choirY - 0.005, K.stair1 - 3.6);
    mk(ap, K.choirY, 1);
  }
  /** Draws the hall mirrored in the floor; the floor shader samples it. */
  renderReflection(r: THREE.WebGLRenderer, cam: THREE.PerspectiveCamera, on: boolean) {
    const R = this.reflect;
    R.on.value = on ? 1 : 0;
    if (!on) return;
    const y = cam.position.z < K.stair1 + 4 ? K.choirY : 0;
    R.y.value = y;
    const c = R.cam;
    c.fov = cam.fov;
    c.aspect = cam.aspect;
    c.near = 0.1;
    c.far = 260;
    c.updateProjectionMatrix();
    const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion),
      up = new THREE.Vector3(0, 1, 0).applyQuaternion(cam.quaternion);
    c.position.set(cam.position.x, 2 * y - cam.position.y, cam.position.z);
    c.up.set(-up.x, up.y, -up.z);
    c.lookAt(c.position.x + dir.x, c.position.y - dir.y, c.position.z + dir.z);
    c.updateMatrixWorld();
    R.m.value.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse);
    const vis = this.floors.map((f) => f.visible);
    this.floors.forEach((f) => (f.visible = false));
    const au = r.shadowMap.autoUpdate;
    r.shadowMap.autoUpdate = false;
    const ac = r.autoClear;
    r.autoClear = true;
    // everything below the floor plane would show up as a false reflection
    r.clippingPlanes = [new THREE.Plane(new THREE.Vector3(0, 1, 0), -y - 0.02)];
    r.setRenderTarget(R.rt);
    r.render(this.scene, c);
    r.setRenderTarget(null);
    r.clippingPlanes = [];
    r.shadowMap.autoUpdate = au;
    r.autoClear = ac;
    this.floors.forEach((f, i) => (f.visible = vis[i]));
  }

  private pillar(b: Builder, x: number, z: number, y: number, h: number, r = 1.15) {
    b.cyl('brick', r, r, h, 12, x, y + h / 2, z, { color: 0xa79ac8, scale: 0.42 });
    b.cyl('brick', r * 1.35, r * 1.5, 0.7, 12, x, y + 0.35, z, { color: 0x7a6ca4, scale: 0.42 });
    for (const yy of [0.8, 4.6, h - 1.2]) b.cyl('gold', r * 1.14, r * 1.14, 0.2, 12, x, y + yy, z, { color: 0xd09050 });
    b.cyl('brick', r * 1.6, r * 1.05, 1.0, 12, x, y + h - 0.4, z, { color: 0x7a6ca4, scale: 0.42 });
    this.circle(x, z, r * 1.35);
  }
  /** Pointed rib between two points. */
  private rib(b: Builder, a: P3, c: P3, rise: number, w: number, mat = 'brick', color = 0x6c5f98) {
    const n = 7,
      mid: P3 = [(a[0] + c[0]) / 2, Math.max(a[1], c[1]) + rise, (a[2] + c[2]) / 2];
    const f = (p: P3, t: number): P3 => {
      const s = Math.sin((t * Math.PI) / 2),
        q = 1 - Math.cos((t * Math.PI) / 2);
      return [lerp(p[0], mid[0], q), lerp(p[1], mid[1], s), lerp(p[2], mid[2], q)];
    };
    for (const p of [a, c])
      for (let i = 0; i < n; i++) b.beam(mat, f(p, i / n), f(p, (i + 1.06) / n), w, w, { color, scale: 0.5 });
  }
  private glassWindow(b: Builder, x: number, y: number, z: number, ry: number, w: number, h: number, kind: number) {
    b.at(x, y, z, ry, () => {
      b.add(['glassA', 'glassB', 'glassC'][kind % 3], new THREE.PlaneGeometry(w, h), 0, h / 2, 0.06, { uv: 'keep' });
      for (const s of [-1, 1])
        b.box('brick', 0.34, h * 0.76, 0.5, s * (w / 2 + 0.12), h * 0.38, 0.05, { color: 0x5b5086, scale: 0.6 });
      b.box('gold', w + 1, 0.3, 0.7, 0, -0.1, 0.1, { color: 0xb07a48 });
      this.rib(b, [-w / 2 - 0.12, h * 0.75, 0.05], [w / 2 + 0.12, h * 0.75, 0.05], h * 0.26, 0.34, 'brick', 0x5b5086);
    });
  }
  private candles(b: Builder, x: number, y: number, z: number, blue = false, s = 1) {
    b.at(
      x,
      y,
      z,
      x + z,
      () => {
        b.cyl('brick', 0.55, 0.75, 0.3, 8, 0, 0.15, 0, { color: 0x6a5c94 });
        b.cyl('brick', 0.32, 0.42, 1.0, 8, 0, 0.75, 0, { color: 0x6a5c94, scale: 0.7 });
        b.cyl('gold', 0.68, 0.5, 0.16, 8, 0, 1.3, 0, { color: 0xc88a48 });
        for (let i = 0; i < 9; i++) {
          const a = (i / 9) * TAU,
            r = i % 3 ? 0.55 : 0.4;
          b.cone('plain', 0.085, 0.45 + (i % 3) * 0.1, 5, Math.cos(a) * r, 1.55, Math.sin(a) * r, { color: 0xfff0dc });
        }
      },
      0,
      0,
      s,
    );
    this.flames.push({ p: new THREE.Vector3(x, y + 1.36 * s, z), s: 0.95 * s, blue });
    this.circle(x, z, 0.7 * s);
    this.lamp(new THREE.Vector3(x, y + 2.1 * s, z), blue ? 0x3a90ff : 0xff7a34, 30, 13, 0.18);
  }

  private walls() {
    const b = new Builder(),
      H = K.wallH,
      col = 0x6d5f9a;
    const wall = (x: number, z: number, hx: number, hz: number, h = H, y = 0) => {
      b.box('brick', hx * 2, h, hz * 2, x, y + h / 2, z, { color: col, scale: 0.2 });
      if (y < 2) this.obb(x, z, hx, hz);
    };
    const g = K.galleryZ,
      gh = 5;
    for (const s of [-1, 1]) {
      const X = s * (K.hw + 0.6);
      // nave walls leave an opening for the galleries
      wall(X, (8 + g + gh) / 2, 0.6, (8 - (g + gh)) / 2);
      wall(X, (g - gh + K.gateZ - 2) / 2, 0.6, (g - gh - K.gateZ + 2) / 2);
      wall(X, g, 0.6, gh, H - 8, 8);
      this.rib(b, [s * (K.hw - 0.05), 4.2, g - gh], [s * (K.hw - 0.05), 4.2, g + gh], 4.6, 0.7, 'gold', 0xc48a50);
      for (const t of [-1, 1]) b.box('gold', 0.7, 4.3, 0.7, s * (K.hw - 0.05), 2.1, g + t * gh, { color: 0xc48a50 });
      // galleries: libraries lit by lamps
      const gx = s * ((K.hw + K.galX) / 2 + 0.6),
        hx = (K.galX - K.hw) / 2;
      wall(gx, g - K.galHalf - 0.5, hx, 0.5, 9);
      wall(gx, g + K.galHalf + 0.5, hx, 0.5, 9);
      wall(s * (K.galX + 0.9), g, 0.5, K.galHalf + 1, 9);
      b.box('brick', hx * 2 + 2, 0.5, K.galHalf * 2 + 2, gx, 9.2, g, { color: 0x40366a, scale: 0.2 });
      for (const t of [-1, 1])
        for (let i = 0; i < 4; i++)
          this.shelf(b, s * (K.hw + 4.4 + i * 4), g + t * (K.galHalf - 0.5), t > 0 ? Math.PI : 0, i * 5 + (s > 0 ? 3 : 0) + t);
      const w = new SunWheel(this.mats, s > 0 ? 'East' : 'West');
      w.group.position.set(s * (K.galX + 0.1), 3.4, g);
      const holder = new THREE.Group();
      holder.position.copy(w.group.position);
      holder.rotation.y = (-s * Math.PI) / 2;
      w.group.position.set(0, 0, 0);
      holder.add(w.group);
      this.scene.add(holder);
      w.center.set(s * (K.galX + 0.1), 3.4, g);
      this.wheels.push(w);
      this.lamp(w.center.clone().add(new THREE.Vector3(-s * 1.6, 0, 0)), 0xff6a40, 34, 15);
      for (const t of [-1, 1]) this.candles(b, s * (K.galX - 1.8), 0, g + t * 6, false, 0.9);
      for (let z = 0; z > K.gateZ + 4; z -= 12) {
        if (Math.abs(z - g) > 8) {
          this.glassWindow(b, s * (K.hw - 0.02), 4.6, z, (-s * Math.PI) / 2, 4.6, 12.5, Math.round(-z / 12) + (s > 0 ? 1 : 0));
        }
      }
    }
    wall(0, 8.6, K.hw + 1, 0.6);
    // entrance doors behind the player
    b.box('wood', 6, 8, 0.4, 0, 4, 7.9, { color: 0x5a3040 });
    this.rib(b, [-3.2, 6, 7.7], [3.2, 6, 7.7], 4, 0.6, 'gold', 0xc48a50);
    // pillars, ribs and vault
    const zs = [3, -9, -21, -39, -51, -81];
    const pz = [3, -9, -21, -39, -51];
    for (const z of pz)
      for (const s of [-1, 1]) {
        this.pillar(b, s * 9.4, z, 0, 15);
        this.rib(b, [s * 9.4, 15, z], [s * K.hw, 14, z], 2, 0.5);
        b.add('banner', new THREE.PlaneGeometry(2.2, 5.6), s * 8.1, 10.2, z, { uv: 'keep', ry: (-s * Math.PI) / 2 });
        if (z !== -21 && z !== -39) this.candles(b, s * 7.0, 0, z + 1.6, z === -9 && s > 0);
      }
    for (const z of zs) this.rib(b, [-9.4, 15, z], [9.4, 15, z], 7.5, 0.75);
    for (let i = 0; i < pz.length - 1; i++)
      for (const s of [-1, 1]) this.rib(b, [s * 9.4, 13.5, pz[i]], [s * 9.4, 13.5, pz[i + 1]], 4.5, 0.6);
    b.box('brick', K.hw * 2 + 4, 0.6, 100, 0, 23.4, -40, { color: 0x2c2450, scale: 0.12 });
    for (const z of [-15, -45]) this.chandelier(b, 0, 13.5, z, 2.2);
    // screen wall with the grille
    for (const s of [-1, 1]) {
      wall(s * (K.hw / 2 + 2.4), K.gateZ, K.hw / 2 - 1.8, 0.9);
      this.glassWindow(b, s * 8.6, 5, K.gateZ + 0.95, 0, 3.8, 11, s > 0 ? 2 : 0);
      this.pillar(b, s * 4.7, K.gateZ + 0.9, 0, 12, 0.6);
      this.candles(b, s * 6.4, 0, K.gateZ + 3);
    }
    b.box('brick', 9.4, H - 11, 1.8, 0, 11 + (H - 11) / 2, K.gateZ, { color: col, scale: 0.2 });
    this.rib(b, [-4.3, 6.5, K.gateZ + 1], [4.3, 6.5, K.gateZ + 1], 5, 0.7, 'gold', 0xc48a50);
    b.add('rose', new THREE.CircleGeometry(3.1, 40), 0, 16, K.gateZ + 1.0, { uv: 'keep' });
    b.torus('gold', 3.2, 0.2, 0, 16, K.gateZ + 1.0, { color: 0xb07a48, ts: 40 });
    // stairs and their walls
    const n = 22;
    for (let i = 0; i < n; i++) {
      const z = lerp(K.stair0, K.stair1, (i + 0.5) / n),
        y = K.choirY * ((i + 1) / n);
      b.box('brick', 9.6, y, (K.stair0 - K.stair1) / n + 0.02, 0, y / 2, z, { color: 0x8a7cb4, scale: 0.33 });
      b.box('cloth', 3.4, 0.03, (K.stair0 - K.stair1) / n, 0, y + 0.02, z, { color: 0x8a1c3c });
    }
    for (const s of [-1, 1]) {
      wall(s * 5.3, -96, 0.6, 11.5, 17);
      for (const z of [-91, -99]) {
        b.at(s * 4.6, this.ground(0, z) + 3, z, (-s * Math.PI) / 2, () => {
          b.cyl('gold', 0.3, 0.12, 0.3, 8, 0, 0, 0.2, { color: 0xc88a48 });
        });
        const p = new THREE.Vector3(s * 4.35, this.ground(0, z) + 3.1, z);
        this.flames.push({ p, s: 0.8 });
        this.lamp(p.clone().add(new THREE.Vector3(-s * 0.4, 0.6, 0)), 0xff7a34, 22, 11, 0.18);
      }
    }
    b.box('brick', 12, 0.6, 24, 0, 17.2, -96, { color: 0x2c2450, scale: 0.12 });
    for (const z of [-90, -96, -102]) this.rib(b, [-4.8, 11, z], [4.8, 11, z], 4.6, 0.5);
    this.inlay();
    this.scene.add(b.build(this.mats));
    const h = new GlassHeart(this.mats, new THREE.Vector3(-K.galX + 3.6, 0, K.galleryZ + 7));
    this.hearts.push(h);
    this.scene.add(h.group);
    this.lamp(h.p.clone().add(new THREE.Vector3(0, 1.3, 0)), 0x30e8b0, 12, 8);
  }
  private shelf(b: Builder, x: number, z: number, ry: number, seed: number) {
    const r = makeRng(seed * 77 + 5);
    b.at(x, 0, z, ry, () => {
      b.box('wood', 3.6, 5.4, 0.12, 0, 2.7, -0.4, { color: 0x3c2438 });
      for (const s of [-1, 1]) b.box('wood', 0.16, 5.6, 0.8, s * 1.8, 2.8, 0, { color: 0x5a3440 });
      for (let j = 0; j < 6; j++) {
        b.box('wood', 3.6, 0.1, 0.8, 0, 0.3 + j, 0, { color: 0x5a3440 });
        if (j === 5) break;
        let px = -1.65;
        while (px < 1.6) {
          const w = r.range(0.09, 0.2),
            h = r.range(0.55, 0.82);
          if (r() < 0.88)
            b.box('plain', w * 0.94, h, 0.5, px + w / 2, 0.36 + j + h / 2, 0.05, {
              color: r.pick([0x8a2a44, 0x2c4c8c, 0xa8783c, 0x3c6c5c, 0x5c3880, 0xb85c38]),
              rz: r() < 0.1 ? 0.12 : 0,
            });
          px += w;
        }
      }
    });
    this.obb(x, z, 1.9, 0.5, ry);
  }
  private chandelier(b: Builder, x: number, y: number, z: number, r: number) {
    b.torus('gold', r, 0.12, x, y, z, { rx: Math.PI / 2, color: 0xb87c44, ts: 28 });
    b.torus('gold', r * 0.6, 0.07, x, y + 0.5, z, { rx: Math.PI / 2, color: 0xb87c44, ts: 24 });
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * TAU,
        X = x + Math.cos(a) * r,
        Z = z + Math.sin(a) * r;
      b.cone('plain', 0.08, 0.4, 5, X, y + 0.3, Z, { color: 0xfff0dc });
      if (i % 2 === 0) this.flames.push({ p: new THREE.Vector3(X, y + 0.42, Z), s: 0.34 });
      if (i % 4 === 0) b.beam('metal', [X, y, Z], [x, y + 9, z], 0.05, 0.05, { color: 0x4a4060 });
    }
  }
  /** Gold lines set into the floor: aisles and the great sun at the crossing. */
  private inlay() {
    const b = new Builder(),
      G = 'inlay',
      m = {
        inlay: new THREE.MeshStandardMaterial({
          vertexColors: true,
          color: 0xffffff,
          metalness: 0.55,
          roughness: 0.35,
          emissive: 0xc07830,
          emissiveIntensity: 0.38,
          envMap: (this.mats.gold as THREE.MeshStandardMaterial).envMap,
        }),
      };
    const line = (x0: number, z0: number, x1: number, z1: number, y: number, w = 0.12) =>
      b.beam(G, [x0, y, z0], [x1, y, z1], w, 0.02, { color: 0xe8b060 });
    for (const s of [-1, 1]) {
      line(s * 3.6, 7, s * 3.6, K.crossZ + 10.5, 0.012);
      line(s * 7.6, 7, s * 7.6, K.crossZ + 6, 0.012, 0.08);
      line(s * 3.6, K.galleryZ, s * K.galX, K.galleryZ, 0.012, 0.09);
    }
    const sun = (z: number, y: number, R: number) => {
      for (const [r, w] of [
        [R, 0.13],
        [R * 0.93, 0.06],
        [R * 0.6, 0.09],
        [R * 0.56, 0.05],
      ]) {
        const g = new THREE.RingGeometry(r - w, r + w, 72);
        b.add(G, g, 0, y, z, { rx: -Math.PI / 2, color: 0xe8b060 });
      }
      for (let i = 0; i < 24; i++) {
        const a = (i / 24) * TAU,
          r0 = R * 0.63,
          r1 = R * (i & 1 ? 0.8 : 0.9);
        line(Math.cos(a) * r0, z + Math.sin(a) * r0, Math.cos(a) * r1, z + Math.sin(a) * r1, y, i & 1 ? 0.1 : 0.2);
      }
    };
    sun(K.crossZ, 0.014, 9.6);
    sun(K.choirZ, K.choirY + 0.014, 13);
    this.scene.add(b.build(m, false));
  }

  private puzzle() {
    // three bells before the grille: West, Heart, East
    const names = ['West', 'Heart', 'East'],
      pitch = [196, 247, 330];
    const c = new Builder();
    for (let i = 0; i < 3; i++) {
      const x = (i - 1) * 6.2,
        y = 5.6;
      const bell = new Bell(this.mats, 0.92, pitch[i], names[i]).place(this.scene, x, y, K.gateZ + 8.5);
      bell.lit = 0.15;
      this.chimes.push(bell);
      this.bells.push(bell);
      c.box('gold', 0.09, 16, 0.09, x, y + 8, K.gateZ + 8.5, { color: 0xb87c44 });
      this.lamp(new THREE.Vector3(x, y - 1, K.gateZ + 9.6), 0xffa040, 10, 9);
    }
    this.scene.add(c.build(this.mats, false));
    // golden sun lamp above the crossing, tied to the bells by light
    const s = new Builder();
    s.add('goldGlow', new THREE.IcosahedronGeometry(0.75, 1));
    s.torus('goldGlow', 1.15, 0.05);
    s.torus('goldGlow', 1.3, 0.04, 0, 0, 0, { rx: Math.PI / 2 });
    const orb = s.build(this.mats, false);
    orb.position.set(0, 13, K.crossZ + 4);
    this.scene.add(orb);
    this.updaters.push((_d, t) => orb.rotation.set(t * 0.3, t * 0.5, 0));
    // grille
    const p = new Builder();
    const W = 4.2;
    for (let i = -6; i <= 6; i++) p.box('metal', 0.13, 11.5, 0.13, i * 0.7, 5.7, 0, { color: 0x5f5a98 });
    for (let j = 0; j < 13; j++) {
      p.box('metal', W * 2 + 0.2, 0.11, 0.11, 0, 0.5 + j * 0.86, 0, { color: 0x5f5a98 });
      for (let i = -6; i <= 6; i += 2) p.gem('blueGlow', 0.09, (i + (j & 1)) * 0.7, 0.5 + j * 0.86, 0.1);
    }
    const g = p.build(this.mats);
    g.position.set(0, 0, K.gateZ);
    this.scene.add(g);
    const col = this.obb(0, K.gateZ, 4.4, 0.5);
    this.updaters.push((dt) => {
      const G = this.gate;
      G.open += Math.sign(G.target - G.open) * Math.min(Math.abs(G.target - G.open), dt * 0.35);
      g.position.y = G.open * 11;
      col.on = G.open < 0.35;
    });
  }

  private choir() {
    const b = new Builder(),
      y = K.choirY,
      N = 14,
      R = K.choirR;
    for (let i = 0; i < N; i++) {
      const a = (i / N) * TAU;
      if (i === 0) continue; // opening towards the stairs (+Z)
      const x = Math.sin(a) * R,
        z = K.choirZ + Math.cos(a) * R,
        w = 2 * R * Math.tan(Math.PI / N) + 0.6;
      b.box('brick', w, 25, 1, x + Math.sin(a) * 0.5, y + 12, z + Math.cos(a) * 0.5, { ry: a, color: 0x6d5f9a, scale: 0.2 });
      if (i !== N / 2 && i !== N / 2 - 1 && i !== N / 2 + 1)
        this.glassWindow(b, x - Math.sin(a) * 0.12, y + 4.2, z - Math.cos(a) * 0.12, a + Math.PI, 5.0, 14.5, i);
      else if (i !== N / 2) this.glassWindow(b, x - Math.sin(a) * 0.12, y + 4.2, z - Math.cos(a) * 0.12, a + Math.PI, 4.2, 13, i);
    }
    for (const s of [-1, 1]) {
      b.box('brick', 3.2, 25, 1.2, s * 5.9, y + 12, K.choirZ + R + 0.3, { color: 0x6d5f9a, scale: 0.2 });
    }
    b.box('brick', 10, 13, 1.2, 0, y + 18, K.choirZ + R + 0.3, { color: 0x6d5f9a, scale: 0.2 });
    this.rib(b, [-4.6, y + 6.5, K.choirZ + R - 0.4], [4.6, y + 6.5, K.choirZ + R - 0.4], 5, 0.7, 'gold', 0xc48a50);
    for (let i = 0; i < N; i++) {
      const a = ((i + 0.5) / N) * TAU,
        x = Math.sin(a) * (R - 1.7),
        z = K.choirZ + Math.cos(a) * (R - 1.7);
      if (i !== 6 && i !== 7) this.pillar(b, x, z, y, 16, 0.95);
      this.rib(b, [x, y + 16, z], [-x, y + 16, 2 * K.choirZ - z], 9, 0.55);
      if (i % 2 === 0 || i === 6) {
        const k = R - 4.4;
        this.candles(b, Math.sin(a) * k, y, K.choirZ + Math.cos(a) * k, false, 1.05);
      }
      if (i % 2)
        b.add('banner', new THREE.PlaneGeometry(2.3, 6), Math.sin(a) * (R - 3), y + 10.5, K.choirZ + Math.cos(a) * (R - 3), {
          uv: 'keep',
          ry: a + Math.PI,
        });
    }
    b.cyl('brick', R + 2, R + 2, 0.6, 28, 0, y + 25.5, K.choirZ, { color: 0x2c2450, scale: 0.12 });
    // great rose and the last bell
    const rz = K.choirZ - R + 1.75;
    b.add('rose', new THREE.CircleGeometry(7.4, 64), 0, y + 12.5, rz, { uv: 'keep' });
    b.torus('brick', 7.6, 0.45, 0, y + 12.5, rz, { color: 0x5b5086, ts: 56, rs: 6 });
    b.torus('gold', 7.95, 0.12, 0, y + 12.5, rz + 0.3, { color: 0xb07a48, ts: 56 });
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * TAU;
      b.ball('gold', 0.2, Math.cos(a) * 7.95, y + 12.5 + Math.sin(a) * 7.95, rz + 0.35, { color: 0xd8a870, ws: 6, hs: 5 });
    }
    for (const [x, z, s] of [
      [-8, 5.2, 1.2],
      [8, 5.2, 1.2],
      [-5.4, 3.9, 1.0],
      [5.4, 3.9, 1.0],
    ])
      this.candles(b, x, y, K.choirZ - R + z, false, s);
    this.lastBell = new Bell(this.mats, 1.9, 130, 'Last').place(this.scene, 0, y + 14.5, K.choirZ - R + 5.5);
    this.lastBell.lit = 0.1;
    this.bells.push(this.lastBell);
    b.box('metal', 0.14, 12, 0.14, 0, y + 20.6, K.choirZ - R + 5.5, { color: 0x4a4060 });
    this.chandelier(b, 0, y + 15.5, K.choirZ + 6, 3.2);
    this.scene.add(b.build(this.mats));
    for (const s of [-1, 1]) {
      const seal = new Seal(s * 15.5, y + 4.2, K.choirZ - 8);
      this.seals.push(seal);
      this.scene.add(seal.group);
    }
    // the arena closes behind the player
    const p = new Builder();
    for (let i = -6; i <= 6; i++) p.box('metal', 0.14, 11.5, 0.14, i * 0.72, 5.7, 0, { color: 0x5f5a98 });
    for (let j = 0; j < 9; j++) p.box('metal', 9, 0.12, 0.12, 0, 0.6 + j * 1.25, 0, { color: 0x5f5a98 });
    const g = p.build(this.mats);
    g.position.set(0, y, K.choirZ + R + 0.3);
    this.scene.add(g);
    const col: Collider = this.obb(0, K.choirZ + R + 0.3, 4.7, 0.6);
    this.updaters.push((dt, t) => {
      const G = this.arenaGate;
      G.open = damp(G.open, G.target, 3, dt);
      g.position.y = y + G.open * 11;
      col.on = G.target < 0.5;
      this.wheels.forEach((w) => w.update(dt, t));
      this.seals.forEach((s) => s.update(dt, t));
    });
    for (const s of [-1, 1]) {
      this.obb(s * 6.2, K.choirZ + R + 0.3, 2, 0.8);
    }
  }
  /** Coloured light falling from the tall windows. */
  private furniture() {
    const mat = (c: number) =>
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        uniforms: { c: { value: new THREE.Color(c) }, uTime: time },
        vertexShader:
          'varying vec2 vUv; varying float vD; void main(){ vUv=uv; vec4 m = modelViewMatrix*vec4(position,1.); vD=-m.z; gl_Position = projectionMatrix*m; }',
        fragmentShader:
          'varying vec2 vUv; varying float vD; uniform vec3 c; uniform float uTime; void main(){ float s = .55+.45*sin(vUv.x*26.+sin(vUv.x*9.)*3.); float a = s*smoothstep(0.,.25,vUv.x)*smoothstep(1.,.75,vUv.x)*pow(vUv.y,1.3)*(1.-smoothstep(.93,1.,vUv.y))*smoothstep(2.,9.,vD)*(.85+.15*sin(uTime*.4+vUv.x*5.)); gl_FragColor = vec4(c*a*.34,1.); }',
      });
    const cols = [mat(0xa050ff), mat(0x4070ff), mat(0xff4090)];
    const beam = (a: THREE.Vector3, to: THREE.Vector3, w: number, k: number, along: THREE.Vector3) => {
      const g = new THREE.BufferGeometry(),
        h = along.clone().multiplyScalar(w / 2);
      const p = [to.clone().sub(h), to.clone().add(h), a.clone().add(h), a.clone().sub(h)];
      g.setAttribute(
        'position',
        new THREE.Float32BufferAttribute(
          p.flatMap((v) => v.toArray()),
          3,
        ),
      );
      g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
      g.setIndex([0, 1, 2, 0, 2, 3]);
      this.scene.add(new THREE.Mesh(g, cols[k % 3]));
    };
    for (const s of [-1, 1])
      for (let z = 0; z > K.gateZ + 4; z -= 12)
        if (Math.abs(z - K.galleryZ) > 8)
          for (let i = 0; i < 2; i++)
            beam(
              new THREE.Vector3(s * (K.hw - 0.4), 15 - i * 3, z),
              new THREE.Vector3(s * (2 - i * 3), 0, z - 5),
              4.4,
              i + Math.round(-z / 12),
              new THREE.Vector3(0, 0, 1),
            );
    for (const i of [2, 3, 4, 10, 11, 12]) {
      const a = (i / 14) * TAU,
        d = new THREE.Vector3(Math.cos(a), 0, -Math.sin(a));
      beam(
        new THREE.Vector3(Math.sin(a) * 24, K.choirY + 16, K.choirZ + Math.cos(a) * 24),
        new THREE.Vector3(Math.sin(a) * 6, K.choirY, K.choirZ + Math.cos(a) * 6 + 2),
        4.8,
        i,
        d,
      );
    }
    beam(
      new THREE.Vector3(0, K.choirY + 18, K.choirZ - 24),
      new THREE.Vector3(0, K.choirY, K.choirZ + 6),
      11,
      2,
      new THREE.Vector3(1, 0, 0),
    );
  }
}
