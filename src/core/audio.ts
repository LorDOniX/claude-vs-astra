import { makeRng } from './util';

type Mood = 'none' | 'vale' | 'keep' | 'boss' | 'silence' | 'dawn' | 'crown';
const midi = (n: number) => 440 * Math.pow(2, (n - 69) / 12);

/** Every sound in the game is synthesised here; there are no audio files. */
export class Audio {
  ctx: AudioContext | null = null;
  private master!: GainNode;
  private sfx!: GainNode;
  private mus!: GainNode;
  private rev!: ConvolverNode;
  private revIn!: GainNode;
  private noise!: AudioBuffer;
  private wind!: GainNode;
  private mood: Mood = 'none';
  private next = 0;
  private step = 0;
  private rng = makeRng(5);
  private bus: GainNode | null = null;
  intensity = 0;
  muted = false;
  volume = 0.8;
  music = 0.5;

  start() {
    if (this.ctx) {
      void this.ctx.resume();
      return;
    }
    const c = (this.ctx = new AudioContext());
    const comp = c.createDynamicsCompressor();
    comp.threshold.value = -16;
    comp.ratio.value = 5;
    comp.connect(c.destination);
    this.master = c.createGain();
    this.master.gain.value = this.muted ? 0 : this.volume;
    this.master.connect(comp);
    this.sfx = c.createGain();
    this.sfx.gain.value = 0.9;
    this.sfx.connect(this.master);
    this.mus = c.createGain();
    this.mus.gain.value = this.music;
    this.mus.connect(this.master);
    const len = c.sampleRate * 2;
    this.noise = c.createBuffer(1, len, c.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    const ir = c.createBuffer(2, c.sampleRate * 3.2, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const x = ir.getChannelData(ch);
      for (let i = 0; i < x.length; i++) x[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / x.length, 2.6);
    }
    this.rev = c.createConvolver();
    this.rev.buffer = ir;
    this.revIn = c.createGain();
    this.revIn.gain.value = 0.32;
    this.revIn.connect(this.rev);
    this.rev.connect(this.master);
    const w = c.createBufferSource();
    w.buffer = this.noise;
    w.loop = true;
    const f = c.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = 420;
    f.Q.value = 0.5;
    this.wind = c.createGain();
    this.wind.gain.value = 0;
    const lfo = c.createOscillator(),
      lg = c.createGain();
    lfo.frequency.value = 0.09;
    lg.gain.value = 190;
    lfo.connect(lg).connect(f.frequency);
    lfo.start();
    w.connect(f).connect(this.wind).connect(this.master);
    w.start();
    const m = this.mood;
    this.mood = 'none';
    this.setMood(m);
  }
  levels(volume: number, music: number) {
    this.volume = volume;
    this.music = music;
    if (!this.ctx) return;
    this.master.gain.setTargetAtTime(this.muted ? 0 : volume, this.ctx.currentTime, 0.05);
    this.mus.gain.setTargetAtTime(music, this.ctx.currentTime, 0.05);
  }
  toggleMute() {
    this.muted = !this.muted;
    if (this.ctx) this.master.gain.setTargetAtTime(this.muted ? 0 : this.volume, this.ctx.currentTime, 0.05);
    return this.muted;
  }
  suspend(on: boolean) {
    if (this.ctx) void (on ? this.ctx.suspend() : this.ctx.resume());
  }

  private tone(
    f: number,
    o: {
      type?: OscillatorType;
      t?: number;
      a?: number;
      d: number;
      g: number;
      to?: number;
      bus?: AudioNode;
      wet?: number;
      det?: number;
    },
  ) {
    const c = this.ctx;
    if (!c) return;
    const t = o.t ?? c.currentTime,
      s = c.createOscillator(),
      g = c.createGain();
    s.type = o.type ?? 'sine';
    s.frequency.setValueAtTime(f, t);
    if (o.to) s.frequency.exponentialRampToValueAtTime(o.to, t + o.d);
    if (o.det) s.detune.value = o.det;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(o.g, t + (o.a ?? 0.004));
    g.gain.exponentialRampToValueAtTime(0.0001, t + (o.a ?? 0.004) + o.d);
    s.connect(g).connect(o.bus ?? this.sfx);
    if (o.wet) {
      const w = c.createGain();
      w.gain.value = o.wet;
      g.connect(w).connect(this.revIn);
    }
    s.start(t);
    s.stop(t + (o.a ?? 0) + o.d + 0.05);
  }
  private hiss(o: {
    t?: number;
    d: number;
    g: number;
    f: number;
    to?: number;
    q?: number;
    type?: BiquadFilterType;
    a?: number;
    wet?: number;
    bus?: AudioNode;
  }) {
    const c = this.ctx;
    if (!c) return;
    const t = o.t ?? c.currentTime,
      s = c.createBufferSource(),
      f = c.createBiquadFilter(),
      g = c.createGain();
    s.buffer = this.noise;
    f.type = o.type ?? 'bandpass';
    f.Q.value = o.q ?? 1;
    f.frequency.setValueAtTime(o.f, t);
    if (o.to) f.frequency.exponentialRampToValueAtTime(o.to, t + o.d);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(o.g, t + (o.a ?? 0.005));
    g.gain.exponentialRampToValueAtTime(0.0001, t + o.d);
    s.connect(f)
      .connect(g)
      .connect(o.bus ?? this.sfx);
    if (o.wet) {
      const w = c.createGain();
      w.gain.value = o.wet;
      g.connect(w).connect(this.revIn);
    }
    s.start(t, Math.random());
    s.stop(t + o.d + 0.05);
  }

  /** Bell with inharmonic partials; the hum outlives the strike. */
  bell(f: number, g = 0.5, long = 1) {
    [
      [0.5, 1, 6],
      [1, 0.8, 4.5],
      [1.19, 0.55, 3.6],
      [1.5, 0.35, 2.8],
      [2, 0.6, 2.2],
      [2.74, 0.3, 1.3],
      [3.76, 0.2, 0.8],
      [5.4, 0.12, 0.4],
    ].forEach(([m, a, d]) => {
      this.tone(f * m, { d: d * long, g: g * a * 0.34, wet: 0.9 });
      this.tone(f * m * 1.003, { d: d * long * 0.8, g: g * a * 0.14 });
    });
    this.hiss({ d: 0.06, g: g * 0.5, f: 3200 });
  }
  swing(i: number) {
    this.hiss({ d: 0.24, g: 0.42, f: i === 2 ? 500 : 750, to: i === 2 ? 2200 : 2900, q: 1.4, a: 0.05 });
    this.tone(i === 2 ? 150 : 210, { d: 0.14, g: 0.05, to: 90 });
  }
  hit(big = false) {
    this.tone(big ? 95 : 140, { d: 0.2, g: 0.6, to: 45 });
    this.hiss({ d: 0.13, g: 0.5, f: 1800, to: 500, q: 0.8 });
    for (const f of [1240, 1873, 2710])
      this.tone(f * (0.95 + Math.random() * 0.1), { type: 'triangle', d: big ? 0.45 : 0.22, g: 0.09, wet: 0.3 });
  }
  clang() {
    for (const f of [820, 1310, 2190, 3170])
      this.tone(f * (0.97 + Math.random() * 0.06), { type: 'triangle', d: 0.42, g: 0.17, wet: 0.5 });
    this.hiss({ d: 0.05, g: 0.5, f: 4200 });
  }
  counter() {
    this.clang();
    this.bell(587, 0.4, 0.5);
    this.tone(60, { d: 0.5, g: 0.7, to: 30 });
  }
  cast() {
    this.hiss({ d: 0.5, g: 0.5, f: 380, to: 1900, q: 0.7, a: 0.02, wet: 0.4 });
    this.tone(190, { d: 0.32, g: 0.28, to: 560, type: 'triangle' });
  }
  boom(k = 1) {
    this.tone(110, { d: 0.55 * k, g: 0.7, to: 32 });
    this.hiss({ d: 0.5 * k, g: 0.5, f: 900, to: 120, type: 'lowpass', wet: 0.5 });
  }
  note(p: number) {
    this.tone(p, { d: 0.9, g: 0.13, wet: 0.8, type: 'triangle' });
    this.tone(p * 2, { d: 0.5, g: 0.05, wet: 0.8 });
  }
  dash() {
    this.hiss({ d: 0.3, g: 0.4, f: 900, to: 260, q: 0.8, a: 0.02 });
  }
  hurt() {
    this.tone(170, { d: 0.32, g: 0.5, to: 60, type: 'sawtooth' });
    this.hiss({ d: 0.22, g: 0.5, f: 600 });
  }
  tell(high = false) {
    this.tone(high ? 1760 : 1180, { d: 0.26, g: 0.07, wet: 0.7 });
    this.tone(high ? 2640 : 1770, { d: 0.2, g: 0.04, wet: 0.7 });
  }
  footstep(stone: boolean, run: boolean) {
    this.hiss({ d: 0.09, g: run ? 0.17 : 0.11, f: stone ? 1100 + Math.random() * 500 : 420 + Math.random() * 160, q: 0.7 });
    this.tone(stone ? 105 : 75, { d: 0.06, g: 0.1, to: 50 });
  }
  clank() {
    this.hiss({ d: 0.05, g: 0.05, f: 2600, q: 3 });
    this.tone(1500 + Math.random() * 400, { type: 'triangle', d: 0.05, g: 0.013 });
  }
  heart() {
    [659, 784, 988, 1319].forEach((f, i) =>
      this.tone(f, { t: (this.ctx?.currentTime ?? 0) + i * 0.09, d: 1.2, g: 0.16, wet: 0.8 }),
    );
  }
  /** One syllable of a talking villager; a ghost sounds from afar. */
  voice(pitch: number, ghost = false) {
    const f = pitch * (0.9 + Math.random() * 0.28);
    this.tone(f, {
      d: 0.09,
      g: ghost ? 0.05 : 0.085,
      a: 0.012,
      to: f * 0.86,
      type: ghost ? 'sine' : 'triangle',
      wet: ghost ? 1 : 0.12,
    });
    this.tone(f * 2.4, { d: 0.05, g: 0.018, a: 0.01, wet: ghost ? 0.8 : 0 });
  }
  chest() {
    this.hiss({ d: 0.35, g: 0.25, f: 420, to: 260, q: 3, a: 0.05 });
    this.tone(92, { d: 0.3, g: 0.3, to: 60 });
    [392, 523, 659, 784].forEach((f, i) =>
      this.tone(f, { t: (this.ctx?.currentTime ?? 0) + 0.25 + i * 0.1, d: 1.1, g: 0.13, wet: 0.7, type: 'triangle' }),
    );
  }
  pick() {
    this.note(1047);
    this.tone(1568, { t: (this.ctx?.currentTime ?? 0) + 0.08, d: 0.6, g: 0.07, wet: 0.7 });
  }
  howl(end = false) {
    this.tone(end ? 420 : 210, { d: end ? 0.5 : 0.9, g: 0.13, a: 0.08, to: end ? 110 : 430, type: 'sawtooth', wet: 0.8 });
    this.tone(end ? 426 : 214, { d: 0.6, g: 0.08, a: 0.1, to: end ? 100 : 440, type: 'triangle', wet: 0.8 });
  }
  growl() {
    this.tone(74, { d: 0.5, g: 0.2, a: 0.06, to: 52, type: 'sawtooth', wet: 0.3 });
    this.hiss({ d: 0.45, g: 0.14, f: 240, to: 130, q: 1.2, a: 0.06 });
  }
  roar() {
    for (const [f, k] of [
      [92, 0.3],
      [97, 0.26],
      [141, 0.16],
    ])
      this.tone(f, { d: 1.7, g: k, a: 0.12, to: f * 0.5, type: 'sawtooth', wet: 0.7 });
    this.hiss({ d: 1.6, g: 0.5, f: 700, to: 190, q: 0.6, a: 0.12, wet: 0.8 });
  }
  rumble() {
    this.tone(38, { d: 1.2, g: 0.5, a: 0.25, to: 52 });
    this.hiss({ d: 1.2, g: 0.45, f: 120, to: 260, q: 0.7, a: 0.35 });
  }
  gate() {
    for (let i = 0; i < 9; i++)
      this.hiss({ t: (this.ctx?.currentTime ?? 0) + i * 0.3, d: 0.16, g: 0.3, f: 300 + Math.random() * 200, q: 2, wet: 0.5 });
    this.tone(48, { d: 3, g: 0.4, a: 0.3, wet: 0.4 });
  }
  shatter() {
    for (let i = 0; i < 12; i++)
      this.tone(1400 + Math.random() * 3600, {
        t: (this.ctx?.currentTime ?? 0) + Math.random() * 0.22,
        type: 'triangle',
        d: 0.3 + Math.random() * 0.4,
        g: 0.08,
        wet: 0.6,
      });
    this.boom(0.8);
  }
  fail() {
    this.tone(196, { d: 0.6, g: 0.2, to: 170, type: 'triangle', wet: 0.4 });
    this.tone(208, { d: 0.6, g: 0.18, to: 178, type: 'triangle' });
  }
  die() {
    this.tone(98, { d: 2.4, g: 0.4, to: 40, wet: 0.7 });
    this.bell(98, 0.4);
  }

  setMood(m: Mood) {
    if (m === this.mood) return;
    this.mood = m;
    const c = this.ctx;
    if (!c) return;
    if (this.bus) {
      const b = this.bus;
      b.gain.setTargetAtTime(0, c.currentTime, 0.7);
      setTimeout(() => b.disconnect(), 4000);
    }
    this.bus = c.createGain();
    this.bus.gain.value = 0;
    this.bus.gain.setTargetAtTime(1, c.currentTime, 0.9);
    this.bus.connect(this.mus);
    const w = c.createGain();
    w.gain.value = 0.55;
    this.bus.connect(w).connect(this.revIn);
    this.next = c.currentTime + 0.15;
    this.step = 0;
    this.wind.gain.setTargetAtTime(m === 'vale' ? 0.075 : m === 'dawn' ? 0.05 : 0.018, c.currentTime, 1);
  }
  private pad(notes: number[], t: number, d: number, g: number, type: OscillatorType = 'sawtooth', cut = 700) {
    const c = this.ctx!;
    const f = c.createBiquadFilter(),
      v = c.createGain();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(cut * 0.6, t);
    f.frequency.linearRampToValueAtTime(cut, t + d * 0.5);
    f.frequency.linearRampToValueAtTime(cut * 0.6, t + d);
    f.Q.value = 0.6;
    v.gain.setValueAtTime(0.0001, t);
    v.gain.linearRampToValueAtTime(g, t + d * 0.3);
    v.gain.setValueAtTime(g, t + d * 0.7);
    v.gain.linearRampToValueAtTime(0.0001, t + d * 1.15);
    f.connect(v).connect(this.bus!);
    for (const n of notes)
      for (const det of [-7, 6]) {
        const o = c.createOscillator();
        o.type = type;
        o.frequency.value = midi(n);
        o.detune.value = det;
        const g2 = c.createGain();
        g2.gain.value = 0.28;
        o.connect(g2).connect(f);
        o.start(t);
        o.stop(t + d * 1.2);
      }
  }
  private pluck(n: number, t: number, g: number) {
    this.tone(midi(n), { t, d: 1.7, g, type: 'triangle', bus: this.bus! });
    this.tone(midi(n + 12), { t, d: 0.7, g: g * 0.35, bus: this.bus! });
  }
  private drum(t: number, g: number, f = 78) {
    this.tone(f, { t, d: 0.34, g, to: 36, bus: this.bus! });
    this.hiss({ t, d: 0.08, g: g * 0.3, f: 500, bus: this.bus! });
  }

  /** Schedules music slightly ahead of time; call every frame. */
  update() {
    const c = this.ctx;
    if (!c || !this.bus || this.mood === 'none' || c.state !== 'running') return;
    if (this.next < c.currentTime - 1) this.next = c.currentTime + 0.05;
    while (this.next < c.currentTime + 0.35) {
      const t = this.next,
        s = this.step++,
        r = this.rng;
      if (this.mood === 'vale' || this.mood === 'dawn') {
        const dawn = this.mood === 'dawn',
          ch = dawn
            ? [
                [50, 57, 62, 66],
                [55, 59, 62, 67],
                [57, 61, 64, 69],
                [50, 57, 62, 69],
              ]
            : [
                [50, 57, 62, 65],
                [46, 53, 58, 65],
                [48, 55, 60, 64],
                [45, 52, 57, 64],
              ],
          bar = Math.floor(s / 8) % 4,
          q = 0.36,
          C = ch[bar];
        if (s % 8 === 0) {
          this.pad(C, t, q * 8, dawn ? 0.15 : 0.1, 'sawtooth', dawn ? 1300 : 620);
          this.tone(midi(C[0] - 12), { t, d: q * 7, g: 0.13, a: 0.3, bus: this.bus });
        }
        const pat = [0, 2, 1, 3, 2, 3, 1, 2];
        if (r() < (dawn ? 0.95 : 0.72)) this.pluck(C[pat[s % 8]] + (r() < 0.3 ? 12 : 0), t, 0.075 + (s % 4 === 0 ? 0.03 : 0));
        const mel = dawn ? [74, 0, 78, 0, 81, 0, 78, 76] : [77, 0, 0, 76, 74, 0, 0, 0];
        if (bar % 2 === 0 && mel[s % 8] && (dawn || Math.floor(s / 32) % 2))
          this.tone(midi(mel[s % 8] + (bar === 2 ? -2 : 0)), { t, d: 1.6, g: 0.06, a: 0.06, bus: this.bus });
        if (this.intensity > 0.3 && s % 4 === 0) this.drum(t, 0.3 * this.intensity);
        if (this.intensity > 0.3 && s % 4 === 2) this.drum(t, 0.17 * this.intensity, 110);
        this.next += q;
      } else if (this.mood === 'keep') {
        const ch = [
            [45, 57, 60, 64],
            [41, 53, 60, 65],
            [43, 55, 59, 62],
            [40, 52, 59, 64],
          ],
          bar = Math.floor(s / 8) % 4,
          C = ch[bar],
          q = 0.44;
        if (s % 8 === 0) {
          this.pad(
            C.slice(1).map((n) => n + 12),
            t,
            q * 8,
            0.075,
            'sawtooth',
            950,
          );
          this.pad([C[0], C[0] + 7], t, q * 8, 0.13, 'square', 260);
        }
        if (s % 2 === 0 && r() < 0.6) this.tone(midi(r.pick(C) + 24), { t, d: 2.2, g: 0.035, bus: this.bus });
        if (s % 16 === 12) this.tone(midi(C[0] + 24), { t, d: 3, g: 0.07, bus: this.bus });
        if (this.intensity > 0.3 && s % 2 === 0) this.drum(t, 0.28 * this.intensity);
        this.next += q;
      } else if (this.mood === 'crown') {
        // low drone, slow drums and a lonely line in the Phrygian mode
        const ch = [
            [38, 50, 57, 62],
            [39, 51, 58, 63],
            [36, 48, 55, 60],
            [38, 50, 57, 65],
          ],
          bar = Math.floor(s / 8) % 4,
          C = ch[bar],
          q = 0.4;
        if (s % 8 === 0) {
          this.pad([C[0], C[0] + 7], t, q * 8, 0.17, 'sawtooth', 300);
          this.pad(C.slice(1), t, q * 8, 0.07, 'sawtooth', 800);
        }
        if (s % 8 === 0) this.drum(t, 0.4, 62);
        if (s % 8 === 5) this.drum(t, 0.22, 74);
        const mel = [74, 0, 75, 74, 0, 72, 0, 69];
        if (Math.floor(s / 32) % 2 && mel[s % 8] && bar % 2 === 0)
          this.tone(midi(mel[s % 8]), { t, d: 1.5, g: 0.055, a: 0.05, type: 'triangle', wet: 0.5, bus: this.bus });
        if (this.intensity > 0.3 && s % 2 === 0) this.drum(t, 0.3 * this.intensity, 90);
        this.next += q;
      } else if (this.mood === 'boss') {
        const hot = this.intensity,
          q = hot > 0.7 ? 0.125 : 0.14,
          bar = Math.floor(s / 16) % 4,
          C = [
            [38, 50, 57, 62],
            [34, 46, 53, 62],
            [36, 48, 55, 60],
            [33, 49, 57, 61],
          ][bar],
          k = s % 16;
        if (k === 0) {
          this.pad(
            C.slice(1).map((n) => n + 12),
            t,
            q * 16,
            0.14,
            'sawtooth',
            1500,
          );
          this.tone(midi(C[0]), { t, d: q * 15, g: 0.24, a: 0.02, type: 'triangle', bus: this.bus });
        }
        if ([0, 3, 6, 8, 11, 14].includes(k)) this.drum(t, k % 8 === 0 ? 0.62 : 0.36);
        if (k % 8 === 4) this.hiss({ t, d: 0.16, g: 0.16, f: 1900, bus: this.bus });
        if (k % 2 === 0)
          this.tone(midi(C[1 + ((k / 2) % 3)] + (k > 8 ? 12 : 0)), { t, d: 0.16, g: 0.075, type: 'sawtooth', bus: this.bus });
        if (hot > 0.5 && k % 4 === 0)
          this.tone(midi(C[3] + 12 + [0, 1, 0, -2][(k / 4) % 4]), {
            t,
            d: 0.5,
            g: 0.085,
            a: 0.02,
            type: 'triangle',
            bus: this.bus,
          });
        this.next += q;
      } else {
        if (s % 4 === 0) this.pad([50, 57, 64], t, 4, 0.06, 'sine', 900);
        this.next += 1;
      }
    }
  }
}
