import * as THREE from 'three';
import { makeRng, Rng, TAU } from '../core/util';

type Ctx = CanvasRenderingContext2D;

function make(w: number, h: number, draw: (c: Ctx, w: number, h: number) => void, repeat = true) {
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  draw(cv.getContext('2d')!, w, h);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

const rgb = (r: number, g: number, b: number, a = 1) => `rgba(${r | 0},${g | 0},${b | 0},${a})`;
const hex = (h: string) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const tint = (h: string, k: number, a = 1) => {
  const [r, g, b] = hex(h);
  return rgb(Math.min(255, r * k), Math.min(255, g * k), Math.min(255, b * k), a);
};

/** Paints short brush strokes that wrap around the canvas, so the texture tiles. */
function strokes(
  c: Ctx,
  w: number,
  h: number,
  rng: Rng,
  n: number,
  colors: string[],
  len: [number, number],
  wid: [number, number],
  ang: [number, number],
  alpha: [number, number],
) {
  for (let i = 0; i < n; i++) {
    const x = rng() * w,
      y = rng() * h,
      l = rng.range(...len),
      t = rng.range(...wid),
      a = rng.range(...ang);
    c.fillStyle = tint(rng.pick(colors), rng.range(0.85, 1.15), rng.range(...alpha));
    const r = l;
    for (const ox of x < r ? [0, w] : x > w - r ? [0, -w] : [0])
      for (const oy of y < r ? [0, h] : y > h - r ? [0, -h] : [0]) {
        c.save();
        c.translate(x + ox, y + oy);
        c.rotate(a);
        c.beginPath();
        c.moveTo(-l / 2, 0);
        c.quadraticCurveTo(0, -t, l / 2, 0);
        c.quadraticCurveTo(0, t * 0.8, -l / 2, 0);
        c.fill();
        c.restore();
      }
  }
}

function stoneRows(
  c: Ctx,
  w: number,
  h: number,
  rng: Rng,
  o: { rows: number; min: number; max: number; pal: string[]; gap: string; jitter: number; crack: number; g: number },
) {
  c.fillStyle = o.gap;
  c.fillRect(0, 0, w, h);
  const rh = h / o.rows;
  for (let r = 0; r < o.rows; r++) {
    const widths: number[] = [];
    let sum = 0;
    while (sum < w) {
      const v = rng.range(o.min, o.max);
      widths.push(v);
      sum += v;
    }
    const k = w / sum;
    let x = rng() * w * 0.2;
    for (const w0 of widths) {
      const sw = w0 * k,
        y = r * rh,
        g = o.g;
      const j = () => rng.range(-o.jitter, o.jitter);
      const p = [
        [x + g + j(), y + g + j()],
        [x + sw - g + j(), y + g + j()],
        [x + sw - g + j(), y + rh - g + j()],
        [x + g + j(), y + rh - g + j()],
      ];
      const base = rng.pick(o.pal),
        lum = rng.range(0.78, 1.18);
      const seed = (rng() * 1e9) | 0;
      for (const ox of [0, -w]) {
        if (ox && x + sw < w) continue;
        const q = makeRng(seed);
        c.save();
        c.translate(ox, 0);
        c.beginPath();
        p.forEach((v, i) => (i ? c.lineTo(v[0], v[1]) : c.moveTo(v[0], v[1])));
        c.closePath();
        const gr = c.createLinearGradient(x, y, x + sw * 0.3, y + rh);
        gr.addColorStop(0, tint(base, lum * 1.16));
        gr.addColorStop(0.5, tint(base, lum));
        gr.addColorStop(1, tint(base, lum * 0.74));
        c.fillStyle = gr;
        c.fill();
        c.clip();
        for (let i = 0; i < 9; i++) {
          c.fillStyle = tint(base, lum * q.range(0.75, 1.3), 0.32);
          c.beginPath();
          c.ellipse(x + q() * sw, y + q() * rh, q.range(4, sw * 0.35), q.range(2, rh * 0.2), q.range(-0.5, 0.5), 0, TAU);
          c.fill();
        }
        c.strokeStyle = tint(base, lum * 1.45, 0.65);
        c.lineWidth = 3;
        c.beginPath();
        c.moveTo(p[3][0], p[3][1]);
        c.lineTo(p[0][0], p[0][1]);
        c.lineTo(p[1][0], p[1][1]);
        c.stroke();
        c.strokeStyle = tint(base, lum * 0.45, 0.6);
        c.lineWidth = 4;
        c.beginPath();
        c.moveTo(p[1][0], p[1][1]);
        c.lineTo(p[2][0], p[2][1]);
        c.lineTo(p[3][0], p[3][1]);
        c.stroke();
        if (q() < o.crack) {
          c.strokeStyle = tint(o.gap, 1, 0.8);
          c.lineWidth = 2;
          let cx = x + q() * sw,
            cy = y;
          c.beginPath();
          c.moveTo(cx, cy);
          for (let i = 0; i < 5; i++) {
            cx += q.range(-14, 14);
            cy += rh / 4;
            c.lineTo(cx, cy);
          }
          c.stroke();
        }
        c.restore();
      }
      x += sw;
    }
  }
}

export const cobble = () =>
  make(1024, 1024, (c, w, h) =>
    stoneRows(c, w, h, makeRng(11), {
      rows: 11,
      min: 70,
      max: 190,
      pal: ['#9a775a', '#86634f', '#ab8a68', '#765650', '#b5966c', '#8d705c'],
      gap: '#33242a',
      jitter: 9,
      crack: 0.25,
      g: 6,
    }),
  );

export const brick = () =>
  make(512, 512, (c, w, h) =>
    stoneRows(c, w, h, makeRng(5), {
      rows: 9,
      min: 60,
      max: 120,
      pal: ['#8d84a0', '#7c7592', '#9a8fa8', '#726a88'],
      gap: '#2b2440',
      jitter: 4,
      crack: 0.12,
      g: 4,
    }),
  );

export const grass = () =>
  make(1024, 1024, (c, w, h) => {
    const r = makeRng(3);
    c.fillStyle = '#465f2c';
    c.fillRect(0, 0, w, h);
    strokes(c, w, h, r, 900, ['#3a5428', '#50702f', '#2f4a2a', '#5f7a33'], [60, 170], [14, 40], [0, TAU], [0.2, 0.5]);
    strokes(
      c,
      w,
      h,
      r,
      5200,
      ['#5f8436', '#7c9a3c', '#3c5a2a', '#8fa845', '#486a30'],
      [14, 46],
      [2, 5],
      [-2.2, -0.9],
      [0.35, 0.8],
    );
  });

export const roof = () =>
  make(1024, 1024, (c, w, h) => {
    const r = makeRng(9),
      rows = 12,
      cols = 14;
    c.fillStyle = '#3a1218';
    c.fillRect(0, 0, w, h);
    for (let y = rows; y >= -1; y--)
      for (let x = -1; x <= cols; x++) {
        const rr = makeRng((((y + rows) % rows) * 97 + ((x + cols) % cols) * 13 + 1) * 7919);
        const cw = w / cols,
          ch = h / rows,
          px = (x + (((y + rows) % rows) & 1) * 0.5) * cw + rr.range(-4, 4),
          py = y * ch + rr.range(-5, 5);
        const col = rr.pick(['#c04a32', '#a83a30', '#d45c36', '#8f2f30', '#b8482e', '#c9533a']);
        const g = c.createLinearGradient(0, py, 0, py + ch * 1.35);
        g.addColorStop(0, tint(col, 0.6));
        g.addColorStop(0.75, tint(col, rr.range(0.9, 1.15)));
        g.addColorStop(1, tint(col, 1.3));
        c.fillStyle = g;
        c.beginPath();
        c.moveTo(px + 2, py);
        c.lineTo(px + cw - 2, py);
        c.lineTo(px + cw - 3, py + ch * 1.22);
        c.lineTo(px + cw / 2, py + ch * rr.range(1.25, 1.38));
        c.lineTo(px + 3, py + ch * 1.2);
        c.closePath();
        c.fill();
        c.strokeStyle = 'rgba(40,10,20,.6)';
        c.lineWidth = 3;
        c.stroke();
      }
    strokes(c, w, h, r, 500, ['#e07a4a', '#7a2630'], [20, 60], [2, 6], [1.2, 1.9], [0.15, 0.35]);
  });

export const plaster = () =>
  make(512, 512, (c, w, h) => {
    const r = makeRng(21);
    c.fillStyle = '#d9c3a0';
    c.fillRect(0, 0, w, h);
    strokes(c, w, h, r, 420, ['#e6d4b2', '#c9ae8b', '#d2b896', '#bb9f80'], [50, 150], [12, 34], [-0.6, 0.6], [0.15, 0.4]);
    strokes(c, w, h, r, 90, ['#a68a70', '#f0e2c2'], [20, 70], [2, 5], [-1, 1], [0.15, 0.35]);
  });

export const wood = () =>
  make(512, 512, (c, w, h) => {
    const r = makeRng(31);
    c.fillStyle = '#c8b5a4';
    c.fillRect(0, 0, w, h);
    strokes(c, w, h, r, 700, ['#8f7c70', '#e2d3c0', '#a89484', '#78675e'], [80, 260], [3, 9], [-0.05, 0.05], [0.25, 0.6]);
    c.strokeStyle = 'rgba(50,30,30,.55)';
    c.lineWidth = 5;
    for (let i = 0; i < 4; i++) {
      c.beginPath();
      c.moveTo(0, i * 128 + 2);
      c.lineTo(w, i * 128 + 2);
      c.stroke();
    }
  });

/** Neutral stroke textures: the vertex colour gives them their hue. */
export const leaf = () =>
  make(512, 512, (c, w, h) => {
    const r = makeRng(41);
    c.fillStyle = '#6d6d6d';
    c.fillRect(0, 0, w, h);
    strokes(c, w, h, r, 700, ['#555555', '#7a7a7a', '#474747'], [30, 60], [10, 18], [0, TAU], [0.5, 0.9]);
    strokes(c, w, h, r, 1500, ['#b0b0b0', '#d8d8d8', '#8d8d8d', '#f4f4f4'], [16, 38], [5, 11], [0, TAU], [0.55, 0.95]);
  });
export const rock = () =>
  make(512, 512, (c, w, h) => {
    const r = makeRng(43);
    c.fillStyle = '#b9b9b9';
    c.fillRect(0, 0, w, h);
    strokes(c, w, h, r, 500, ['#9a9a9a', '#d4d4d4', '#aaaaaa', '#868686'], [40, 150], [6, 20], [0.4, 0.9], [0.25, 0.5]);
    strokes(c, w, h, r, 160, ['#f2f2f2', '#707070'], [20, 90], [1.5, 4], [0.3, 1.0], [0.3, 0.6]);
  });
export const bark = () =>
  make(256, 512, (c, w, h) => {
    const r = makeRng(47);
    c.fillStyle = '#9b8a86';
    c.fillRect(0, 0, w, h);
    strokes(c, w, h, r, 500, ['#5d4c4c', '#c2ada2', '#7a6664', '#4a3a40'], [60, 200], [4, 12], [1.45, 1.7], [0.3, 0.7]);
  });

const GLASS = ['#1f45d8', '#2a78f0', '#3fc6f2', '#d8244e', '#ec3b62', '#8e2fc4', '#b04ae0', '#1a2f9c', '#5a2ad0', '#1f45d8'];
function shard(c: Ctx, pts: [number, number][], col: string, lw: number, rng: Rng) {
  c.beginPath();
  pts.forEach((p, i) => (i ? c.lineTo(...p) : c.moveTo(...p)));
  c.closePath();
  const xs = pts.map((p) => p[0]),
    ys = pts.map((p) => p[1]);
  const g = c.createLinearGradient(Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys));
  g.addColorStop(0, tint(col, rng.range(1.0, 1.45)));
  g.addColorStop(1, tint(col, rng.range(0.55, 0.95)));
  c.fillStyle = g;
  c.fill();
  c.strokeStyle = '#080612';
  c.lineWidth = lw;
  c.lineJoin = 'round';
  c.stroke();
}

