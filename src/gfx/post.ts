import * as THREE from 'three';

const VS = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }';

/** Scene -> HDR target -> bloom pyramid -> graded image on screen. */
export class Post {
  main: THREE.WebGLRenderTarget;
  private mips: THREE.WebGLRenderTarget[] = [];
  private quad: THREE.Mesh;
  private qs = new THREE.Scene();
  private cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private down: THREE.ShaderMaterial;
  private up: THREE.ShaderMaterial;
  final: THREE.ShaderMaterial;

  constructor(
    private r: THREE.WebGLRenderer,
    private samples: number,
  ) {
    this.main = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples });
    for (let i = 0; i < 6; i++)
      this.mips.push(new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false }));
    const mat = (uniforms: Record<string, THREE.IUniform>, fs: string, extra = {}) =>
      new THREE.ShaderMaterial({ uniforms, vertexShader: VS, fragmentShader: fs, depthTest: false, depthWrite: false, ...extra });
    this.down = mat(
      { t: { value: null }, px: { value: new THREE.Vector2() }, first: { value: 0 } },
      `
      varying vec2 vUv; uniform sampler2D t; uniform vec2 px; uniform float first;
      vec3 s(vec2 o){ return min(texture2D(t, vUv + o*px).rgb, vec3(5.)); }
      void main(){
        vec3 c = s(vec2(0.))*.25 + (s(vec2(-1.,-1.))+s(vec2(1.,-1.))+s(vec2(-1.,1.))+s(vec2(1.,1.)))*.125 + (s(vec2(-2.,0.))+s(vec2(2.,0.))+s(vec2(0.,2.))+s(vec2(0.,-2.)))*.0625;
        if(first > .5){ float l = max(c.r, max(c.g, c.b)); c *= smoothstep(.75, 1.7, l); }
        gl_FragColor = vec4(c, 1.);
      }`,
    );
    this.up = mat(
      { t: { value: null }, px: { value: new THREE.Vector2() }, k: { value: 1 } },
      `
      varying vec2 vUv; uniform sampler2D t; uniform vec2 px; uniform float k;
      vec3 s(float x, float y){ return texture2D(t, vUv + vec2(x,y)*px).rgb; }
      void main(){ gl_FragColor = vec4((s(0.,0.)*4. + (s(1.,0.)+s(-1.,0.)+s(0.,1.)+s(0.,-1.))*2. + s(1.,1.)+s(-1.,1.)+s(1.,-1.)+s(-1.,-1.))/16.*k, 1.); }`,
      { blending: THREE.AdditiveBlending, transparent: true },
    );
    this.final = mat(
      {
        t: { value: null },
        b: { value: null },
        uHurt: { value: 0 },
        uWhite: { value: 0 },
        uWhiteCol: { value: new THREE.Color(1, 0.93, 0.74) },
        uDash: { value: 0 },
        uBlack: { value: 0 },
        uTime: { value: 0 },
        uTint: { value: new THREE.Color(1, 1, 1) },
        uExp: { value: 1.12 },
        uAspect: { value: 1.7 },
      },
      `
      varying vec2 vUv; uniform sampler2D t, b; uniform float uHurt, uWhite, uDash, uBlack, uTime, uExp, uAspect; uniform vec3 uWhiteCol, uTint;
      vec3 tone(vec3 x){ x *= uExp; return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14), 0., 1.); }
      void main(){
        vec2 c = vUv - .5; vec3 col;
        if(uDash > .01){ col = vec3(0.); for(int i=0;i<7;i++){ col += texture2D(t, .5 + c*(1. - float(i)*.014*uDash)).rgb; } col /= 7.; }
        else col = texture2D(t, vUv).rgb;
        col += texture2D(b, vUv).rgb * .7;
        col = tone(col * uTint);
        float l = dot(col, vec3(.299,.587,.114));
        col = mix(vec3(l), col, 1.16);
        // lift the shadows to violet, keep the lights warm
        col = mix(col + vec3(.020,.006,.045)*(1.-l), col*vec3(1.03,1.,.95), smoothstep(.1,.8,l));
        float r = length(c * vec2(uAspect*.62, 1.05));
        col *= mix(1., .30, smoothstep(.34, .92, r));
        col = mix(col, vec3(.62,.03,.05), uHurt * smoothstep(.18,.75, r));
        col = mix(col, uWhiteCol, uWhite);
        col *= 1. - uBlack;
        col = pow(max(col, 0.), vec3(1./2.2));
        col += (fract(sin(dot(gl_FragCoord.xy + uTime, vec2(12.9898,78.233)))*43758.5453) - .5) * .012;
        gl_FragColor = vec4(col, 1.);
      }`,
    );
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.down);
    this.quad.frustumCulled = false;
    this.qs.add(this.quad);
  }

  size(w: number, h: number) {
    this.main.setSize(w, h);
    this.final.uniforms.uAspect.value = w / h;
    this.mips.forEach((m, i) => m.setSize(Math.max(2, w >> (i + 1)), Math.max(2, h >> (i + 1))));
  }
  private pass(m: THREE.Material, to: THREE.WebGLRenderTarget | null, clear = true) {
    this.quad.material = m;
    this.r.setRenderTarget(to);
    this.r.autoClear = clear;
    this.r.render(this.qs, this.cam);
  }
  render(scene: THREE.Scene, cam: THREE.Camera, vm: THREE.Scene | null, vmCam: THREE.Camera) {
    const r = this.r;
    r.setRenderTarget(this.main);
    r.autoClear = true;
    r.render(scene, cam);
    if (vm) {
      r.autoClear = false;
      r.clearDepth();
      const sh = r.shadowMap.autoUpdate;
      r.shadowMap.autoUpdate = false;
      r.render(vm, vmCam);
      r.shadowMap.autoUpdate = sh;
    }
    let src: THREE.WebGLRenderTarget = this.main;
    this.mips.forEach((m, i) => {
      this.down.uniforms.t.value = src.texture;
      this.down.uniforms.px.value.set(1 / src.width, 1 / src.height);
      this.down.uniforms.first.value = i === 0 ? 1 : 0;
      this.pass(this.down, m);
      src = m;
    });
    for (let i = this.mips.length - 1; i > 0; i--) {
      const s = this.mips[i];
      this.up.uniforms.t.value = s.texture;
      this.up.uniforms.px.value.set(1 / s.width, 1 / s.height);
      this.up.uniforms.k.value = 0.72;
      this.pass(this.up, this.mips[i - 1], false);
    }
    this.final.uniforms.t.value = this.main.texture;
    this.final.uniforms.b.value = this.mips[0].texture;
    this.pass(this.final, null);
  }
}
