import * as THREE from 'three';
import { Builder } from '../gfx/builder';
import { Mats, time } from '../gfx/materials';
import { flameMaterial, motes } from '../gfx/fx';
import { clamp, damp, fbm2, lerp, makeRng, noise2, Rng, smoothstep, TAU } from '../core/util';
import { rockGeo } from './props';
import { Folk } from '../actors/folk';
import { Chest, Loot } from './finds';
import { EnemyKind, GlassHeart, World } from './world';

/** A ridge of cooled lava climbs along -Z to a round summit, where the sun hangs in chains. */
export const C = {
  gateZ: -150,
  arenaZ: -182,
  arenaR: 22,
  top: 26,
  lava: -9,
  braziers: [-40, -82, -126],
};
const wob = (z: number) => smoothstep(-6, -24, z) * (1 - smoothstep(-128, -148, z));
export const ridgeX = (z: number) => wob(z) * (Math.sin(z * 0.052) * 9 + Math.sin(z * 0.023 + 2) * 5);
const pathY = (z: number) => C.top * smoothstep(-6, -152, z);
/** Half of the width that can be walked on: narrow necks between wide yards. */
const halfW = (z: number) => {
  let w = 4.6;
  for (const b of C.braziers) w = Math.max(w, 4.6 + 8.4 * (1 - smoothstep(5, 15, Math.abs(z - b))));
  return Math.max(w, 4.6 + 4 * smoothstep(-8, 2, z));
};
/** Distance outside of the walkable shape; negative inside. */
const outside = (x: number, z: number) =>
  Math.min(
    z < C.arenaZ ? 99 : Math.abs(x - ridgeX(z)) - halfW(z) + Math.max(0, z - 6) * 0.8,
    Math.hypot(x, z - C.arenaZ) - C.arenaR,
  );

export class SunBrazier {
  lit = false;
  glow = 0;
  center = new THREE.Vector3();
  private flame: THREE.Mesh;
  private ring: THREE.Group;
  private mat = new THREE.MeshBasicMaterial({ color: 0x501018 });
  constructor(
    mats: Mats,
    scene: THREE.Object3D,
    x: number,
    y: number,
    z: number,
    public s = 1,
  ) {
    const b = new Builder(),
      stone = 0x4a4160;
    b.cyl('brick', 1.05, 1.35, 0.4, 8, 0, 0.2, 0, { color: 0x3a3350 });
    b.cyl('brick', 0.45, 0.8, 1.3, 8, 0, 1.0, 0, { color: stone });
    b.cyl('gold', 1.15, 0.5, 0.6, 12, 0, 1.9, 0, { color: 0xb57f3c });
    b.cyl('g', 0.95, 0.95, 0.08, 12, 0, 2.2, 0);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU;
      b.cone('gold', 0.13, 0.75, 4, Math.cos(a) * 1.2, 2.35, Math.sin(a) * 1.2, {
        rz: -Math.cos(a) * 0.5,
        rx: Math.sin(a) * 0.5,
        color: 0xe0a850,
      });
    }
    const g = b.build({ ...mats, g: this.mat });
    const h = new Builder();
    h.torus('g', 1.0, 0.04, 0, 0, 0, { ts: 36 });
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * TAU;
      h.cone('g', 0.07, i & 1 ? 0.22 : 0.42, 4, Math.cos(a) * 1.18, Math.sin(a) * 1.18, 0, { rz: a - Math.PI / 2 });
    }
    this.ring = h.build({ g: this.mat }, false);
    this.ring.position.y = 3.6;
    this.flame = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 3.8), flameMaterial(1));
    this.flame.position.y = 3.7;
    g.add(this.ring, this.flame);
    g.position.set(x, y, z);
    g.scale.setScalar(s);
    scene.add(g);
    this.center.set(x, y + 2.6 * s, z);
  }
  update(dt: number, t: number) {
    this.glow = damp(this.glow, this.lit ? 1 : 0, 4, dt);
    const k = 0.7 + Math.sin(t * 2.6 + this.center.z) * 0.2;
    this.mat.color.setRGB(lerp(0.9 * k, 2.6, this.glow), lerp(0.1 * k, 1.35, this.glow), lerp(0.16 * k, 0.25, this.glow));
    this.ring.rotation.y = t * 0.6;
    this.ring.rotation.z = t * (0.1 + this.glow * 0.7);
    this.flame.visible = this.glow > 0.02;
    this.flame.scale.setScalar(Math.max(0.01, this.glow));
  }
}