/** Tall gothic window: diamonds, tears and flame bands in lead lines. Alpha is zero outside the arch. */
export const lancet = (seed: number) =>
  make(
    256,
    768,
    (c, w, h) => {
      const r = makeRng(seed);
      c.clearRect(0, 0, w, h);
      c.save();
      const arch = () => {
        c.beginPath();
        c.moveTo(4, h - 4);
        c.lineTo(4, 190);
        c.quadraticCurveTo(14, 60, w / 2, 4);
        c.quadraticCurveTo(w - 14, 60, w - 4, 190);
        c.lineTo(w - 4, h - 4);
        c.closePath();
      };
      arch();
      c.clip();
      c.fillStyle = '#16205e';
      c.fillRect(0, 0, w, h);
      const cols = 4,
        cw = w / cols,
        rows = 12,
        ch = h / rows;
      for (let y = -1; y <= rows; y++)
        for (let x = 0; x < 2; x++) {
          const rr = makeRng(seed * 71 + y * 31 + x * 5);
          // mirrored left/right so the window reads as a design, not noise
          for (const m of [0, 1]) {
            const X = (v: number) => (m ? w - v : v),
              x0 = x * cw,
              y0 = y * ch;
            const q = makeRng(seed * 71 + y * 31 + x * 5 + 99);
            const a = rr,
              pick = () => GLASS[Math.floor(q() * GLASS.length)];
            const off = x === 0 ? 0 : ch * 0.5;
            shard(
              c,
              [
                [X(x0), y0 + off],
                [X(x0 + cw), y0 + off + ch * 0.45],
                [X(x0 + cw), y0 + off + ch * 1.45],
                [X(x0), y0 + off + ch],
              ],
              pick(),
              5,
              a,
            );
            shard(
              c,
              [
                [X(x0 + cw * 0.5), y0 + off + ch * 0.25],
                [X(x0 + cw * 0.82), y0 + off + ch * 0.75],
                [X(x0 + cw * 0.5), y0 + off + ch * 1.22],
                [X(x0 + cw * 0.18), y0 + off + ch * 0.75],
              ],
              pick(),
              4,
              a,
            );
          }
        }
      // central spine of tears
      for (let y = 0; y < 5; y++) {
        const cy = 150 + y * 128,
          col = ['#d8244e', '#3fc6f2', '#ec3b62', '#e8e2f4', '#2a78f0'][(y + seed) % 5];
        c.beginPath();
        c.moveTo(w / 2, cy - 62);
        c.quadraticCurveTo(w / 2 + 40, cy + 6, w / 2, cy + 40);
        c.quadraticCurveTo(w / 2 - 40, cy + 6, w / 2, cy - 62);
        const g = c.createRadialGradient(w / 2, cy, 4, w / 2, cy, 52);
        g.addColorStop(0, tint(col, 1.5));
        g.addColorStop(1, tint(col, 0.75));
        c.fillStyle = g;
        c.fill();
        c.strokeStyle = '#080612';
        c.lineWidth = 6;
        c.stroke();
      }
      // rose medallion low in the window
      const my = h - 120;
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * TAU,
          b = ((i + 1) / 12) * TAU;
        shard(
          c,
          [
            [w / 2, my],
            [w / 2 + Math.cos(a) * 70, my + Math.sin(a) * 70],
            [w / 2 + Math.cos(b) * 70, my + Math.sin(b) * 70],
          ],
          i & 1 ? '#b04ae0' : '#ec3b62',
          4,
          r,
        );
      }
      c.fillStyle = '#ffe9c0';
      c.beginPath();
      c.arc(w / 2, my, 20, 0, TAU);
      c.fill();
      c.strokeStyle = '#080612';
      c.lineWidth = 5;
      c.stroke();
      c.strokeStyle = '#0a0716';
      c.lineWidth = 9;
      c.beginPath();
      c.moveTo(w / 2, 0);
      c.lineTo(w / 2, h);
      for (let y = 190; y < h; y += 145) {
        c.moveTo(0, y);
        c.lineTo(w, y);
      }
      c.stroke();
      c.restore();
      arch();
      c.strokeStyle = '#0a0716';
      c.lineWidth = 12;
      c.stroke();
    },
    false,
  );

