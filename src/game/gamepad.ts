/** Buttons of the standard layout, by their names on an Xbox gamepad. */
const NAMES = ['a', 'b', 'x', 'y', 'lb', 'rb', 'lt', 'rt', 'back', 'start', 'l3', 'r3', 'up', 'down', 'left', 'right'] as const;
export type PadButton = (typeof NAMES)[number];
const DEAD = 0.16;

class Stick {
  x = 0;
  y = 0;
  /** A round dead zone, so that a worn stick does not drift and a small tilt still works. */
  set(x: number, y: number) {
    const l = Math.hypot(x, y),
      k = l < DEAD ? 0 : Math.min(1, (l - DEAD) / (0.95 - DEAD)) / l;
    this.x = x * k;
    this.y = y * k;
  }
  length() {
    return Math.hypot(this.x, this.y);
  }
}

/** Reads the first connected gamepad once per frame. */
export class Gamepads {
  move = new Stick();
  look = new Stick();
  /** Something was moved or pressed in this frame. */
  active = false;
  anyPressed = false;
  lost = false;
  private now = new Set<PadButton>();
  private was = new Set<PadButton>();
  private pad: Gamepad | null = null;
  private stickStep = '';
  private quietTill = 0;
  constructor() {
    addEventListener('gamepaddisconnected', () => (this.lost = true));
  }
  poll() {
    const list = navigator.getGamepads?.() ?? [];
    this.pad = [...list].find((p) => p?.connected && p.mapping === 'standard') ?? [...list].find((p) => p?.connected) ?? null;
    this.was = this.now;
    this.now = new Set();
    const p = this.pad;
    if (!p) {
      this.move.set(0, 0);
      this.look.set(0, 0);
      this.active = this.anyPressed = false;
      return;
    }
    p.buttons.forEach((b, i) => {
      if (NAMES[i] && (b.pressed || b.value > 0.35)) this.now.add(NAMES[i]);
    });
    this.move.set(p.axes[0] ?? 0, p.axes[1] ?? 0);
    this.look.set(p.axes[2] ?? 0, p.axes[3] ?? 0);
    this.anyPressed = [...this.now].some((b) => !this.was.has(b));
    this.active = this.anyPressed || this.move.length() > 0.3 || this.look.length() > 0.3;
  }
  held(b: PadButton) {
    return this.now.has(b);
  }
  /** Pressed in this frame. */
  hit(b: PadButton) {
    return this.now.has(b) && !this.was.has(b);
  }
  /** One step in a menu, from the D-pad or from a tilt of the left stick. */
  step(): [number, number] | null {
    const { x, y } = this.move,
      dir = Math.hypot(x, y) < 0.55 ? '' : Math.abs(x) > Math.abs(y) ? (x > 0 ? 'right' : 'left') : y > 0 ? 'down' : 'up',
      tilt = dir && dir !== this.stickStep ? dir : '';
    this.stickStep = dir;
    for (const [b, d] of [
      ['up', [0, -1]],
      ['down', [0, 1]],
      ['left', [-1, 0]],
      ['right', [1, 0]],
    ] as [PadButton, [number, number]][])
      if (this.hit(b) || tilt === b) return d;
    return null;
  }
  /** A weak shake does not cut off a strong one that still runs. */
  rumble(k: number, ms: number, on: boolean) {
    const t = performance.now(),
      v = this.pad?.vibrationActuator;
    if (!on || !v || (t < this.quietTill && k < 0.5)) return;
    if (k >= 0.5) this.quietTill = t + ms;
    void v
      .playEffect('dual-rumble', { duration: ms, strongMagnitude: Math.min(1, k), weakMagnitude: Math.min(1, k * 0.7 + 0.1) })
      .catch(() => {});
  }
}
