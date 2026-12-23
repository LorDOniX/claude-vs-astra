export const clamp = (v: number, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const smoothstep = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
/** Frame-rate independent approach towards a target. */
export const damp = (a: number, b: number, rate: number, dt: number) => lerp(a, b, 1 - Math.exp(-rate * dt));
export const TAU = Math.PI * 2;
export const angleDelta = (from: number, to: number) => {
  let d = (to - from) % TAU;
  if (d > Math.PI) d -= TAU;
  if (d < -Math.PI) d += TAU;
  return d;
};
export const easeOut = (t: number) => 1 - (1 - t) * (1 - t) * (1 - t);
export const easeInOut = (t: number) => t * t * (3 - 2 * t);

export type Rng = (() => number) & { range(a: number, b: number): number; pick<T>(a: readonly T[]): T };
export function makeRng(seed: number): Rng {
  let s = seed >>> 0;
  const f = (() => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }) as Rng;
  f.range = (a, b) => a + (b - a) * f();
  f.pick = (a) => a[Math.floor(f() * a.length) % a.length];
  return f;
}

const hash2 = (x: number, y: number) => {
  let h = Math.imul(x, 374761393) + Math.imul(y, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
export function noise2(x: number, y: number) {
  const xi = Math.floor(x),
    yi = Math.floor(y);
  const u = easeInOut(x - xi),
    v = easeInOut(y - yi);
  return lerp(lerp(hash2(xi, yi), hash2(xi + 1, yi), u), lerp(hash2(xi, yi + 1), hash2(xi + 1, yi + 1), u), v);
}
export const fbm2 = (x: number, y: number) =>
  noise2(x, y) * 0.55 + noise2(x * 2.1 + 7, y * 2.1) * 0.28 + noise2(x * 4.3, y * 4.3 + 3) * 0.17;