export const rose = () =>
  make(
    1024,
    1024,
    (c, w) => {
      const r = makeRng(77),
        m = w / 2;
      c.clearRect(0, 0, w, w);
      c.save();
      c.beginPath();
      c.arc(m, m, m - 6, 0, TAU);
      c.clip();
      c.fillStyle = '#131a5a';
      c.fillRect(0, 0, w, w);
      const P = (rad: number, a: number): [number, number] => [m + Math.cos(a) * rad, m + Math.sin(a) * rad];
      const N = 12;
      for (let i = 0; i < N * 3; i++) {
        const a = (i / (N * 3)) * TAU,
          b = ((i + 1) / (N * 3)) * TAU;
        shard(c, [P(180, a), P(505, a), P(505, b), P(180, b)], ['#1a2f9c', '#2a78f0', '#8e2fc4'][i % 3], 6, r);
        shard(
          c,
          [P(200, (a + b) / 2), P(300, a + 0.03), P(330, (a + b) / 2), P(300, b - 0.03)],
          ['#3fc6f2', '#e8a23a', '#d8244e'][i % 3],
          5,
          r,
        );
      }
      for (let i = 0; i < N; i++) {
        const a = ((i + 0.5) / N) * TAU,
          [x, y] = P(392, a);
        c.fillStyle = '#0a0716';
        c.beginPath();
        c.arc(x, y, 88, 0, TAU);
        c.fill();
        c.fillStyle = '#1c39b8';
        c.beginPath();
        c.arc(x, y, 78, 0, TAU);
        c.fill();
        for (let k = 0; k < 6; k++) {
          const t = a + (k / 6) * TAU,
            px = x + Math.cos(t) * 46,
            py = y + Math.sin(t) * 46;
          const g = c.createRadialGradient(px, py, 2, px, py, 26);
          g.addColorStop(0, '#8fe4ff');
          g.addColorStop(1, '#2468ea');
          c.fillStyle = g;
          c.beginPath();
          c.arc(px, py, 24, 0, TAU);
          c.fill();
          c.strokeStyle = '#080612';
          c.lineWidth = 6;
          c.stroke();
        }
        c.fillStyle = '#ffe6b8';
        c.beginPath();
        c.arc(x, y, 19, 0, TAU);
        c.fill();
        c.stroke();
        const [rx, ry] = P(470, (i / N) * TAU);
        c.fillStyle = '#e02a50';
        c.beginPath();
        c.arc(rx, ry, 30, 0, TAU);
        c.fill();
        c.lineWidth = 7;
        c.stroke();
        const [sx, sy] = P(268, (i / N) * TAU);
        c.fillStyle = '#e8324e';
        c.beginPath();
        c.arc(sx, sy, 24, 0, TAU);
        c.fill();
        c.stroke();
      }
      c.fillStyle = '#c81e44';
      c.beginPath();
      c.arc(m, m, 190, 0, TAU);
      c.fill();
      c.strokeStyle = '#080612';
      c.lineWidth = 12;
      c.stroke();
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * TAU - Math.PI / 2,
          d = TAU / 20;
        shard(c, [P(168, a), P(78, a + d), P(30, a), P(78, a - d)], i & 1 ? '#ffe2c4' : '#ffd0a0', 7, r);
      }
      c.fillStyle = '#e8506a';
      c.beginPath();
      c.arc(m, m, 48, 0, TAU);
      c.fill();
      c.lineWidth = 8;
      c.stroke();
      c.fillStyle = '#fff0d0';
      c.beginPath();
      c.arc(m, m, 20, 0, TAU);
      c.fill();
      c.restore();
      c.strokeStyle = '#0a0716';
      c.lineWidth = 14;
      c.beginPath();
      c.arc(m, m, m - 8, 0, TAU);
      c.stroke();
    },
    false,
  );

