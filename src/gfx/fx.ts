import * as THREE from 'three';
import { soft } from './textures';
import { time } from './materials';

/** One pool of glowing points for sparks, embers and motes. */
export class Particles {
  mesh: THREE.Points;
  private n: number;
  private i = 0;
  private pos: Float32Array;
  private col: Float32Array;
  private siz: Float32Array;
  private vel: Float32Array;
  private life: Float32Array;
  private max: Float32Array;
  private base: Float32Array;
  private grav: Float32Array;
  private drag: Float32Array;
  constructor(n = 1400) {
    this.n = n;
    this.pos = new Float32Array(n * 3).fill(-999);
    this.col = new Float32Array(n * 3);
    this.siz = new Float32Array(n);
    this.vel = new Float32Array(n * 3);
    this.life = new Float32Array(n);
    this.max = new Float32Array(n).fill(1);
    this.base = new Float32Array(n);
    this.grav = new Float32Array(n);
    this.drag = new Float32Array(n);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('color', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('size', new THREE.BufferAttribute(this.siz, 1).setUsage(THREE.DynamicDrawUsage));
    this.mesh = new THREE.Points(g, pointMaterial());
    this.mesh.frustumCulled = false;
  }
  spawn(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    c: THREE.Color,
    size: number,
    life: number,
    grav = 0,
    drag = 1,
  ) {
    const i = this.i;
    this.i = (i + 1) % this.n;
    this.pos.set([x, y, z], i * 3);
    this.vel.set([vx, vy, vz], i * 3);
    this.col.set([c.r, c.g, c.b], i * 3);
    this.base[i] = size;
    this.life[i] = this.max[i] = life;
    this.grav[i] = grav;
    this.drag[i] = drag;
  }
  burst(p: THREE.Vector3, n: number, c: THREE.Color, speed: number, size = 0.12, life = 0.6, grav = -6, dir?: THREE.Vector3) {
    for (let k = 0; k < n; k++) {
      const a = Math.random() * 6.283,
        u = Math.random() * 2 - 1,
        s = Math.sqrt(1 - u * u),
        sp = speed * (0.3 + Math.random());
      this.spawn(
        p.x,
        p.y,
        p.z,
        Math.cos(a) * s * sp + (dir ? dir.x * speed : 0),
        u * sp + (dir ? dir.y * speed : 0),
        Math.sin(a) * s * sp + (dir ? dir.z * speed : 0),
        c,
        size * (0.5 + Math.random()),
        life * (0.5 + Math.random()),
        grav,
        2,
      );
    }
  }
  update(dt: number) {
    for (let i = 0; i < this.n; i++) {
      if (this.life[i] <= 0) {
        this.siz[i] = 0;
        continue;
      }
      this.life[i] -= dt;
      const k = i * 3,
        d = Math.exp(-this.drag[i] * dt);
      this.vel[k] *= d;
      this.vel[k + 1] = this.vel[k + 1] * d + this.grav[i] * dt;
      this.vel[k + 2] *= d;
      this.pos[k] += this.vel[k] * dt;
      this.pos[k + 1] += this.vel[k + 1] * dt;
      this.pos[k + 2] += this.vel[k + 2] * dt;
      this.siz[i] = this.base[i] * Math.max(0, this.life[i] / this.max[i]);
    }
    for (const a of ['position', 'color', 'size']) this.mesh.geometry.attributes[a].needsUpdate = true;
  }
}
const pointScale = { value: 800 };
export const setPointScale = (v: number) => (pointScale.value = v);
let softTex: THREE.Texture | null = null;
export const softTexture = () => (softTex ??= soft());
function pointMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: { t: { value: softTexture() }, s: pointScale },
    vertexShader:
      'attribute float size; attribute vec3 color; varying vec3 vC; uniform float s; void main(){ vC = color; vec4 m = modelViewMatrix*vec4(position,1.); gl_Position = projectionMatrix*m; gl_PointSize = min(size*s/max(.1,-m.z), 90.); }',
    fragmentShader:
      'varying vec3 vC; uniform sampler2D t; void main(){ float a = texture2D(t, gl_PointCoord).a; gl_FragColor = vec4(vC*a*2., a); }',
  });
}

/** Fireflies and dust that wrap around the camera. */
export function motes(n: number, color: THREE.Color, box: THREE.Vector3) {
  const p = new Float32Array(n * 3),
    s = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    p.set([Math.random() * box.x, Math.random() * box.y, Math.random() * box.z], i * 3);
    s[i] = Math.random();
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(p, 3));
  g.setAttribute('seed', new THREE.BufferAttribute(s, 1));
  const m = new THREE.Points(
    g,
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: { t: { value: softTexture() }, s: pointScale, uTime: time, box: { value: box }, c: { value: color } },
      vertexShader: `attribute float seed; uniform float s, uTime; uniform vec3 box; varying float vA;
      void main(){ vec3 p = position + vec3(sin(uTime*.5+seed*40.)*1.2, uTime*(.12+seed*.2)+sin(uTime*.7+seed*20.)*.5, cos(uTime*.4+seed*30.)*1.2);
      p = mod(p - cameraPosition + box*.5, box) - box*.5 + cameraPosition;
      vec4 m = viewMatrix*vec4(p,1.); gl_Position = projectionMatrix*m; vA = (.35+.65*pow(.5+.5*sin(uTime*(1.+seed*2.)+seed*50.),2.)) * smoothstep(.4,2.,-m.z);
      gl_PointSize = min((.035+.06*seed*seed)*s/max(.1,-m.z), 26.); }`,
      fragmentShader:
        'uniform sampler2D t; uniform vec3 c; varying float vA; void main(){ float a = texture2D(t, gl_PointCoord).a*vA; gl_FragColor = vec4(c*a*1.6, a); }',
    }),
  );
  m.frustumCulled = false;
  return m;
}