export class Crown extends World {
  braziers: SunBrazier[] = [];
  /** Three more at the summit; the Sun-Eater smothers them in the middle of the fight. */
  altars: SunBrazier[] = [];
  gate = { open: 0, target: 0 };
  /** How much of the light the Sun-Eater has swallowed. */
  dark = { value: 0, target: 0 };
  freed = { value: 0, target: 0 };
  private chains = new THREE.Group();
  private chainV: { m: THREE.Object3D; v: THREE.Vector3 }[] = [];
  sunPos = new THREE.Vector3(0, C.top + 47, C.arenaZ - 105);
  private hemi = new THREE.HemisphereLight(0x8a78c8, 0x8a3420, 2.0);
  constructor(private mats: Mats) {
    super();
    const S = this.scene;
    S.fog = new THREE.FogExp2(0x44203f, 0.0105);
    S.add(this.sky(), this.hemi);
    this.sun.color.set(0xffb078);
    this.sun.intensity = 2.6;
    S.add(this.sun, this.sun.target);
    this.start = { x: 0, z: 1, yaw: 0 };
    const rng = makeRng(77);
    this.terrain();
    this.lavaSea();
    this.stones(rng);
    this.bones();
    this.summit(rng);
    this.eclipse();
    this.finishFlames();
    S.add(motes(230, new THREE.Color(1.9, 0.6, 0.18), new THREE.Vector3(48, 20, 48)));
    const h = new GlassHeart(mats, new THREE.Vector3(ridgeX(-86) + 11, this.ground(ridgeX(-86) + 11, -86), -86));
    this.hearts.push(h);
    S.add(h.group);
    this.lamp(h.p.clone().add(new THREE.Vector3(0, 1.3, 0)), 0x30e8b0, 9, 7);
    const E = (kind: EnemyKind, z: number, dx: number) => this.spawns.push({ kind, x: ridgeX(z) + dx, z, yaw: 0 });
    E('hound', -27, -1.5);
    E('hound', -30, 1.6);
    E('hound', -46, 4);
    E('chorister', -63, 0);
    E('hound', -78, -6);
    E('hound', -84, 5);
    E('knight', -91, -1);
    E('hound', -106, 1);
    E('hound', -119, -6);
    E('hound', -124, 6);
    E('guard', -131, 0);
    E('chorister', -136, -4);
    for (const [kind, z, dx] of [
      ['hound', -40, -5],
      ['guard', -70, 0],
      ['hound', -88, 0],
      ['chorister', -112, -1],
      ['knight', -141, 1],
    ] as const)
      this.spawns.push({ kind, x: ridgeX(z) + dx, z, yaw: 0, plus: 1 });
    const at = (dx: number, z: number) => new THREE.Vector3(ridgeX(z) + dx, this.ground(ridgeX(z) + dx, z), z);
    this.folk.push(new Folk(mats, this, 'pilgrim', at(3.2, -4), -0.9));
    const chest = (dx: number, z: number, ry: number, loot: Loot, sealed = false) => {
      const c = new Chest(mats, this, at(dx, z), ry, loot, sealed);
      this.chests.push(c);
      this.lamp(c.center.clone().add(new THREE.Vector3(0, 0.9, 0)), 0xffb050, 7, 6);
    };
    chest(10.5, -38, -Math.PI / 2, 'ember');
    chest(-10.3, -123, Math.PI / 2, 'coal', true);
    chest(-10.5, -75.5, Math.PI / 2, 6);
  }