export const banner = () =>
  make(
    256,
    512,
    (c, w, h) => {
      const r = makeRng(61);
      c.clearRect(0, 0, w, h);
      c.beginPath();
      c.moveTo(0, 0);
      c.lineTo(w, 0);
      c.lineTo(w, h * 0.84);
      c.lineTo(w / 2, h);
      c.lineTo(0, h * 0.84);
      c.closePath();
      c.clip();
      c.fillStyle = '#6a1838';
      c.fillRect(0, 0, w, h);
      strokes(c, w, h, r, 260, ['#7d2044', '#4f1030', '#8d2a4c'], [80, 240], [6, 16], [1.5, 1.64], [0.25, 0.5]);
      c.strokeStyle = '#c9975a';
      c.lineWidth = 7;
      c.strokeRect(14, -10, w - 28, h * 0.8);
      for (const [y, s] of [
        [130, 1],
        [300, 1.15],
      ] as const) {
        c.save();
        c.translate(w / 2, y);
        c.scale(s, s);
        c.fillStyle = '#d6a765';
        for (let i = 0; i < 16; i++) {
          c.rotate(TAU / 16);
          c.beginPath();
          c.moveTo(-5, 30);
          c.lineTo(0, i & 1 ? 48 : 64);
          c.lineTo(5, 30);
          c.fill();
        }
        c.beginPath();
        c.arc(0, 0, 32, 0, TAU);
        c.fill();
        c.fillStyle = '#4f1030';
        c.beginPath();
        c.moveTo(0, -24);
        c.lineTo(12, 0);
        c.lineTo(0, 24);
        c.lineTo(-12, 0);
        c.fill();
        c.restore();
      }
    },
    false,
  );

