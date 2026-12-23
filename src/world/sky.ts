import * as THREE from 'three';
import { time } from '../gfx/materials';

export function sky() {
  const u = { uTime: time, uDawn: { value: 0 } };
  const m = new THREE.Mesh(
    new THREE.SphereGeometry(600, 32, 20),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: u,
      vertexShader:
        'varying vec3 d; void main(){ d = position; vec4 p = projectionMatrix * mat4(mat3(viewMatrix)) * vec4(position, 1.); gl_Position = p.xyww; }',
      fragmentShader: `varying vec3 d; uniform float uTime, uDawn;
      float h(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
      float n(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x), mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x), f.y); }
      float fbm(vec2 p){ float a=.5, s=0.; mat2 r = mat2(.8,.6,-.6,.8); for(int i=0;i<6;i++){ s+=a*n(p); p=r*p*2.07+3.1; a*=.5; } return s; }
      void main(){
        vec3 v = normalize(d); float y = max(v.y, 0.); vec2 p = v.xz / (y + .22) * 1.05;
        vec2 w = vec2(fbm(p*.9 + uTime*.008), fbm(p*.9 + 5.2 - uTime*.006));
        float c = fbm(p*1.25 + w*1.9 + vec2(uTime*.01, 0.)); float c2 = fbm(p*2.6 + w*2.6 + 9.);
        float body = smoothstep(.36, .70, c); float edge = smoothstep(.40,.54,c) * (1. - smoothstep(.54,.74,c));
        float glow = pow(max(0., dot(v, normalize(vec3(.05,.22,-1.)))), 5.);
        vec3 deep = mix(vec3(.055,.035,.13), vec3(.30,.12,.26), uDawn), mid = mix(vec3(.17,.115,.31), vec3(.62,.29,.42), uDawn), lit = mix(vec3(.30,.225,.43), vec3(.78,.42,.40), uDawn);
        vec3 col = mix(mid, deep, body);
        col = mix(col, lit, edge*(.35+.65*c2)*(.55+glow*1.1));
        col += lit * glow * (1.-body) * mix(.22,.5,uDawn);
        vec3 hz = mix(vec3(.20,.135,.31), vec3(.60,.32,.38), uDawn);
        col = mix(hz, col, smoothstep(-.02, .28, v.y));
        gl_FragColor = vec4(col, 1.);
      }`,
    }),
  );
  m.frustumCulled = false;
  m.renderOrder = -10;
  return { mesh: m, u };
}