/** Billboard flames, all drawn in one call. */
export class Flames {
  mesh: THREE.InstancedMesh;
  constructor(list: { p: THREE.Vector3; s: number; blue?: boolean }[]) {
    const g = new THREE.PlaneGeometry(1, 1.7);
    g.translate(0, 0.7, 0);
    this.mesh = new THREE.InstancedMesh(g, flameMaterial(), Math.max(1, list.length));
    const m = new THREE.Matrix4();
    list.forEach((f, i) => {
      m.makeScale(f.s, f.s, f.s).setPosition(f.p);
      this.mesh.setMatrixAt(i, m);
      this.mesh.setColorAt(i, f.blue ? new THREE.Color(0.12, 0.55, 1.6) : new THREE.Color(1.5, 0.62, 0.14));
    });
    this.mesh.count = list.length;
    this.mesh.frustumCulled = false;
  }
}
export const flameMaterial = (k = 1) =>
  new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: { uTime: time, uK: { value: k } },
    vertexShader: `varying vec2 vUv; varying vec3 vC; varying float vS; uniform float uTime;
    void main(){ vUv = uv; vC = vec3(1.5,.62,.14); vec3 o = vec3(0.); float sc = 1.; 
    #ifdef USE_INSTANCING_COLOR
      vC = instanceColor;
    #endif
    #ifdef USE_INSTANCING
      o = instanceMatrix[3].xyz; sc = length(instanceMatrix[0].xyz);
    #endif
    vS = fract(o.x*.37+o.z*.71)*20.;
    vec4 w = modelMatrix*vec4(o,1.); vec3 right = normalize(vec3(viewMatrix[0][0], 0., viewMatrix[2][0]));
    w.xyz += right*position.x*sc + vec3(0.,position.y*sc,0.); gl_Position = projectionMatrix*viewMatrix*w; }`,
    fragmentShader: `varying vec2 vUv; varying vec3 vC; varying float vS; uniform float uTime, uK;
    float h(vec2 p){ return fract(sin(dot(p,vec2(41.3,289.1)))*43758.5); }
    float n(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
    void main(){ vec2 u = vUv; float t = uTime*2.1+vS; float w = n(vec2(u.x*3.+vS, u.y*2.4-t*1.5))-.5; float x = (u.x-.5)+w*.42*u.y;
    float y = u.y; float wid = .30*pow(max(0.,1.-y),.75)*smoothstep(-.04,.22,y)*(.8+.5*n(vec2(vS,t)));
    float d = 1.-smoothstep(wid*.55, wid+.015, abs(x)); float core = 1.-smoothstep(0., wid*.62, abs(x)+y*.12);
    d *= smoothstep(.05,.4, n(vec2(u.x*5.+vS,u.y*4.-t*2.))+1.-y*1.05);
    vec3 c = vC*(1.2+y*.4) + vec3(1.6,1.2,.5)*core*vC.r*.8 + vC*core; gl_FragColor = vec4(c*d*uK, d); }`,
  });

/** Expanding ring used for bell chimes and hits. */
export class Rings {
  group = new THREE.Group();
  private items: { m: THREE.Mesh; t: number; dur: number; size: number }[] = [];
  private geo = new THREE.RingGeometry(0.945, 1, 64);
  spawn(p: THREE.Vector3, color: THREE.Color, size: number, dur: number, flat = false) {
    const m = new THREE.Mesh(
      this.geo,
      new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
    m.position.copy(p);
    if (flat) m.rotation.x = -Math.PI / 2;
    m.userData.flat = flat;
    m.scale.setScalar(0.01);
    this.group.add(m);
    this.items.push({ m, t: 0, dur, size });
  }
  update(dt: number, cam: THREE.Camera) {
    this.items = this.items.filter((r) => {
      r.t += dt;
      const k = r.t / r.dur;
      if (k >= 1) {
        this.group.remove(r.m);
        (r.m.material as THREE.Material).dispose();
        return false;
      }
      r.m.scale.setScalar(r.size * (1 - (1 - k) ** 3) + 0.01);
      (r.m.material as THREE.MeshBasicMaterial).opacity = (1 - k) ** 1.5;
      if (!r.m.userData.flat) r.m.quaternion.copy(cam.quaternion);
      return true;
    });
  }
}