/** Polished cathedral floor: large hexagons with thin seams. */
export const hexFloor = () =>
  make(1024, 1024, (c, w, h) => {
    const r = makeRng(71);
    c.fillStyle = '#1c1630';
    c.fillRect(0, 0, w, h);
    const nx = 4,
      sx = w / nx,
      sy = h / 4;
    for (let y = -1; y <= 4; y++)
      for (let x = -1; x <= nx; x++) {
        const q = makeRng(((y + 4) % 4) * 17 + ((x + nx) % nx) * 5 + 3);
        const cx = (x + (((y + 4) % 4) & 1 ? 0.5 : 0)) * sx,
          cy = y * sy + sy / 2;
        c.beginPath();
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * TAU + Math.PI / 6;
          const px = cx + Math.cos(a) * sx * 0.565,
            py = cy + Math.sin(a) * sy * 0.655;
          i ? c.lineTo(px, py) : c.moveTo(px, py);
        }
        c.closePath();
        const k = q.range(0.8, 1.25);
        const g = c.createLinearGradient(cx - 90, cy - 90, cx + 90, cy + 90);
        g.addColorStop(0, tint('#4a4066', k));
        g.addColorStop(1, tint('#352c52', k));
        c.fillStyle = g;
        c.fill();
        c.strokeStyle = '#120d22';
        c.lineWidth = 7;
        c.stroke();
      }
    strokes(c, w, h, r, 300, ['#5c5080', '#2a2244'], [60, 200], [3, 10], [0.4, 0.9], [0.08, 0.22]);
  });