  ground(x: number, z: number) {
    const d = outside(x, z);
    return pathY(z) - (d > 0.6 ? 1.2 * (d - 0.6) : 0);
  }
  confine(p: THREE.Vector3) {
    p.z = Math.min(p.z, 5);
    const dx = p.x,
      dz = p.z - C.arenaZ,
      d = Math.hypot(dx, dz),
      R = C.arenaR - 1.1;
    if (p.z > C.arenaZ + 12) {
      const c = ridgeX(p.z),
        w = halfW(p.z) - 0.7;
      if (Math.abs(p.x - c) <= w || d <= R) return;
      p.x = clamp(p.x, c - w, c + w);
    } else if (d > R) {
      p.x = (dx / d) * R;
      p.z = C.arenaZ + (dz / d) * R;
    }
  }

  /** Night torn open around a black sun. */
  private sky() {
    const m = new THREE.Mesh(
      new THREE.SphereGeometry(600, 32, 20),
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        fog: false,
        uniforms: { uTime: time, uDark: this.dark, uFree: this.freed },
        vertexShader:
          'varying vec3 d; void main(){ d = position; vec4 p = projectionMatrix * mat4(mat3(viewMatrix)) * vec4(position, 1.); gl_Position = p.xyww; }',
        fragmentShader: `varying vec3 d; uniform float uTime, uDark, uFree;
        float h(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
        float n(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x), mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x), f.y); }
        float fbm(vec2 p){ float a=.5, s=0.; mat2 r = mat2(.8,.6,-.6,.8); for(int i=0;i<5;i++){ s+=a*n(p); p=r*p*2.07+3.1; a*=.5; } return s; }
        void main(){
          vec3 v = normalize(d); float y = max(v.y, 0.); vec3 S = normalize(vec3(0.,.40,-1.));
          vec2 p = v.xz/(y+.25);
          float around = acos(clamp(dot(v,S),-1.,1.));
          vec2 w = vec2(fbm(p*1.1+uTime*.012), fbm(p*1.1+4.-uTime*.01));
          float c = fbm(p*1.5+w*2.2);
          vec3 deep = vec3(.034,.016,.062), mid = vec3(.115,.042,.115), lit = vec3(.50,.13,.085);
          vec3 col = mix(mid, deep, smoothstep(.3,.7,c));
          float edge = smoothstep(.38,.52,c)*(1.-smoothstep(.52,.74,c));
          float near = exp(-around*2.1);
          col += lit*edge*(.07+near*1.15) + lit*near*.22*(1.-smoothstep(.45,.8,c));
          float star = step(.9975, h(floor(v.xy*260.)+floor(v.z*90.))) * smoothstep(.55,.3,c) * smoothstep(.15,.5,v.y);
          col += star*vec3(.7,.6,.9);
          col = mix(vec3(.21,.065,.075), col, smoothstep(-.04,.26,v.y));
          col *= 1. - .62*uDark;
          col = mix(col, vec3(1.0,.62,.34)*(.55+near*1.6), uFree*.85);
          gl_FragColor = vec4(col,1.);
        }`,
      }),
    );
    m.frustumCulled = false;
    m.renderOrder = -10;
    return m;
  }

  private terrain() {
    const nx = 96,
      nz = 260,
      z0 = -250,
      z1 = 40;
    const g = new THREE.PlaneGeometry(1, 1, nx, nz),
      p = g.attributes.position as THREE.BufferAttribute;
    for (let j = 0; j <= nz; j++)
      for (let i = 0; i <= nx; i++) {
        const u = (i / nx) * 2 - 1,
          z = lerp(z1, z0, j / nz),
          x = Math.sign(u) * (Math.abs(u) * 26 + Math.pow(Math.abs(u), 4) * 44) + ridgeX(z);
        const o = outside(x, z),
          rough = (fbm2(x * 0.24, z * 0.24) - 0.5) * 1.4;
        // steep broken cliffs outside the path, then the slope sinks under the lava
        let y = pathY(z) + rough * smoothstep(-0.6, 2.5, o);
        if (o > 0) y -= Math.pow(o, 1.25) * (1.0 + noise2(x * 0.3, z * 0.3) * 1.3);
        else if (o > -1.6) y += (1.6 + o) * 0.1 * noise2(x * 1.3, z * 1.3);
        p.setXYZ(j * (nx + 1) + i, x, Math.max(y, C.lava - 3) - 0.02, z);
      }
    // rows run towards -Z, so the triangles have to be turned to face up
    const idx = g.index!;
    for (let i = 0; i < idx.count; i += 3) {
      const a = idx.getX(i);
      idx.setX(i, idx.getX(i + 1));
      idx.setX(i + 1, a);
    }
    g.computeVertexNormals();
    const m = new THREE.MeshLambertMaterial({ color: 0xffffff });
    m.onBeforeCompile = (s) => {
      s.uniforms.uTime = time;
      s.uniforms.uDark = this.dark;
      s.vertexShader =
        'varying vec3 vW; varying vec3 vN2;\n' +
        s.vertexShader.replace(
          '#include <begin_vertex>',
          '#include <begin_vertex>\n vW = (modelMatrix*vec4(position,1.)).xyz; vN2 = normal;',
        );
      s.fragmentShader =
        `varying vec3 vW; varying vec3 vN2; uniform float uTime, uDark; float crackK;
        vec2 h2(vec2 p){ return fract(sin(vec2(dot(p,vec2(127.1,311.7)),dot(p,vec2(269.5,183.3))))*43758.5453); }
        float n1(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h2(i).x,h2(i+vec2(1,0)).x,f.x), mix(h2(i+vec2(0,1)).x,h2(i+vec2(1,1)).x,f.x), f.y); }
        // distance to the border between two plates, and an id of the plate
        vec2 plates(vec2 x){ vec2 n=floor(x), f=fract(x), mg, mr; float md=8.; for(int j=-1;j<=1;j++) for(int i=-1;i<=1;i++){ vec2 g=vec2(float(i),float(j)), o=h2(n+g)*.8+.1, r=g+o-f; float d=dot(r,r); if(d<md){ md=d; mr=r; mg=g; } }
          float id = h2(n+mg+7.).x; md=8.; for(int j=-2;j<=2;j++) for(int i=-2;i<=2;i++){ vec2 g=mg+vec2(float(i),float(j)), o=h2(n+g)*.8+.1, r=g+o-f; if(dot(mr-r,mr-r)>.00001) md=min(md,dot(.5*(mr+r),normalize(r-mr))); } return vec2(md,id); }\n` +
        s.fragmentShader
          .replace(
            '#include <map_fragment>',
            `
          float up = normalize(vN2).y; vec2 q = up>.62 ? vW.xz : vec2(vW.x+vW.z, vW.y*1.1);
          vec2 pl = plates(q*.46 + n1(q*.8)*.22);
          float grain = n1(q*7.)*.5 + n1(q*17.)*.5;
          vec3 rk = mix(vec3(.070,.055,.095), vec3(.155,.118,.175), pl.y) * (.62+.62*grain);
          float ash = smoothstep(.42,.72, n1(vW.xz*.16+3.)*.65+n1(vW.xz*.7)*.35) * smoothstep(.7,.92,up);
          rk = mix(rk, vec3(.25,.21,.26)*(.8+.3*grain), ash*.7);
          rk *= smoothstep(.0,.075,pl.x)*.55+.45;
          float hot = smoothstep(.56,.80, n1(vW.xz*.09+20.) + (1.-smoothstep(.6,.85,up))*.28 + smoothstep(6.,-6.,vW.y)*.25);
          crackK = (1.-smoothstep(.0,.050,pl.x)) * hot * (1.-ash*.9) * (.75+.35*sin(uTime*1.3+pl.y*20.+vW.z*.2));
          diffuseColor.rgb = rk;`,
          )
          .replace(
            '#include <opaque_fragment>',
            `outgoingLight += vec3(2.3,.52,.09)*crackK;
          outgoingLight += vec3(.75,.16,.03)*smoothstep(${(C.lava + 9).toFixed(1)}, ${C.lava.toFixed(1)}, vW.y)*.9;
          #include <opaque_fragment>`,
          );
    };
    const mesh = new THREE.Mesh(g, m);
    mesh.receiveShadow = true;
    this.scene.add(mesh);
  }
  private lavaSea() {
    const g = new THREE.PlaneGeometry(700, 700, 1, 1);
    g.rotateX(-Math.PI / 2);
    const m = new THREE.Mesh(
      g,
      new THREE.ShaderMaterial({
        uniforms: { uTime: time, uDark: this.dark, uFog: { value: (this.scene.fog as THREE.FogExp2).color } },
        vertexShader:
          'varying vec3 w; void main(){ vec4 p = modelMatrix*vec4(position,1.); w = p.xyz; gl_Position = projectionMatrix*viewMatrix*p; }',
        fragmentShader: `varying vec3 w; uniform float uTime, uDark; uniform vec3 uFog;
        float h(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
        float n(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x), mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x), f.y); }
        float fbm(vec2 p){ float a=.5, s=0.; mat2 r=mat2(.8,.6,-.6,.8); for(int i=0;i<4;i++){ s+=a*n(p); p=r*p*2.1+1.7; a*=.5; } return s; }
        void main(){ vec2 p = w.xz*.075; vec2 q = vec2(fbm(p+uTime*.018), fbm(p+7.-uTime*.014)); float c = fbm(p*1.7+q*2.4+vec2(0.,uTime*.03));
        float crust = smoothstep(.40,.60,c); float vein = 1.-smoothstep(.0,.055,abs(c-.47));
        vec3 col = mix(vec3(1.9,.46,.06), vec3(.085,.03,.05), crust) + vec3(1.6,.75,.14)*vein*.8;
        float d = length(w - cameraPosition); col *= 1.-.35*uDark; col = mix(col, uFog*1.5, (1.-exp(-pow(d*.0062,2.)))*.88); gl_FragColor = vec4(col,1.); }`,
      }),
    );
    m.position.set(0, C.lava, -110);
    this.scene.add(m);
  }

  /** Basalt columns along the edges, boulders and distant spires. */
  private stones(rng: Rng) {
    const b = new Builder(),
      tone = [0x4b4260, 0x5a4f70, 0x3c344e, 0x675a78];
    const column = (x: number, z: number, h: number, r: number) =>
      b.cyl('rock', r * 0.96, r, h + 7, 6, x, this.ground(x, z) + h / 2 - 3.5, z, {
        color: tone[Math.floor(rng() * 4)],
        ry: rng() * 1.05,
        rx: (rng() - 0.5) * 0.1,
        rz: (rng() - 0.5) * 0.1,
        scale: 0.35,
      });
    for (let z = 2; z > C.gateZ + 4; z -= 2.3)
      for (const s of [-1, 1]) {
        if (rng() < 0.3) continue;
        const big = rng() < 0.28,
          x = ridgeX(z) + s * (halfW(z) + 0.8 + rng() * 1.1);
        for (let i = 0; i < (big ? 5 : 2); i++)
          column(x + s * rng() * 2.2, z + (rng() - 0.5) * 2.4, (big ? 2.4 : 0.5) + rng() * (big ? 4.4 : 1.3), 0.55 + rng() * 0.4);
      }
    for (let i = 0; i < 26; i++) {
      const z = -10 - rng() * 132,
        s = rng() < 0.5 ? -1 : 1,
        w = halfW(z);
      if (w < 7) continue;
      const x = ridgeX(z) + s * (w - 1.2 - rng() * 1.6),
        r = 0.5 + rng() * 0.8;
      if (Math.hypot(x - ridgeX(-86) - 11, z + 86) < 3) continue;
      b.add('rock', rockGeo(i), x, this.ground(x, z) + r * 0.2, z, { color: tone[i % 4], sx: r, sy: r, sz: r, ry: rng() * 6 });
      this.circle(x, z, r * 0.8);
    }
    for (let i = 0; i < 34; i++) {
      const a = (i / 34) * TAU + rng() * 0.1,
        R = 95 + rng() * 130,
        x = Math.cos(a) * R,
        z = -110 + Math.sin(a) * R * 1.25,
        h = 22 + rng() * 60;
      if (Math.abs(x) < 38 && z < -150) continue;
      b.cone('rock', 7 + rng() * 11, h, 6, x, C.lava + h / 2 - 2, z, {
        color: 0x2e2440,
        ry: rng() * 3,
        rz: (rng() - 0.5) * 0.14,
      });
    }
    this.scene.add(b.build(this.mats));
    for (const [i, z] of C.braziers.entries()) {
      const x = ridgeX(z),
        s = new SunBrazier(this.mats, this.scene, x, this.ground(x, z), z);
      this.braziers.push(s);
      this.circle(x, z, 1.3);
      this.lamp(s.center.clone().add(new THREE.Vector3(0, 1.6, 0)), 0xff8a30, 0, 20, 0.12);
      s.center.y += i * 0;
    }
    this.updaters.push((dt, t) => {
      for (const [i, s] of this.braziers.entries()) {
        s.update(dt, t);
        this.lamps[i].i = s.glow * 60;
      }
    });
  }

  /** Ribs of the serpents that came here before. */
  private bones() {
    const b = new Builder(),
      bone = 0xa89a94,
      rib = (x: number, y: number, z: number, r: number, lean: number) => {
        for (const s of [-1, 1])
          for (let i = 0; i < 8; i++) {
            const f = (a: number): [number, number, number] => [
              x + s * Math.sin(a * 2.5) * r * (1.05 - a * 0.1),
              y + (1 - Math.cos(a * 2.5)) * r * 0.62 - r * 0.25,
              z + lean * a,
            ];
            const w = (0.42 * (1 - i / 9) + 0.08) * (r / 6);
            // hung from the spine down, so the tips point to the ground
            const P = f(1 - i / 8),
              Q = f(1 - (i + 1.05) / 8);
            b.beam('rock', P, Q, w * 1.2, w, { color: bone, scale: 0.6 });
          }
      };
    for (const [z0, n, r] of [
      [-12, 5, 6.6],
      [-54, 4, 7.2],
      [-98, 4, 6.8],
    ] as const)
      for (let i = 0; i < n; i++) {
        const z = z0 - i * 2.9,
          x = ridgeX(z),
          k = r * (1 - Math.abs(i - (n - 1) / 2) * 0.07);
        rib(x, pathY(z), z, k, 0.8);
        b.ball('rock', 0.62, x, pathY(z) + k * 0.87, z, { color: bone, sy: 0.8, sz: 1.7 });
        b.cone('rock', 0.28, 1.3, 5, x, pathY(z) + k * 0.87 + 0.8, z, { color: bone, rx: 0.4 });
      }
    this.scene.add(b.build(this.mats));
  }

  private summit(rng: Rng) {
    const b = new Builder(),
      y = C.top;
    // the gate is a wall of black thorns
    const g = new Builder();
    for (let i = 0; i < 15; i++) {
      const x = -4.6 + (i / 14) * 9.2,
        h = 3.4 + rng() * 2.6;
      g.cone('metal', 0.34, h, 5, x, h / 2 - 0.2, (rng() - 0.5) * 0.8, {
        color: 0x201628,
        rz: (rng() - 0.5) * 0.5,
        rx: (rng() - 0.5) * 0.5,
      });
      if (i % 2) g.gem('red', 0.11, x, h * 0.55, 0.42, { sy: 2 });
    }
    const gate = g.build(this.mats);
    gate.position.set(0, pathY(C.gateZ), C.gateZ);
    this.scene.add(gate);
    const col = this.obb(0, C.gateZ, 5, 0.7);
    this.updaters.push((dt) => {
      this.gate.open = damp(this.gate.open, this.gate.target, 1.6, dt);
      gate.position.y = pathY(C.gateZ) - this.gate.open * 6.8;
      col.on = this.gate.open < 0.6;
    });
    for (const s of [-1, 1]) {
      b.cyl('rock', 0.8, 1.2, 9, 6, s * 5.6, y + 3, C.gateZ, { color: 0x4b4260, scale: 0.35 });
      b.cone('gold', 0.9, 1.8, 6, s * 5.6, y + 8.3, C.gateZ, { color: 0xb57f3c });
      this.flames.push({ p: new THREE.Vector3(s * 5.6, y + 9.1, C.gateZ), s: 1.3 });
      this.lamp(new THREE.Vector3(s * 4.8, y + 5, C.gateZ + 1.6), 0xff7a34, 26, 15, 0.15);
    }
    // broken crown of pillars around the arena
    for (let i = 0; i < 22; i++) {
      const a = (i / 22) * TAU + 0.07,
        R = C.arenaR + 1.6 + rng() * 1.2,
        x = Math.sin(a) * R,
        z = C.arenaZ + Math.cos(a) * R;
      if (Math.abs(x) < 6 && z > C.arenaZ) continue;
      const h = 2 + Math.pow(rng(), 2) * 9;
      b.cyl('rock', 0.8, 1.1, h + 10, 6, x, y + h / 2 - 5, z, {
        color: i % 2 ? 0x4b4260 : 0x3c344e,
        ry: a,
        rx: Math.cos(a) * 0.13,
        rz: -Math.sin(a) * 0.13,
        scale: 0.35,
      });
    }
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * TAU + Math.PI / 3 + 0.001,
        x = Math.sin(a) * 15.5,
        z = C.arenaZ + Math.cos(a) * 15.5,
        s = new SunBrazier(this.mats, this.scene, x, y, z, 1.05);
      s.lit = true;
      this.altars.push(s);
      this.circle(x, z, 1.35);
      this.lamp(s.center.clone().add(new THREE.Vector3(0, 1.6, 0)), 0xff8a30, 0, 24, 0.12);
    }
    const first = this.lamps.length - 3;
    this.updaters.push((dt, t) => {
      for (const [i, s] of this.altars.entries()) {
        s.update(dt, t);
        this.lamps[first + i].i = s.glow * 60;
      }
    });
    this.scene.add(b.build(this.mats));
  }

  /** The captive sun and its chains. */
  private eclipse() {
    const S = this.sunPos,
      disc = new THREE.Mesh(
        new THREE.PlaneGeometry(150, 150),
        new THREE.ShaderMaterial({
          transparent: true,
          depthWrite: false,
          fog: false,
          uniforms: { uTime: time, uDark: this.dark, uFree: this.freed },
          vertexShader:
            'varying vec2 u; void main(){ u = uv*2.-1.; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
          fragmentShader: `varying vec2 u; uniform float uTime, uDark, uFree;
          float h(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
          float n(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x), mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x), f.y); }
          void main(){ float r = length(u)/.27, a = atan(u.y,u.x);
          float ray = n(vec2(a*5.+uTime*.05, r*.7-uTime*.16))*.6 + n(vec2(a*14.-uTime*.08, r*1.5-uTime*.3))*.4; ray = mix(ray, n(vec2((a+6.2832)*5.+uTime*.05, r*.7-uTime*.16)), smoothstep(2.9,3.14,a));
          float cor = exp(-max(r-1.,0.)*3.1)*(.45+1.4*ray*ray) * smoothstep(.965,1.01,r);
          float rim = exp(-abs(r-1.)*42.)*1.7;
          vec3 c = vec3(2.1,.78,.22)*cor*1.5 + vec3(2.8,1.5,.6)*rim; c *= 1.-.78*uDark;
          float ink = 1.-smoothstep(.985,1.0,r);
          vec3 face = mix(vec3(.012,.004,.02), vec3(3.4,2.1,.75), uFree); c = mix(c, face, ink); c += uFree*vec3(2.4,1.3,.45)*exp(-max(r-1.,0.)*1.3)*(1.-ink);
          float al = max(ink, clamp(max(c.r,c.g)*1.1,0.,1.)) * (1.-smoothstep(3.0,3.65,r)); gl_FragColor = vec4(c, al); }`,
        }),
      );
    disc.position.copy(S);
    disc.renderOrder = -5;
    this.scene.add(disc);
    this.updaters.push((dt, _t, cam) => {
      disc.quaternion.copy(cam.quaternion);
      this.dark.value = damp(this.dark.value, this.dark.target, 1.4, dt);
      this.freed.value = damp(this.freed.value, this.freed.target, 0.8, dt);
      this.hemi.intensity = lerp(2.0, 1.15, this.dark.value) + this.freed.value * 1.5;
      this.sun.intensity = lerp(2.6, 0.7, this.dark.value) + this.freed.value * 3;
    });
    const mat = new THREE.MeshLambertMaterial({ color: 0x2a2036 }),
      link = new THREE.TorusGeometry(1.25, 0.34, 5, 10);
    link.scale(0.72, 1.25, 1);
    for (const [x, y, z] of [
      [-46, 6, -205],
      [46, 6, -205],
      [-26, -4, -262],
      [26, -4, -262],
    ]) {
      const a = new THREE.Vector3(x, y, z),
        n = 26,
        d = S.clone().add(new THREE.Vector3(Math.sign(x) * 12, -6, 8));
      const up = new THREE.Vector3(0, 1, 0),
        at = (k: number) =>
          a
            .clone()
            .lerp(d, k)
            .setY(lerp(y, d.y, k) - Math.sin(k * Math.PI) * 7);
      const b = new Builder();
      b.cone('rock', 7, 40, 6, x, y - 18, z, { color: 0x2e2440 });
      this.scene.add(b.build(this.mats));
      for (let i = 0; i < n; i++) {
        const m = new THREE.Mesh(link, mat);
        m.position.copy(at(i / n));
        m.quaternion.setFromUnitVectors(
          up,
          at((i + 0.5) / n)
            .sub(at(Math.max(0, i - 0.5) / n))
            .normalize(),
        );
        m.rotateY(i % 2 ? Math.PI / 2 : 0);
        this.chains.add(m);
      }
    }
    this.scene.add(this.chains);
    this.updaters.push((dt) => {
      for (const c of this.chainV) {
        c.v.y -= 16 * dt;
        c.m.position.addScaledVector(c.v, dt);
        c.m.rotation.x += dt * c.v.x * 0.3;
        c.m.visible = c.m.position.y > C.lava - 4;
      }
    });
  }
  /** The chains fall and the sun breaks free. */
  release() {
    this.freed.target = 1;
    this.dark.target = 0;
    if (!this.chainV.length)
      this.chainV = this.chains.children.map((m) => ({
        m,
        v: new THREE.Vector3((Math.random() - 0.5) * 14, Math.random() * 9, (Math.random() - 0.5) * 14),
      }));
  }
}
