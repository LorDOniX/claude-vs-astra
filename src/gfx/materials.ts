import * as THREE from 'three';
import * as T from './textures';

export const FOG_MAX = 0.8;
// Fog never fully hides things, so the castle stays visible as a pale silhouette.
THREE.ShaderChunk.fog_fragment = /* glsl */ `
#ifdef USE_FOG
  float fogD = vFogDepth * fogDensity;
  float fogFactor = (1.0 - exp(-fogD * fogD)) * ${FOG_MAX.toFixed(2)};
  gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, fogFactor);
#endif`;

export const time = { value: 0 };

export type Mats = Record<string, THREE.Material>;
let cache: Mats | null = null;

export function envTexture(renderer: THREE.WebGLRenderer) {
  // small studio of coloured panels: gives armour its cool and warm highlights
  const s = new THREE.Scene();
  s.add(
    new THREE.Mesh(
      new THREE.SphereGeometry(20, 16, 12),
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        vertexShader:
          'varying vec3 p; void main(){ p = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
        fragmentShader:
          'varying vec3 p; void main(){ float h = p.y; vec3 c = mix(vec3(.05,.04,.1), vec3(.32,.28,.55), smoothstep(-.4,.7,h)); c = mix(c, vec3(1.5,1.5,1.9), smoothstep(.80,.92,h)); gl_FragColor = vec4(c,1.); }',
      }),
    ),
  );
  const panel = (c: number, k: number, x: number, y: number, z: number, w: number, h: number) => {
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(w, h),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k), side: THREE.DoubleSide }),
    );
    m.position.set(x, y, z);
    m.lookAt(0, 0, 0);
    s.add(m);
  };
  panel(0xb9c8ff, 5, 8, 7, 6, 5, 7);
  panel(0xffa050, 4, -9, 1, 5, 4, 5);
  panel(0xd070ff, 3, 2, 3, -10, 9, 4);
  panel(0xc8d4ff, 4, -5, 9, -4, 4, 4);
  const p = new THREE.PMREMGenerator(renderer);
  const t = p.fromScene(s, 0.03).texture;
  p.dispose();
  return t;
}

const glow = (c: number, k: number, extra: THREE.MeshBasicMaterialParameters = {}) =>
  new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k), ...extra });

export function materials(): Mats {
  if (cache) return cache;
  const L = (map: THREE.Texture | null, extra: THREE.MeshLambertMaterialParameters = {}) =>
    new THREE.MeshLambertMaterial({ map, vertexColors: true, ...extra });
  const brick = T.brick(),
    rock = T.rock(),
    leaf = T.leaf();
  const glass = (seed: number) => {
    const m = new THREE.MeshBasicMaterial({ map: T.lancet(seed), alphaTest: 0.5, color: new THREE.Color(1.75, 1.6, 1.9) });
    return m;
  };
  const wind = (m: THREE.Material, amt: number) => {
    m.onBeforeCompile = (s) => {
      s.uniforms.uTime = time;
      s.vertexShader =
        'uniform float uTime;\n' +
        s.vertexShader.replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
        #ifdef USE_INSTANCING
          vec3 ip = instanceMatrix[3].xyz;
        #else
          vec3 ip = position;
        #endif
        transformed.xz += vec2(sin(uTime*1.3 + ip.x*.6 + position.y*1.2), cos(uTime*1.1 + ip.z*.5 + position.x)) * ${amt.toFixed(3)} * (0.4 + position.y);`,
        );
    };
    m.customProgramCacheKey = () => 'wind' + amt;
    return m;
  };
  return (cache = {
    plaster: L(T.plaster()),
    wood: L(T.wood()),
    roof: L(T.roof()),
    brick: L(brick),
    rock: L(rock),
    bark: L(T.bark()),
    cobble: L(T.cobble()),
    plain: L(null),
    cloth: L(null, { side: THREE.DoubleSide }),
    leaf: wind(L(leaf, { side: THREE.DoubleSide }), 0.025),
    pine: wind(L(leaf, { side: THREE.DoubleSide }), 0.012),
    gold: new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.65, roughness: 0.4, envMapIntensity: 0.7 }),
    metal: new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.55, roughness: 0.42, envMapIntensity: 0.55 }),
    window: glow(0xff9a2e, 1.9),
    lamp: glow(0xffc23a, 3.0),
    red: glow(0xff3a1c, 2.4),
    teal: glow(0x35f0c0, 1.8),
    goldGlow: glow(0xffb844, 1.7),
    blueGlow: glow(0x58a8ff, 2.2),
    farwin: glow(0xff9a3c, 3.4),
    glassA: glass(4),
    glassB: glass(19),
    glassC: glass(33),
    rose: new THREE.MeshBasicMaterial({ map: T.rose(), alphaTest: 0.5, color: new THREE.Color(1.6, 1.5, 1.75) }),
    banner: new THREE.MeshLambertMaterial({ map: T.banner(), vertexColors: true, alphaTest: 0.5, side: THREE.DoubleSide }),
  });
}

/** Lets a character material flash when hit and gives it a coloured rim, per instance. */
export interface ActorUniforms {
  uFlash: { value: THREE.Color };
  uRim: { value: THREE.Color };
  uFade: { value: number };
}
export function actorMaterial<M extends THREE.Material>(base: M, u: ActorUniforms): M {
  const m = base.clone() as M;
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u);
    s.fragmentShader =
      'uniform vec3 uFlash; uniform vec3 uRim; uniform float uFade;\n' +
      s.fragmentShader.replace(
        '#include <opaque_fragment>',
        `
        #ifndef NO_RIM
          float rimK = pow(1.0 - clamp(abs(dot(normalize(vNormal), normalize(vViewPosition))), 0., 1.), 3.5);
          outgoingLight += uRim * rimK;
        #endif
        outgoingLight = mix(outgoingLight, uFlash, clamp(max(uFlash.r, max(uFlash.g, uFlash.b)) * .55, 0., .85));
        if (uFade > 0.0) {
          vec2 dp = floor(gl_FragCoord.xy / 3.0);
          if (fract(sin(dot(dp, vec2(12.9898, 78.233))) * 43758.5453) < uFade) discard;
          outgoingLight += vec3(1.6, .9, .3) * uFade;
        }
        #include <opaque_fragment>`,
      );
  };
  m.customProgramCacheKey = () => 'actor';
  return m;
}