/** Soft pools of window light, laid over the cathedral floor. */
export const lightPools = (seed: number) =>
  make(256, 512, (c, w, h) => {
    const r = makeRng(seed);
    c.fillStyle = '#000';
    c.fillRect(0, 0, w, h);
    c.globalCompositeOperation = 'lighter';
    c.filter = 'blur(3px)';
    const cols = ['#e0287a', '#2f6cf4', '#8a34e0', '#38b8f0', '#e84488', '#5a3cf0'];
    for (let i = 0; i < 230; i++) {
      const x = r() * w,
        y = r() * h,
        col = r.pick(cols);
      c.fillStyle = tint(col, 1, r.range(0.18, 0.5));
      c.save();
      c.translate(x, y);
      c.rotate(r.range(0.25, 0.6));
      c.fillRect(-r.range(4, 16), -r.range(10, 40), r.range(8, 30), r.range(20, 70));
      c.restore();
    }
  });

export const soft = () =>
  make(
    64,
    64,
    (c) => {
      const g = c.createRadialGradient(32, 32, 0, 32, 32, 32);
      g.addColorStop(0, 'rgba(255,255,255,1)');
      g.addColorStop(0.35, 'rgba(255,255,255,.55)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      c.fillStyle = g;
      c.fillRect(0, 0, 64, 64);
    },
    false,
  );
