import * as THREE from 'three';
import { Audio } from '../core/audio';
import {
  Area,
  BossId,
  Difficulty,
  DIFFICULTY,
  emptyLists,
  freshProgress,
  loadProgress,
  loadRecords,
  loadSettings,
  Progress,
  saveProgress,
  saveRecords,
  saveSettings,
} from '../core/store';
import { T, tales, toggleLang, Key, onPad, setPad } from '../core/i18n';
import { angleDelta, clamp, damp, lerp, smoothstep } from '../core/util';
import { envTexture, materials, Mats, time } from '../gfx/materials';
import { flameMaterial, Particles, Rings, setPointScale } from '../gfx/fx';
import { Post } from '../gfx/post';
import { GATE_Z, land, pathX, Vale } from '../world/vale';
import { K, Keep } from '../world/keep';
import { C, Crown, SunBrazier } from '../world/crown';
import type { Bell, World } from '../world/world';
import type { Chest, Token } from '../world/finds';
import type { Folk } from '../actors/folk';
import { ViewModel } from '../actors/viewmodel';
import { Abbot, Blow, Chorister, Ctx, Enemy, Humanoid, StrikeResult } from '../actors/enemies';
import { AshHound, Wyrm } from '../actors/beasts';
import { phoenix } from '../actors/rig';
import { Gamepads } from './gamepad';
import { Gear, isCharm, isSword, Item, noGear, power } from './gear';
import { clock, Hud, Panel } from './hud';
import { SIDE, Side, sideOf, SIDES } from './side';
import { canBuy, noUps, Path, PATHS, price, Ups } from './upgrades';

type Quest =
  | ('bells' | 'enter')
  | ('wheels' | 'chime' | 'climb' | 'abbot' | 'seals' | 'last')
  | ('braziers' | 'ascend' | 'wyrm' | 'altars' | 'dawn')
  | 'ending';
/** Quests that are a boss fight; a save stores the step before them. */
const BEFORE: Partial<Record<Quest, Quest>> = { abbot: 'climb', seals: 'climb', wyrm: 'ascend', altars: 'ascend' };
type Mode = 'title' | 'play' | 'pause' | 'dead' | 'ending';
interface Bolt {
  m: THREE.Object3D;
  p: THREE.Vector3;
  v: THREE.Vector3;
  life: number;
  kind: 'sun' | 'note' | 'feather' | 'ember' | 'wave';
  owner: Enemy | null;
  /** Foes a piercing wave has already cut. */
  cut?: Set<Enemy>;
  turned: boolean;
  trail: number;
}
interface Shock {
  m: THREE.Group;
  x: number;
  y: number;
  z: number;
  r: number;
  speed: number;
  max: number;
  hit: boolean;
}
const EYE = 1.68,
  QUALITY = {
    low: { px: 0.8, lights: 3, shadow: 0, refl: false, grass: 0.35, msaa: 0 },
    medium: { px: 1, lights: 5, shadow: 1024, refl: true, grass: 0.7, msaa: 2 },
    high: { px: 1.5, lights: 7, shadow: 2048, refl: true, grass: 1, msaa: 4 },
  };
type Q = keyof typeof QUALITY;
const SUN = new THREE.Color(2.2, 1.1, 0.2),
  GOLD = new THREE.Color(2, 1.3, 0.5),
  BLUE = new THREE.Color(0.5, 1.1, 2.4),
  TEAL = new THREE.Color(0.4, 2, 1.5),
  CRIM = new THREE.Color(2.2, 0.2, 0.35),
  /** Edges of the foes in a later round of the journey. */
  DUSK = new THREE.Color(1.1, 0.12, 0.9);

export class Game implements Ctx {
  r: THREE.WebGLRenderer;
  post: Post;
  mats: Mats;
  cam = new THREE.PerspectiveCamera(66, 16 / 9, 0.08, 900);
  vm: ViewModel;
  hud = new Hud();
  audio = new Audio();
  parts = new Particles();
  rings = new Rings();
  world!: World;
  vale!: Vale;
  keep: Keep | null = null;
  crown: Crown | null = null;
  wyrm: Wyrm | null = null;
  enemies: Enemy[] = [];
  t = 0;
  mode: Mode = 'title';
  quest: Quest = 'bells';
  player = {
    pos: new THREE.Vector3(),
    vel: new THREE.Vector3(),
    yaw: 0,
    pitch: 0,
    alive: true,
    hp: 6,
    max: 6,
    stam: 1,
    cd: 1,
    inv: 0,
    dash: 0,
    dashDir: new THREE.Vector3(),
    speed: 0,
    y: 0,
  };
  private keys = new Set<string>();
  private mdx = 0;
  private mdy = 0;
  private swing = { i: -1, t: 9, done: true, since: 9 };
  private buffer = 0;
  private bolts: Bolt[] = [];
  private shocks: Shock[] = [];
  stats = { kills: 0, hearts: 0, counters: 0 };
  light = 0;
  ups: Ups = noUps();
  gear: Gear = noGear();
  private pow = power(this.ups, this.gear);
  /** Round of the journey, more than 0 in New journey plus. */
  plus = 0;
  /** Side quests: 1 while they last, 2 when over. People met are here as well. */
  private side: Record<string, number> = {};
  private opened = emptyLists();
  private tokens = emptyLists();
  private records = loadRecords();
  /** Place of a visit from the menu; its progress is not saved. */
  private visit: Area | BossId | null = null;
  private fightT = 0;
  private near: Folk | Chest | null = null;
  private talk: { f: Folk; lines: () => string[]; i: number; shown: number; end: () => void } | null = null;
  /** The feather has already saved the wayfarer since the last checkpoint. */
  private rescued = false;
  private pads = new Gamepads();
  private scorched = new Set<Enemy>();
  private shakeK = 0;
  private stop = 0;
  private hurtK = 0;
  private white = 0;
  private whiteTo = 0;
  private black = 1;
  private blackTo = 0;
  private stepAcc = 0;
  private deadT = 0;
  private bobT = 0;
  private lampPool: THREE.PointLight[] = [];
  private orbL = new THREE.PointLight(0xff8a3c, 0, 11, 1.7);
  private flashL = new THREE.PointLight(0xffb050, 0, 16, 1.6);
  private lampOn: { l: World['lamps'][number] | null; k: number }[] = [];
  private check = { x: 0, z: 0, yaw: 0, hp: 6 };
  private hintsSeen = new Set<string>();
  private chime = { order: [1, 2, 0], play: -1, t: 0, idx: 0, idle: 0, started: false };
  abbot: Abbot | null = null;
  private lastBellT = -1;
  private bird: ReturnType<typeof phoenix> | null = null;
  private endT = 0;
  private links: THREE.Mesh[] = [];
  quality: Q = 'high';
  private scale = 1;
  private ft = 16;
  private ftN = 0;
  private touring = 0;
  locked = false;
  private wantLock = true;
  private lockBlocked = false;
  private edgeX = 0;
  private edgeY = 0;
  private W = 1;
  private H = 1;
  private pending: (() => void) | null = null;
  /** What the save file keeps besides the quest: who has fallen and which hearts are taken. */
  private fallen = emptyLists();
  private taken = emptyLists();
  private started = false;
  settings = loadSettings();
  private guideOn = false;

  constructor(private canvas: HTMLCanvasElement) {
    this.r = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
    this.r.shadowMap.enabled = true;
    this.r.shadowMap.type = THREE.PCFShadowMap;
    this.r.info.autoReset = false;
    try {
      const q = localStorage.getItem('wayfarer.q');
      if (q && q in QUALITY) this.quality = q as Q;
      if (localStorage.getItem('wayfarer.mouse') === 'off') {
        this.wantLock = false;
        this.hud.mouse = 'off';
      }
    } catch {
      /* ignore */
    }
    this.hud.quality = this.quality;
    this.hud.settings = this.settings;
    this.audio.levels(this.settings.volume, this.settings.music);
    this.post = new Post(this.r, QUALITY[this.quality].msaa);
    this.mats = materials();
    const env = envTexture(this.r);
    for (const k of ['gold', 'metal']) (this.mats[k] as THREE.MeshStandardMaterial).envMap = env;
    this.vm = new ViewModel(this.mats);
    for (let i = 0; i < 7; i++) {
      const l = new THREE.PointLight(0xffffff, 0, 15, 1.7);
      this.lampPool.push(l);
      this.lampOn.push({ l: null, k: 0 });
    }
    this.newVale();
    this.resize();
    addEventListener('resize', () => this.resize());
    this.input();
    this.hud.saved = loadProgress();
    this.oldReach(this.hud.saved);
    this.hud.records = this.records;
    this.hud.onSlide = (k, v) => {
      this.settings[k] = v;
      this.audio.levels(this.settings.volume, this.settings.music);
      saveSettings(this.settings);
    };
    this.hud.showMenu('title');
  }

  // ---------------------------------------------------------------- set-up
  private newVale() {
    this.vale = new Vale(this.mats, { grass: 1 });
    this.enter(this.vale);
  }
  private enter(w: World) {
    for (const b of this.bolts) b.m.removeFromParent();
    this.bolts = [];
    for (const s of this.shocks) s.m.removeFromParent();
    this.shocks = [];
    for (const l of this.links) l.removeFromParent();
    this.links = [];
    this.world = w;
    w.scene.add(this.parts.mesh, this.rings.group, ...this.lampPool, this.orbL, this.flashL);
    for (const e of this.enemies) e.remove();
    this.enemies = [];
    const area = this.areaOf(w);
    w.hearts.forEach((h, i) => (h.taken = this.taken[area].includes(i)));
    for (const [i, s] of w.spawns.entries()) {
      if (this.fallen[area].includes(i) || (s.plus ?? 0) > this.plus) continue;
      const e =
        s.kind === 'chorister'
          ? new Chorister(this.mats)
          : s.kind === 'hound'
            ? new AshHound(this.mats)
            : new Humanoid(this.mats, s.kind, s.elite);
      e.spawn(w, s.x, s.z, s.yaw ?? 0);
      e.group = s.group ?? '';
      e.id = i;
      this.tune(e);
      this.enemies.push(e);
    }
    w.chests.forEach((c, i) => this.opened[area].includes(i) && c.empty());
    w.tokens.forEach((k, i) => this.tokens[area].includes(i) && k.finish());
    this.near = null;
    this.talk = null;
    this.syncSides();
    if (this.started) this.reach(area);
    const P = this.player;
    P.pos.set(w.start.x, w.ground(w.start.x, w.start.z), w.start.z);
    P.y = P.pos.y;
    P.yaw = w.start.yaw;
    P.pitch = 0;
    P.vel.set(0, 0, 0);
    this.save(w.start.x, w.start.z, w.start.yaw);
    this.applyQuality();
    this.lampOn.forEach((l) => {
      l.l = null;
      l.k = 0;
    });
    this.vm.setLight(
      1,
      new THREE.Color(w === this.vale ? 0xa8a4f0 : w === this.crown ? 0xd0a0b0 : 0xa898ff),
      w === this.vale ? 1.35 : w === this.crown ? 1.4 : 1.5,
    );
    // compile everything now so the first fight does not stutter
    for (const e of this.enemies) e.obj.visible = true;
    this.r.compile(w.scene, this.cam);
  }
  private save(x: number, z: number, yaw: number) {
    this.check = { x, z, yaw, hp: this.player.max };
    this.rescued = false;
    this.persist();
  }
  private areaOf(w: World): Area {
    return w === this.vale ? 'vale' : w === this.crown ? 'crown' : 'keep';
  }
  /** Writes the progress. A boss fight is stored as the moment before it. */
  private persist() {
    if (!this.started || this.visit || this.mode === 'ending') return;
    saveProgress({
      v: 1,
      area: this.areaOf(this.world),
      quest: BEFORE[this.quest] ?? this.quest,
      check: { x: this.check.x, z: this.check.z, yaw: this.check.yaw },
      bells: this.vale.bells.map((b) => b.rung),
      wheels: this.keep ? this.keep.wheels.map((w) => w.turned) : [],
      braziers: this.crown ? this.crown.braziers.map((b) => b.lit) : [],
      fallen: this.fallen,
      hearts: this.taken,
      stats: this.stats,
      light: this.light,
      ups: this.ups,
      gear: this.gear,
      plus: this.plus,
      side: this.side,
      opened: this.opened,
      tokens: this.tokens,
    });
  }
  /** Remembers a place, so that it can be visited from the menu. */
  private reach(p: Area | BossId) {
    if (this.visit || this.records.reached.includes(p)) return;
    this.records.reached.push(p);
    saveRecords(this.records);
  }
  /** A journey saved before the places were remembered. */
  private oldReach(p: Progress | null) {
    if (!p) return;
    this.reach('vale');
    if (p.area !== 'vale') this.reach('keep');
    if (p.area === 'crown' || p.quest === 'last') this.reach('abbot');
    if (p.area === 'crown') this.reach('crown');
  }
  private maxHp() {
    return 6 + Object.values(this.taken).reduce((n, l) => n + l.length, 0) + (this.side.hammer === 2 ? 1 : 0);
  }
  private tune(e: Enemy) {
    const d = DIFFICULTY[this.settings.difficulty];
    e.tune(d.hp * (1 + 0.35 * this.plus), d.pause * Math.pow(0.86, this.plus));
    if (this.plus) e.tint(DUSK);
  }
  private setUps(u: Ups, light: number) {
    this.ups = u;
    this.light = light;
    this.pow = power(u, this.gear);
    this.hud.ups = u;
    this.hud.light(light, canBuy(u, light));
  }
  private buy(p: Path) {
    const c = price(this.ups, p);
    if (c === null) return;
    if (c > this.light) {
      this.audio.fail();
      return;
    }
    this.setUps({ ...this.ups, [p]: this.ups[p] + 1 }, this.light - c);
    this.audio.heart();
    this.persist();
    this.hud.texts();
  }
  /** Takes a blade in the hand, or a charm; a worn charm is put down by the same call. */
  private wear(i: Item) {
    if (!this.gear.found.includes(i)) return;
    if (isSword(i)) this.gear.sword = i;
    else if (isCharm(i)) this.gear.charm = this.gear.charm === i ? null : i;
    this.setGear(this.gear);
    this.audio.clang();
    this.persist();
    this.hud.texts();
  }
  private setGear(g: Gear) {
    this.gear = g;
    this.pow = power(this.ups, g);
    this.vm.rate = this.pow.rate;
    this.vm.wield(g.sword);
    this.hud.gear = g;
  }
  private gain(n: number, from: THREE.Vector3) {
    if (!n) return;
    const could = canBuy(this.ups, this.light);
    this.setUps(this.ups, this.light + n);
    this.parts.burst(from, 10 + n * 4, GOLD, 2.4, 0.16, 1.3, 1.6);
    if (!could && canBuy(this.ups, this.light)) this.after(() => this.hud.say('hLight', 4, 3), 1.2);
  }
  private forget() {
    saveProgress(null);
    this.hud.saved = null;
  }
  /** Puts the world back into the state described by a save. */
  private load(p: Progress) {
    this.started = false;
    this.plus = this.hud.plus = p.plus;
    this.side = p.side;
    this.opened = p.opened;
    this.tokens = p.tokens;
    this.setGear(p.gear);
    this.fallen = p.fallen;
    this.taken = p.hearts;
    this.stats = p.stats;
    this.setUps(p.ups, p.light);
    this.player.max = this.maxHp();
    this.player.hp = this.player.max;
    this.quest = p.quest as Quest;
    this.vale.bells.forEach((b, i) => (b.rung = !!p.bells[i]));
    if (p.area === 'vale') {
      this.enter(this.vale);
      if (this.quest === 'enter') {
        this.vale.gate.target = 1;
        this.hud.objective('oEnter');
      } else this.hud.objective('oBells', `${p.bells.filter(Boolean).length} / 3`);
      this.hud.card('vale', 'valeSub', 3.5);
    } else if (p.area === 'crown') {
      const c = (this.crown = new Crown(this.mats));
      c.braziers.forEach((b, i) => (b.lit = !!p.braziers[i]));
      this.enter(c);
      if (this.quest === 'dawn') this.dawn(1.5);
      else if (this.quest === 'ascend') {
        c.gate.target = 1;
        this.hud.objective('oAscend');
      } else this.hud.objective('oBraziers', `${c.braziers.filter((b) => b.lit).length} / 3`);
      this.hud.card('crown', 'crownSub', 3.5);
    } else {
      const k = (this.keep = new Keep(this.mats));
      k.wheels.forEach((w, i) => p.wheels[i] && w.turn());
      this.enter(k);
      if (this.quest === 'wheels') this.hud.objective('oWheels', `${p.wheels.filter(Boolean).length} / 2`);
      else if (this.quest === 'chime') this.startChime();
      else {
        k.gate.target = 1;
        k.chimes.forEach((c) => (c.rung = true));
        if (this.quest === 'last') {
          this.lastBellT = 0;
          k.lastBell.lit = 0.9;
          this.hud.objective('oLast');
        } else this.hud.objective('oClimb');
      }
      if (this.quest === 'wheels' || this.quest === 'chime') this.hud.card('keep', 'keepSub', 3.5);
      else this.hud.card('choir', 'choirSub', 3.5);
    }
    const P = this.player;
    P.pos.set(p.check.x, 0, p.check.z);
    this.world.collide(P.pos, 0.45);
    P.pos.y = P.y = this.world.ground(P.pos.x, P.pos.z);
    P.yaw = p.check.yaw;
    P.inv = 2;
    this.started = true;
    this.reach(p.area);
    this.save(p.check.x, p.check.z, p.check.yaw);
    this.mood();
  }
  private startChime() {
    this.hud.objective('oChime', '0 / 3');
    const o = [0, 1, 2].sort(() => Math.random() - 0.5);
    this.chime = { order: o, play: -1, t: 0, idx: 0, idle: 0, started: false };
    this.keep!.chimes.forEach((c) => (c.lit = 0.4));
  }
  applyQuality() {
    const q = QUALITY[this.quality],
      s = this.world.sun;
    this.r.shadowMap.enabled = q.shadow > 0;
    s.castShadow = q.shadow > 0;
    if (q.shadow) {
      if (s.shadow.mapSize.x !== q.shadow) {
        s.shadow.map?.dispose();
        s.shadow.map = null;
      }
      s.shadow.mapSize.set(q.shadow, q.shadow);
      const c = s.shadow.camera;
      c.left = c.bottom = -42;
      c.right = c.top = 42;
      c.near = 1;
      c.far = 170;
      c.updateProjectionMatrix();
      s.shadow.bias = -0.0006;
      s.shadow.normalBias = 0.06;
    }
    this.lampPool.forEach((l, i) => (l.visible = i < q.lights));
    this.post.main.samples = q.msaa;
    this.post.main.dispose();
    this.world.scene.traverse((o) => {
      const m = o as THREE.InstancedMesh;
      if (m.isInstancedMesh && m.geometry.attributes.h) {
        m.userData.full ??= m.count;
        m.count = Math.floor(m.userData.full * q.grass);
      }
    });
    this.resize();
  }
  private cycleQuality() {
    const o: Q[] = ['high', 'medium', 'low'];
    this.setQuality(o[(o.indexOf(this.quality) + 1) % 3]);
  }
  private setQuality(q: Q) {
    this.quality = q;
    this.scale = 1;
    this.hud.quality = this.quality;
    this.applyQuality();
    try {
      localStorage.setItem('wayfarer.q', this.quality);
    } catch {
      /* ignore */
    }
    this.hud.texts();
    this.hud.toast(`${T().quality}: ${T()[this.quality]}`);
  }
  resize() {
    const px = Math.min(devicePixelRatio, QUALITY[this.quality].px) * this.scale;
    this.W = Math.max(2, innerWidth);
    this.H = Math.max(2, innerHeight);
    this.r.setPixelRatio(px);
    this.r.setSize(this.W, this.H, false);
    const d = this.r.getDrawingBufferSize(new THREE.Vector2());
    this.post.size(d.x, d.y);
    setPointScale(d.y * 0.9);
    this.cam.aspect = this.W / this.H;
    this.cam.updateProjectionMatrix();
    this.vm.cam.aspect = this.cam.aspect;
    this.vm.cam.updateProjectionMatrix();
  }

  // ---------------------------------------------------------------- input
  private input() {
    const lock = () => this.lockMouse();
    document.addEventListener('pointerlockchange', () => {
      const was = this.locked;
      this.locked = document.pointerLockElement === this.canvas;
      if (this.locked) {
        this.lockBlocked = false;
        this.hud.mouse = 'on';
        this.hud.clearNotice();
      }
      if (was && !this.locked && this.mode === 'play' && this.wantLock) this.pause();
    });
    addEventListener('contextmenu', (e) => e.preventDefault());
    addEventListener('mousemove', (e) => {
      if (Math.abs(e.movementX) + Math.abs(e.movementY) > 2) this.usePad(false);
      if (this.mode === 'play') {
        this.mdx += clamp(e.movementX, -300, 300);
        this.mdy += clamp(e.movementY, -300, 300);
      }
      const push = (v: number, size: number) => {
        const k = (v / size) * 2 - 1;
        return Math.sign(k) * clamp((Math.abs(k) - 0.7) / 0.3, 0, 1);
      };
      this.edgeX = push(e.clientX, innerWidth);
      this.edgeY = push(e.clientY, innerHeight);
    });
    document.addEventListener('mouseleave', () => {
      this.edgeX = this.edgeY = 0;
    });
    addEventListener('mousedown', (e) => {
      const act = (e.target as Element | null)?.closest?.<HTMLElement>('[data-act]')?.dataset.act;
      this.audio.start();
      this.usePad(false);
      if (act) {
        this.act(act);
        return;
      }
      if (this.panel) return;
      if (this.mode === 'title' || this.mode === 'pause') {
        lock();
        this.begin();
        return;
      }
      if (this.mode === 'dead') {
        if (this.deadT > 1.2) {
          lock();
          this.respawn();
        }
        return;
      }
      if (this.mode !== 'play') return;
      if (!this.locked && !this.lockBlocked) lock();
      if (this.talk) {
        this.nextLine();
        return;
      }
      if (e.button === 0) this.buffer = 0.28;
      if (e.button === 2) this.castFire();
    });
    addEventListener('keydown', (e) => {
      if (['Tab', 'Space', 'ArrowUp', 'ArrowDown'].includes(e.code)) e.preventDefault();
      if (e.repeat) return;
      this.usePad(false);
      if (this.panel && ['Escape', 'KeyO', 'KeyU', 'KeyI', 'Enter'].includes(e.code)) {
        this.openPanel(null, e.code !== 'Escape');
        return;
      }
      if (this.panel === 'ups' && /^(Digit|Numpad)[123]$/.test(e.code)) this.buy(PATHS[Number(e.code.slice(-1)) - 1]);
      this.keys.add(e.code);
      if (e.code === 'KeyL' && this.mode !== 'play') {
        toggleLang();
        this.hud.texts();
      }
      if (e.code === 'KeyM') this.hud.toast(this.audio.toggleMute() ? T().soundOff : T().soundOn);
      if (e.code === 'KeyQ') this.cycleQuality();
      if (e.code === 'KeyC') this.toggleMouse();
      if (e.code === 'KeyO' && (this.mode === 'title' || this.mode === 'pause')) this.openPanel('settings');
      if (e.code === 'KeyU' && this.canPanel()) this.openPanel('ups');
      if (e.code === 'KeyI' && this.canPanel()) this.openPanel('gear');
      if (this.panel) return;
      if (this.mode === 'ending') {
        if (e.code === 'KeyR') this.act('plus');
        if (e.code === 'Escape') this.act('home');
        return;
      }
      if (e.code === 'KeyR' && this.mode === 'pause') {
        // a visit just starts again, a journey would be erased
        if (!this.sure && !this.visit) {
          this.sure = true;
          this.hud.toast(T().sureR);
          return;
        }
        lock();
        this.restart(this.visit ? this.visitTo(this.visit) : null);
        return;
      }
      if (e.code === 'Escape' && this.mode === 'play' && !this.locked) this.pause();
      if ((e.code === 'Enter' || e.code === 'Space') && (this.mode === 'title' || this.mode === 'pause')) {
        this.audio.start();
        lock();
        this.begin();
        return;
      }
      if (this.mode !== 'play') return;
      if (this.talk) {
        if (['KeyE', 'KeyF', 'Space', 'Enter'].includes(e.code)) this.nextLine();
        return;
      }
      if (e.code === 'Tab') {
        this.guideOn = true;
        this.hud.showGuide(true);
      }
      if (e.code === 'Space') this.dash();
      if (e.code === 'KeyE' && !this.useNear()) this.castFire();
      if (e.code === 'KeyF') this.buffer = 0.28;
    });
    addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
      if (e.code === 'Tab') {
        this.guideOn = false;
        this.hud.showGuide(false);
      }
    });
    addEventListener('blur', () => {
      this.keys.clear();
      if (this.mode === 'play') this.pause();
    });
  }
  private panel: Panel | null = null;
  private fromPlay = false;
  private canPanel() {
    return (this.mode === 'play' || this.mode === 'pause') && !this.pending && !this.talk;
  }
  /** Shows a panel over the menu. The sound stays on in the settings, so the volume can be heard. */
  private openPanel(p: Panel | null, resume = true) {
    const was = this.panel;
    this.panel = p;
    if ((p === 'ups' || p === 'gear') && this.mode === 'play') {
      this.mode = 'pause';
      this.fromPlay = true;
      this.keys.clear();
      if (this.locked) document.exitPointerLock();
    }
    this.hud.showPanel(p);
    if (was && !p && this.fromPlay) {
      this.fromPlay = false;
      // Esc cannot capture the mouse again, so it leads to the pause menu instead
      if (resume) {
        if (!onPad()) this.lockMouse();
        this.begin();
      } else this.pause();
      return;
    }
    if (this.mode === 'pause') this.audio.suspend(!p);
  }
  private setDifficulty(d: Difficulty) {
    this.settings.difficulty = d;
    saveSettings(this.settings);
    for (const e of this.enemies) this.tune(e);
    this.hud.texts();
  }
  private sure = false;
  /** Buttons of the menus. */
  private act(a: string) {
    const [name, arg] = a.split(':');
    if (name === 'mouse') this.toggleMouse();
    if (name === 'settings' || name === 'ups' || name === 'gear' || name === 'travel') this.openPanel(name);
    if (name === 'wear') this.wear(arg as Item);
    if (name === 'visit') this.goVisit(arg as Area | BossId);
    if (name === 'home') this.toTitle();
    if (name === 'again' && this.endT > 5) this.restart(null);
    if (name === 'rumble') {
      this.settings.rumble = arg === 'on';
      saveSettings(this.settings);
      this.hud.texts();
      this.pads.rumble(0.6, 200, this.settings.rumble);
    }
    if (name === 'buy') this.buy(arg as Path);
    if (name === 'close') this.openPanel(null);
    if (name === 'diff') this.setDifficulty(arg as Difficulty);
    if (name === 'q') this.setQuality(arg as Q);
    if (name === 'lang' && document.documentElement.lang !== arg) {
      toggleLang();
      this.hud.texts();
    }
    if (name === 'plus' && this.mode === 'ending') {
      if (this.endT > 5 && this.records.last) this.restart(this.nextRound());
      return;
    }
    if (name === 'new' || name === 'plus') {
      // a second click confirms that the saved journey may be overwritten
      if (this.hud.saved && this.hud.sure !== name) {
        this.hud.sure = name;
        this.hud.texts();
        return;
      }
      this.forget();
      if (name === 'plus') this.hud.saved = this.nextRound();
      if (!onPad()) this.lockMouse();
      this.begin();
    }
  }
  /** The next round: the hero stays, the journey starts from the beginning. */
  private nextRound(): Progress | null {
    const l = this.records.last && structuredClone(this.records.last);
    return l && { ...freshProgress(), ups: l.ups, light: l.light, gear: l.gear, plus: l.plus + 1 };
  }
  /** Progress for a visit: a place from the menu with the hero of the saved or the last journey. */
  private visitTo(id: Area | BossId): Progress {
    const all = Array.from({ length: 40 }, (_, i) => i),
      base = { ...freshProgress(), ...structuredClone(this.records.last ?? {}), ...structuredClone(loadProgress() ?? {}) },
      yes = [true, true, true];
    const p: Progress = {
      ...base,
      stats: { kills: 0, hearts: 0, counters: 0 },
      fallen: emptyLists(),
      check: { x: 0, z: 2, yaw: 0 },
    };
    if (id === 'vale') return { ...p, area: 'vale', quest: 'bells', bells: [], wheels: [], braziers: [] };
    if (id === 'keep') return { ...p, area: 'keep', quest: 'wheels', bells: yes, wheels: [], braziers: [] };
    if (id === 'crown') return { ...p, area: 'crown', quest: 'braziers', bells: yes, wheels: yes, braziers: [] };
    // the way to a boss is empty, the visit is for the fight
    if (id === 'abbot') {
      p.fallen.keep = all;
      return { ...p, area: 'keep', quest: 'climb', bells: yes, wheels: yes, check: { x: 0, z: K.stair0 + 1, yaw: 0 } };
    }
    p.fallen.crown = all;
    return {
      ...p,
      area: 'crown',
      quest: 'ascend',
      bells: yes,
      wheels: yes,
      braziers: yes,
      check: { x: 0, z: C.gateZ + 5, yaw: 0 },
    };
  }
  private goVisit(id: Area | BossId) {
    if (!this.records.reached.includes(id) || this.mode !== 'title') return;
    this.panel = null;
    this.hud.showPanel(null);
    this.hud.saved = this.visitTo(id);
    this.visit = id;
    this.hud.visit = true;
    if (!onPad()) this.lockMouse();
    this.begin();
  }
  /** Asks the browser to capture the mouse. Right after Esc it refuses for about a second, so a refusal is tried once more. */
  private lockMouse(retry = true) {
    if (!this.wantLock || this.locked) return;
    const refused = () => {
      if (!this.wantLock || this.locked) return;
      if (retry) {
        setTimeout(() => {
          if (this.mode === 'play' || this.mode === 'dead') this.lockMouse(false);
        }, 1400);
        return;
      }
      if (!this.lockBlocked) this.hud.notice('mouseBlocked', 12);
      this.lockBlocked = true;
      this.hud.mouse = 'blocked';
    };
    try {
      const p = this.canvas.requestPointerLock() as unknown as Promise<void> | undefined;
      p?.catch?.(refused);
    } catch {
      refused();
    }
  }
  /** Switches between a captured mouse and a free cursor, in the menu or while playing. */
  private toggleMouse() {
    this.wantLock = !this.wantLock;
    this.lockBlocked = false;
    this.hud.clearNotice();
    this.hud.mouse = this.wantLock ? 'on' : 'off';
    try {
      localStorage.setItem('wayfarer.mouse', this.hud.mouse);
    } catch {
      /* ignore */
    }
    if (!this.wantLock) {
      if (this.locked) document.exitPointerLock();
    } else if (this.mode === 'play') this.lockMouse();
    this.hud.texts();
    this.hud.toast(`${T().mouse}: ${T()[this.wantLock ? 'mouseOn' : 'mouseOff']}`);
  }
  begin() {
    const first = this.mode === 'title';
    this.mode = 'play';
    this.hud.showMenu(null);
    this.hud.playing(true);
    this.mdx = this.mdy = 0;
    this.audio.suspend(false);
    this.mood();
    const saved = this.hud.saved;
    if (first && saved) {
      this.hud.saved = null;
      this.hud.sure = null;
      this.black = 1;
      this.load(saved);
    } else if (first) {
      this.started = true;
      this.reach('vale');
      this.save(this.check.x, this.check.z, this.check.yaw);
      this.hud.objective('oBells', '0 / 3');
      this.hud.say('hMove', 7, 2);
      this.after(() => {
        if (this.quest === 'bells') this.hud.card('vale', 'valeSub', 4.5);
      }, 1.8);
    }
  }
  pause() {
    this.mode = 'pause';
    this.keys.clear();
    this.guideOn = false;
    this.hud.showGuide(false);
    this.hud.clearNotice();
    this.sure = false;
    this.near = null;
    this.hud.use(null);
    this.hud.showMenu('pause');
    this.audio.suspend(true);
  }
  private mood() {
    this.audio.setMood(
      this.mode === 'ending'
        ? 'dawn'
        : this.quest === 'last' || this.quest === 'dawn'
          ? 'silence'
          : BEFORE[this.quest]
            ? 'boss'
            : this.areaOf(this.world),
    );
  }
  /** Puts everything back to a clean valley. */
  private wipe() {
    this.started = false;
    this.fallen = emptyLists();
    this.taken = emptyLists();
    this.opened = emptyLists();
    this.tokens = emptyLists();
    this.side = {};
    this.plus = this.hud.plus = 0;
    const old = this.vale;
    this.keep = null;
    this.crown = null;
    this.wyrm = null;
    this.quest = 'bells';
    this.stats = { kills: 0, hearts: 0, counters: 0 };
    this.setGear(noGear());
    this.setUps(noUps(), 0);
    Object.assign(this.player, { hp: 6, max: 6, alive: true, inv: 0, stam: 1, cd: 1, dash: 0 });
    this.abbot = null;
    this.bird = null;
    this.lastBellT = -1;
    this.white = this.whiteTo = 0;
    this.hintsSeen.clear();
    this.chime = { order: [1, 2, 0], play: -1, t: 0, idx: 0, idle: 0, started: false };
    this.hud.hideWin();
    this.hud.showDead(false);
    this.hud.clear();
    this.later = [];
    this.newVale();
    old.scene.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
    this.mode = 'title';
  }
  /** Starts from the beginning, or from the given progress. A visit leaves the saved journey alone. */
  restart(p: Progress | null) {
    if (this.pending) return;
    if (!this.visit) this.forget();
    this.fade(() => {
      this.wipe();
      this.hud.saved = p;
      this.begin();
    });
    this.hud.showMenu(null);
    this.audio.suspend(false);
    if (this.mode === 'pause') this.mode = 'play';
  }
  /** Back to the first menu; the journey waits there as it was saved. */
  private toTitle(open: Panel | null = null) {
    if (this.pending) return;
    this.hud.showMenu(null);
    this.hud.playing(false);
    this.audio.suspend(false);
    if (this.mode === 'pause') this.mode = 'play';
    this.fade(() => {
      this.wipe();
      this.visit = null;
      this.hud.visit = false;
      this.hud.sure = null;
      this.hud.saved = loadProgress();
      if (document.pointerLockElement) document.exitPointerLock();
      this.mood();
      this.hud.showMenu('title');
      if (open) this.openPanel(open);
    });
  }
  private fade(fn: () => void) {
    if (this.pending) return;
    this.blackTo = 1;
    this.pending = fn;
  }

  // ---------------------------------------------------------------- player actions
  dash() {
    const P = this.player;
    if (P.dash > 0 || P.stam < this.pow.dashCost - 0.02 || !P.alive) return;
    this.scorched.clear();
    const d = this.wish();
    if (d.lengthSq() < 0.01) d.set(Math.sin(P.yaw), 0, Math.cos(P.yaw));
    P.dashDir.copy(d.normalize());
    P.dash = 0.24;
    P.inv = Math.max(P.inv, this.pow.dashInv);
    P.stam = Math.max(0, P.stam - this.pow.dashCost);
    this.vm.dashT = 0.25;
    this.audio.dash();
    if (this.swing.t > 0.2) {
      this.vm.swing = -1;
      this.swing.i = -1;
      this.swing.done = true;
    }
  }
  private wish() {
    const k = this.keys,
      P = this.player,
      f = (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0) - (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0),
      s = (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0);
    return this.turned(f - this.pads.move.y, s + this.pads.move.x, P.yaw);
  }
  private turned(f: number, s: number, yaw: number) {
    return new THREE.Vector3(-Math.sin(yaw) * f + Math.cos(yaw) * s, 0, -Math.cos(yaw) * f - Math.sin(yaw) * s);
  }
  look() {
    return new THREE.Vector3(0, 0, -1).applyEuler(new THREE.Euler(this.player.pitch, this.player.yaw, 0, 'YXZ'));
  }
  castFire() {
    const P = this.player;
    if (P.cd < 1 || !P.alive || this.mode !== 'play') return;
    P.cd = 0;
    this.vm.castNow();
    this.pads.rumble(0.25, 90, this.settings.rumble);
    this.audio.cast();
    const o = this.cam.position.clone(),
      dir = this.look(),
      aim = this.aimTarget();
    if (aim) dir.copy(aim.sub(o).normalize());
    // leaves the hand on the left, then meets the line of sight
    const from = o.clone().add(new THREE.Vector3(-0.42, -0.12, -1.0).applyEuler(this.cam.rotation)),
      to = o.clone().addScaledVector(dir, aim ? Math.max(3, this.aimDist) : 28),
      g = new THREE.Group(),
      core = new THREE.Mesh(
        new THREE.IcosahedronGeometry(0.2, 1),
        new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 1.9, 0.3) }),
      ),
      ring = new THREE.Mesh(
        new THREE.TorusGeometry(0.34, 0.03, 5, 20),
        new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 0.8, 0.1) }),
      ),
      fl = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 1.4), flameMaterial(0.7));
    fl.position.y = -0.1;
    g.add(core, ring, fl);
    g.position.copy(from);
    this.world.scene.add(g);
    this.bolts.push({
      m: g,
      p: from.clone(),
      v: to.sub(from).normalize().multiplyScalar(36),
      life: 2.4,
      kind: 'sun',
      owner: null,
      turned: false,
      trail: 0,
    });
  }
  private aimDist = 0;
  /** Braziers that a sunfire can light now. */
  private coldBraziers(): SunBrazier[] {
    const c = this.crown;
    if (!c || this.world !== c) return [];
    return (this.quest === 'altars' ? c.altars : c.braziers).filter((b) => !b.lit);
  }
  /** Gentle aim assistance: bells, wheels, seals and foes close to the crosshair. */
  private aimTarget(): THREE.Vector3 | null {
    const o = this.cam.position,
      d = this.look();
    let best: THREE.Vector3 | null = null,
      score = 1;
    const test = (p: THREE.Vector3, size: number, far: number) => {
      const v = p.clone().sub(o),
        l = v.length();
      if (l > far || l < 0.5) return;
      const a = v.angleTo(d),
        lim = Math.atan2(size, l) + 0.045;
      const s = a / lim;
      if (s < score) {
        score = s;
        best = p.clone();
        this.aimDist = l;
      }
    };
    for (const b of this.world.bells) if (!b.rung || this.quest === 'chime') test(b.center, 1.1 * b.scale, 75);
    if (this.keep && this.world === this.keep) {
      for (const w of this.keep.wheels) if (!w.turned) test(w.center, 1.7, 45);
      for (const s of this.keep.seals) if (s.alive) test(s.center, 1.3, 60);
    }
    for (const b of this.coldBraziers()) test(b.center, 1.3, 60);
    for (const k of this.world.tokens) if (!k.done && k.kind !== 'flower') test(k.center, 0.7, 40);
    for (const c of this.world.chests) if (c.sealed) test(c.center, 0.9, 25);
    for (const e of this.enemies) if (e.alive && e.obj.visible) test(e.mid(0.6), e.r * 1.1, 48);
    return best;
  }
  private startSwing() {
    const s = this.swing,
      P = this.player;
    if (!P.alive || P.dash > 0.08) return;
    const next = s.since < 0.75 / Math.min(1, this.pow.rate) && s.i >= 0 ? (s.i + 1) % 3 : 0;
    s.i = next;
    s.t = 0;
    s.done = false;
    s.since = 0;
    this.buffer = 0;
    this.vm.start(next);
    this.audio.swing(next);
  }
  private strikeHits() {
    const s = this.swing,
      P = this.player,
      f = new THREE.Vector3(-Math.sin(P.yaw), 0, -Math.cos(P.yaw)),
      dmg = s.i === 2 ? this.pow.finisher : this.pow.cut,
      kind: Blow = s.i === 2 || this.pow.heavy ? 'heavy' : 'sword';
    let any = false;
    if (s.i === 2 && this.pow.wave) this.wave();
    for (const e of this.enemies) {
      if (!e.alive || !e.obj.visible) continue;
      const head = { x: e.pos.x, z: e.pos.z, r: e.r },
        within = (o: { x: number; z: number; r: number }) => Math.hypot(o.x - P.pos.x, o.z - P.pos.z) <= this.pow.reach + o.r;
      // a raised head is out of reach, but the body under it is not
      const low = e.obj.position.y - P.pos.y <= 2.3 && within(head),
        o = low ? head : e.column && within(e.column) ? e.column : null;
      if (!o) continue;
      const dx = o.x - P.pos.x,
        dz = o.z - P.pos.z,
        d = Math.hypot(dx, dz);
      if (d > 0.9 && (dx * f.x + dz * f.z) / d < (s.i === 2 ? this.pow.arc + 0.3 : this.pow.arc)) continue;
      const res = e.hurt(low ? dmg : 1, P.pos, kind, this);
      any = true;
      if (res !== 'blocked') {
        P.cd = Math.min(1, P.cd + this.pow.refund);
        this.audio.hit(s.i === 2 || res === 'riposte');
        this.hud.hitMark();
        this.stop = res === 'riposte' || res === 'dead' ? 0.1 : s.i === 2 ? 0.075 : 0.045;
        this.shake(res === 'riposte' ? 0.45 : 0.22);
        if (res === 'riposte') {
          this.vm.parry();
          this.rings.spawn(e.mid(), GOLD, 1.7, 0.3);
        }
      } else {
        this.stop = 0.05;
        this.shake(0.3);
      }
    }
    const o = this.cam.position,
      dir = this.look();
    const near = (p: THREE.Vector3, r: number) => {
      const v = p.clone().sub(o),
        l = v.length();
      return l < r + 2.9 && (l < r + 0.6 || v.angleTo(dir) < 0.85);
    };
    for (const b of this.world.bells)
      if (near(b.center, b.scale)) {
        this.ring(b, o);
        any = true;
        this.shake(0.3);
      }
    for (const k of this.world.tokens) if (k.kind === 'voice' && !k.done && near(k.center, 0.7)) this.token(k);
    if (this.keep && this.world === this.keep) {
      for (const w of this.keep.wheels) if (near(w.center, 1.6)) this.wheel(w);
      for (const c of this.keep.seals) if (c.alive && near(c.center, 1.2)) this.seal(c);
    }
    return any;
  }

  /** Crescent of light that the finishing cut sends ahead; it passes through everyone it cuts. */
  private wave() {
    const dir = this.look().setY(0).normalize(),
      g = new THREE.Group(),
      arc = (r: number, w: number, c: THREE.Color) => {
        const m = new THREE.Mesh(new THREE.TorusGeometry(r, w, 5, 24, 2.2), new THREE.MeshBasicMaterial({ color: c }));
        m.rotation.set(Math.PI / 2, 0, Math.PI / 2 - 1.1);
        g.add(m);
      };
    arc(1.5, 0.05, new THREE.Color(3, 2.1, 0.7));
    arc(1.36, 0.03, SUN);
    const p = this.cam.position.clone().addScaledVector(dir, 1.2);
    p.y -= 0.75;
    g.position.copy(p);
    g.lookAt(p.clone().add(dir));
    this.world.scene.add(g);
    const v = dir.multiplyScalar(21);
    this.bolts.push({ m: g, p, v, life: 0.62, kind: 'wave', owner: null, turned: false, trail: 0, cut: new Set() });
    this.audio.cast();
  }
  /** Third level of the dash: burns whoever it goes through. */
  private scorch() {
    const P = this.player;
    this.parts.spawn(P.pos.x, P.y + 0.3, P.pos.z, 0, 1.4, 0, SUN, 0.34, 0.6, 0.5, 1);
    for (const e of this.enemies)
      if (e.alive && e.obj.visible && !this.scorched.has(e) && e.dist(P.pos) < e.r + 0.9 && e.obj.position.y - P.pos.y < 2) {
        this.scorched.add(e);
        this.parts.burst(e.mid(0.4), 22, SUN, 4, 0.14, 0.6, 1);
        if (e.hurt(2, P.pos, 'fire', this) !== 'blocked') {
          this.audio.boom(0.4);
          this.hud.hitMark();
        }
      }
  }

  // ---------------------------------------------------------------- Ctx, used by enemies
  engaged(e: Enemy) {
    let n = 0;
    for (const o of this.enemies) if (o !== e && o.alive && o.attacking) n++;
    return n >= (this.enemies.filter((o) => o.alive && o.aggro && o.dist(this.player.pos) < 14).length > 2 ? 2 : 1);
  }
  shake(k: number) {
    this.shakeK = Math.min(1.2, this.shakeK + k);
    this.pads.rumble(Math.min(1, k * 1.2), 90 + k * 260, this.settings.rumble);
  }
  strike(e: Enemy, dmg: number, reach: number, arc: number): StrikeResult {
    const P = this.player;
    if (!P.alive) return 'miss';
    const d = e.dist(P.pos);
    if (d > reach + 0.35 || Math.abs(angleDelta(e.yaw, e.yawTo(P.pos))) > arc + 0.25 / Math.max(0.5, d)) return 'miss';
    if (P.inv > 0) return 'dodge';
    const facing = Math.abs(angleDelta(P.yaw + Math.PI, e.yawTo(P.pos) + Math.PI)) < 1.1,
      s = this.swing,
      win =
        s.i < 0 ? 0 : Math.min(ViewModel.info(s.i).hit, s.i === 0 ? 0.26 : 0.19) / Math.max(1, this.pow.rate) + this.pow.window;
    if (facing && s.t < win) {
      this.stats.counters++;
      this.audio.counter();
      this.vm.parry();
      this.stop = 0.14;
      this.shake(0.6);
      P.inv = 0.5;
      const p = this.cam.position.clone().addScaledVector(this.look(), 1.5);
      this.parts.burst(p, 34, GOLD, 6, 0.07, 0.5, -6);
      this.rings.spawn(p, GOLD, 1.3, 0.35);
      this.flash(p, 60);
      this.hud.say('hRip', 1.6, 4);
      if (this.pow.counterHeal && P.hp < P.max) {
        P.hp++;
        this.audio.note(988);
      }
      return 'counter';
    }
    this.hurtPlayer(dmg, e.pos);
    return 'hit';
  }
  hurtPlayer(dmg: number, from: THREE.Vector3) {
    const P = this.player;
    if (P.inv > 0 || !P.alive || this.mode !== 'play') return false;
    P.hp -= Math.min(dmg, DIFFICULTY[this.settings.difficulty].maxDmg);
    P.inv = 0.85;
    this.hurtK = 1;
    this.audio.hurt();
    this.shake(0.7);
    const d = P.pos.clone().sub(from).setY(0).normalize();
    P.vel.addScaledVector(d, 7);
    this.see('counter', 'hCounter', 4);
    if (P.hp <= 0 && this.pow.rescue && !this.rescued) {
      this.rescued = true;
      P.hp = 2;
      P.inv = 2;
      this.audio.heart();
      this.flash(this.cam.position, 120);
      this.parts.burst(P.pos.clone().setY(P.y + 1.2), 60, SUN, 5, 0.16, 1.2, 1);
      this.hud.say('hRescue', 3, 6);
    }
    if (P.hp <= 0) {
      P.hp = 0;
      P.alive = false;
      this.mode = 'dead';
      this.deadT = 0;
      this.audio.die();
      this.hud.showDead(true);
      this.hud.playing(false);
      this.hud.clear();
    }
    return true;
  }
  shoot(from: THREE.Vector3, vel: THREE.Vector3, kind: 'note' | 'feather' | 'ember', owner: Enemy) {
    let m: THREE.Object3D;
    if (kind === 'note') {
      m = new THREE.Group();
      m.add(new THREE.Mesh(new THREE.IcosahedronGeometry(0.17, 1), this.mats.blueGlow));
      const r = new THREE.Mesh(new THREE.TorusGeometry(0.29, 0.02, 4, 18), this.mats.blueGlow);
      m.add(r);
    } else if (kind === 'ember') {
      m = new THREE.Group();
      m.add(
        new THREE.Mesh(
          new THREE.IcosahedronGeometry(0.26, 1),
          new THREE.MeshBasicMaterial({ color: new THREE.Color(2.6, 0.75, 0.12) }),
        ),
        new THREE.Mesh(new THREE.IcosahedronGeometry(0.36, 0), new THREE.MeshBasicMaterial({ color: 0x24141c, wireframe: true })),
      );
    } else {
      const g = new THREE.ConeGeometry(0.09, 1.0, 4);
      g.rotateX(Math.PI / 2);
      g.scale(1, 0.35, 1);
      m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: new THREE.Color(1.5, 0.35, 1.3) }));
      m.lookAt(vel);
    }
    m.position.copy(from);
    if (kind === 'feather') m.lookAt(from.clone().add(vel));
    this.world.scene.add(m);
    this.bolts.push({ m, p: from.clone(), v: vel.clone(), life: 4, kind, owner, turned: false, trail: 0 });
    if (kind === 'note') this.see('deflect', 'hDeflect', 4);
    if (kind === 'ember') this.see('ember', 'hEmber', 4);
  }
  shock(x: number, y: number, z: number, speed: number, max: number) {
    const g = new THREE.Group(),
      wall = new THREE.Mesh(
        new THREE.CylinderGeometry(1, 1, 1, 64, 1, true),
        new THREE.ShaderMaterial({
          transparent: true,
          depthWrite: false,
          side: THREE.DoubleSide,
          blending: THREE.AdditiveBlending,
          uniforms: { uTime: time, k: { value: 1 } },
          vertexShader:
            'varying vec2 vUv; void main(){ vUv=uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
          fragmentShader:
            'varying vec2 vUv; uniform float uTime,k; void main(){ float n = .5+.5*sin(vUv.x*160.+sin(vUv.x*37.+uTime*8.)*3.); float a = pow(1.-vUv.y,1.5)*(.45+.55*n) + smoothstep(.1,0.,vUv.y)*1.5; gl_FragColor = vec4(vec3(1.9,.12,.26)*a*k,1.); }',
        }),
      );
    wall.position.y = 1.15;
    wall.scale.y = 2.3;
    const fl = new THREE.Mesh(
      new THREE.RingGeometry(0.93, 1, 72),
      new THREE.MeshBasicMaterial({
        color: CRIM,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
    fl.rotation.x = -Math.PI / 2;
    fl.position.y = 0.05;
    g.add(wall, fl);
    g.position.set(x, y, z);
    this.world.scene.add(g);
    this.shocks.push({ m: g, x, y, z, r: 1.2, speed, max, hit: false });
  }
  killed(e: Enemy) {
    this.stats.kills++;
    this.gain(e.light + (this.pow.harvest ? 1 : 0), e.mid());
    if (this.pow.harvest) this.player.cd = 1;
    if (e.id >= 0) {
      this.fallen[this.areaOf(this.world)].push(e.id);
      if (this.world.spawns[e.id].elite) {
        this.side.casimir = 2;
        this.audio.heart();
        this.syncSides();
      }
    }
    if (e.boss && this.bossDown(e === this.wyrm ? 'wyrm' : 'abbot')) return;
    if (e === this.wyrm) {
      this.stop = 0.3;
      this.shake(1.2);
      this.hud.bossBar(false);
      this.quest = 'dawn';
      for (const b of this.bolts) b.life = 0;
      for (const s of this.shocks) s.r = 999;
      this.persist();
      this.mood();
      this.dawn(2.2);
      return;
    }
    if (e.boss) {
      this.stop = 0.25;
      this.audio.bell(98, 0.9, 1.4);
      this.shake(1);
      this.quest = 'last';
      this.lastBellT = -2.6;
      this.hud.bossBar(false);
      this.mood();
      this.keep!.seals.forEach((s) => (s.alive = false));
      for (const b of this.bolts) b.life = 0;
      for (const s of this.shocks) s.r = 999;
      this.persist();
      return;
    }
    this.persist();
    this.audio.note(784);
    const P = this.player;
    if (P.hp < P.max && DIFFICULTY[this.settings.difficulty].healOnKill)
      this.after(() => {
        if (P.alive && P.hp < P.max) {
          P.hp++;
          this.audio.note(988);
        }
      }, 0.9);
  }
  /** Writes down the time of the fight. A visit to a boss ends here. */
  private bossDown(id: BossId) {
    const was = this.records.times[id],
      time = this.fightT,
      best = was === undefined || time < was;
    if (best) {
      this.records.times[id] = time;
      saveRecords(this.records);
    }
    if (this.visit !== id) return false;
    this.stop = 0.3;
    this.shake(1);
    this.audio.bell(98, 0.9, 1.4);
    this.hud.clear();
    this.quest = 'last';
    this.lastBellT = -999;
    this.mood();
    for (const b of this.bolts) b.life = 0;
    for (const s of this.shocks) s.r = 999;
    this.hud.banner(
      () => [T().victory, `${T().time} ${clock(time)}   ·   ${best ? T().record : `${T().best} ${clock(was)}`}`],
      5,
    );
    this.after(() => this.toTitle('travel'), 5.5);
    return true;
  }
  private later: { t: number; fn: () => void }[] = [];
  /** Like setTimeout, but in game time, so it respects pausing. */
  private after(fn: () => void, sec: number) {
    this.later.push({ t: this.t + sec, fn });
  }
  private flash(p: THREE.Vector3, i: number, c = 0xffb050) {
    this.flashL.position.copy(p);
    this.flashL.color.set(c);
    this.flashL.intensity = i;
  }
  private see(id: string, k: Key, s: number) {
    if (this.hintsSeen.has(id)) return;
    this.hintsSeen.add(id);
    this.hud.say(k, s, 2);
  }

  // ---------------------------------------------------------------- people, chests and side quests
  /** How many things of a side quest are done. Only the area where the wayfarer is counts. */
  private counted(s: Side) {
    const d = SIDE[s];
    if (d.area !== this.areaOf(this.world)) return 0;
    if (d.token === 'foe') return this.side.casimir ? 1 : 0;
    return this.world.tokens.filter((k) => k.kind === d.token && k.done).length;
  }
  private ready(s: Side) {
    return this.counted(s) >= SIDE[s].need;
  }
  private syncSides() {
    const area = this.areaOf(this.world);
    this.hud.sideQuests(
      SIDES.filter((s) => this.side[s] === 1 && SIDE[s].area === area).map((side) => ({ side, n: this.counted(side) })),
    );
    for (const f of this.world.folk) {
      const s = sideOf(f.id);
      f.news = s ? !this.side[s] || (this.side[s] === 1 && !SIDE[s].auto && this.ready(s)) : !this.side[f.id];
    }
  }
  private token(k: Token) {
    if (!k.finish()) return;
    this.tokens[this.areaOf(this.world)].push(this.world.tokens.indexOf(k));
    const s = SIDES.find((x) => SIDE[x].token === k.kind)!,
      c = k.kind === 'voice' ? BLUE : SUN;
    this.parts.burst(k.center, 34, c, 4, 0.13, 1.1, 1);
    this.rings.spawn(k.center, c, 2.4, 0.7);
    if (k.kind === 'flower') this.audio.pick();
    else {
      this.flash(k.center, 60, k.kind === 'voice' ? 0x60a0ff : 0xffb050);
      if (k.kind === 'voice') this.audio.shatter();
      this.audio.bell(k.kind === 'voice' ? 587 : 440, 0.3, 0.7);
    }
    const n = this.counted(s),
      need = SIDE[s].need;
    this.hud.banner(() => [tales().side[s].name, `${n} / ${need}`], 2.2);
    if (n >= need && SIDE[s].auto && this.side[s] !== 2) this.after(() => this.finishSide(s), 1.4);
    this.syncSides();
    this.persist();
  }
  private finishSide(s: Side) {
    if (this.side[s] === 2) return;
    this.side[s] = 2;
    this.syncSides();
    this.reward(SIDE[s].reward);
    this.hud.toast(`${T().sideDone}: ${tales().side[s].name}`);
    this.persist();
  }
  private reward(r: Item | 'heart' | number) {
    const P = this.player,
      at = this.cam.position.clone().addScaledVector(this.look(), 1.6);
    if (typeof r === 'number' || (r !== 'heart' && this.gear.found.includes(r))) {
      // gear from an earlier round turns into light
      const n = typeof r === 'number' ? r : 5;
      this.gain(n, at);
      this.audio.heart();
      this.hud.banner(() => [`+ ${n}`, T().gainLight], 3);
      return;
    }
    this.audio.heart();
    if (r === 'heart') {
      P.max = this.maxHp();
      P.hp = P.max;
      this.parts.burst(at, 30, TEAL, 3, 0.12, 1.1, 1);
      this.hud.banner(() => [tales().side.hammer.name, T().gainHeart], 4);
      return;
    }
    this.gear.found.push(r);
    // the first charm goes around the neck by itself, a blade is up to the player
    if (isCharm(r) && !this.gear.charm) this.gear.charm = r;
    this.setGear(this.gear);
    this.parts.burst(at, 40, GOLD, 3, 0.12, 1.2, 1);
    this.hud.banner(() => [tales().gear[r].name, tales().gear[r].text], 6);
    this.after(() => this.hud.say('hGear', 5, 3), 1.5);
  }
  private inFight() {
    return this.enemies.some((e) => e.alive && e.aggro && e.dist(this.player.pos) < 17);
  }
  /** Finds whom or what the wayfarer could use now and offers it. */
  private lookAround() {
    const P = this.player,
      f = new THREE.Vector3(-Math.sin(P.yaw), 0, -Math.cos(P.yaw));
    let best: Folk | Chest | null = null,
      dist = 2.9;
    const test = (o: Folk | Chest, p: THREE.Vector3) => {
      const dx = p.x - P.pos.x,
        dz = p.z - P.pos.z,
        d = Math.hypot(dx, dz);
      if (d < dist && (dx * f.x + dz * f.z) / d > 0.55) {
        best = o;
        dist = d;
      }
    };
    for (const x of this.world.folk) test(x, x.p);
    for (const c of this.world.chests) if (!c.opened) test(c, c.p);
    this.near = best;
    if (!best) this.hud.use(null);
    else if ('loot' in best) this.hud.use((best as Chest).sealed ? 'useSealed' : 'useChest', !(best as Chest).sealed);
    else this.hud.use('useTalk');
    for (const [i, k] of this.world.tokens.entries())
      if (k.kind === 'flower' && !k.done && Math.hypot(k.p.x - P.pos.x, k.p.z - P.pos.z) < 1.4) this.token(this.world.tokens[i]);
  }
  /** The use key. Returns false when there is nothing to use. */
  private useNear() {
    const n = this.near;
    if (!n) return false;
    if ('loot' in n) {
      if (n.sealed) return false;
      this.openChest(n);
    } else if (this.inFight()) this.hud.say('hBusy', 1.6, 5);
    else this.startTalk(n);
    return true;
  }
  private openChest(c: Chest) {
    c.opened = true;
    this.near = null;
    this.hud.use(null);
    this.opened[this.areaOf(this.world)].push(this.world.chests.indexOf(c));
    this.audio.chest();
    this.parts.burst(c.center, 26, GOLD, 2.6, 0.1, 1.2, 1.5);
    this.after(() => {
      this.reward(c.loot as Item | number);
      this.persist();
    }, 0.55);
  }
  private startTalk(f: Folk) {
    const s = sideOf(f.id),
      id = f.id,
      tale = () => tales().folk[id];
    let lines = () => tale().after,
      end = () => {};
    if (!s) {
      if (!this.side[id]) {
        lines = () => tale().meet;
        end = () => {
          this.side[id] = 2;
          if (id === 'pilgrim') this.reward(3);
        };
      }
    } else if (!this.side[s]) {
      const full = this.ready(s);
      lines = () => (full ? [...tale().meet, ...(tale().done ?? [])] : tale().meet);
      end = () => {
        if (full) this.finishSide(s);
        else {
          this.side[s] = 1;
          this.audio.note(659);
          this.hud.banner(() => [tales().side[s].name, T().sideNew], 3);
        }
      };
    } else if (this.side[s] === 1) {
      const full = this.ready(s) && !SIDE[s].auto;
      lines = () => (full ? tale().done : tale().wait) ?? tale().after;
      if (full) end = () => this.finishSide(s);
    }
    this.talk = { f, lines, i: 0, shown: 0, end };
    f.talking = true;
    this.keys.clear();
    this.buffer = 0;
    this.hud.use(null);
    this.player.vel.set(0, 0, 0);
  }
  private nextLine() {
    const k = this.talk;
    if (!k) return;
    const all = k.lines();
    if (k.shown < all[k.i].length) k.shown = 999;
    else if (k.i < all.length - 1) {
      k.i++;
      k.shown = 0;
    } else {
      this.talk = null;
      k.f.talking = false;
      this.hud.talk(null);
      k.end();
      this.syncSides();
      this.persist();
    }
  }
  /** While somebody talks, the wayfarer stands and looks at them. */
  private talkTick(dt: number) {
    const k = this.talk!,
      P = this.player,
      text = k.lines()[k.i],
      was = Math.floor(k.shown / 3);
    k.shown = Math.min(text.length, k.shown + dt * 46);
    if (Math.floor(k.shown / 3) !== was && /\p{L}/u.test(text[Math.floor(k.shown)] ?? '')) this.audio.voice(k.f.pitch, k.f.ghost);
    const v = k.f.face().sub(this.cam.position),
      yaw = Math.atan2(-v.x, -v.z),
      pitch = Math.atan2(v.y, Math.hypot(v.x, v.z)) - 0.06;
    P.yaw += angleDelta(P.yaw, yaw) * (1 - Math.exp(-6 * dt));
    P.pitch = damp(P.pitch, pitch, 6, dt);
    P.inv = Math.max(P.inv, 0.4);
    P.speed = 0;
    this.mdx = this.mdy = 0;
    this.vm.update(dt, this.t, { speed: 0, run: false, dx: 0, dy: 0, ground: true, ready: P.cd });
    const w = tales().folk[k.f.id];
    this.hud.talk(w.name, w.role, text, Math.floor(k.shown));
  }

  // ---------------------------------------------------------------- quest objects
  ring(b: Bell, from: THREE.Vector3) {
    b.hit(from.z > b.center.z ? -1 : 1);
    this.rings.spawn(b.center, GOLD, 4.5 * b.scale, 0.9);
    this.parts.burst(b.center, 24, GOLD, 5, 0.1, 0.9, -2);
    this.flash(b.center, 90);
    this.audio.bell(b.pitch, 0.6, b.scale > 1.5 ? 1.6 : 1);
    if (this.world === this.vale) {
      if (b.rung || this.quest !== 'bells') return;
      b.rung = true;
      const n = this.vale.bells.filter((x) => x.rung).length,
        P = this.player;
      P.hp = P.max;
      this.save(b.center.x + 1.2, b.center.z + 3.4, 0);
      this.hud.objective('oBells', `${n} / 3`);
      this.hud.say((['first', 'secondB', 'thirdB'] as const)[n - 1], 2.6, 3, `   ·   ${n} / 3`);
      this.shake(0.25);
      for (const e of this.enemies) if (e.alive && e.dist(b.center) < 24) e.wake(this);
      if (n === 3) {
        this.quest = 'enter';
        this.persist();
        this.after(() => {
          if (this.quest !== 'enter') return;
          this.vale.gate.target = 1;
          this.audio.gate();
          this.hud.objective('oEnter');
          this.hud.say('hGate', 4, 3);
        }, 1.5);
      }
      return;
    }
    const k = this.keep!,
      i = k.chimes.indexOf(b);
    if (b === k.lastBell) {
      if (this.quest === 'last' && this.lastBellT >= 0) this.toCrown();
      return;
    }
    if (i >= 0 && this.quest === 'chime' && this.chime.started && this.chime.play < 0) {
      const c = this.chime;
      c.idle = 0;
      if (c.order[c.idx] === i) {
        c.idx++;
        b.rung = true;
        this.hud.objective('oChime', `${c.idx} / 3`);
        this.hud.say(b.name as 'West', 2, 3, `   ·   ${c.idx} ${T().of} 3`);
        if (c.idx === 3) {
          this.quest = 'climb';
          k.gate.target = 1;
          this.save(0, K.crossZ, 0);
          this.player.hp = this.player.max;
          this.after(() => {
            this.audio.gate();
            this.hud.objective('oClimb');
            this.hud.card('choir', 'choirSub', 4.5);
            this.hud.say('hOpen', 3, 3);
          }, 0.9);
        }
      } else {
        this.audio.fail();
        this.hud.say('hWrong', 2.4, 4);
        c.idx = 0;
        k.chimes.forEach((x) => (x.rung = false));
        this.hud.objective('oChime', '0 / 3');
        c.play = 0;
        c.t = -2;
      }
    }
  }
  private wheel(w: Keep['wheels'][number]) {
    if (!w.turn()) return;
    const k = this.keep!,
      n = k.wheels.filter((x) => x.turned).length;
    this.audio.gate();
    this.audio.bell(n === 1 ? 294 : 392, 0.4);
    this.rings.spawn(w.center, GOLD, 3.4, 0.8);
    this.flash(w.center, 80);
    this.hud.objective('oWheels', `${n} / 2`);
    this.player.hp = this.player.max;
    this.save(clamp(this.player.pos.x, -28, 28), K.galleryZ, this.player.yaw);
    if (n === 1) this.hud.say('hWheel1', 3, 3);
    else {
      this.quest = 'chime';
      this.hud.say('quote', 4.5, 4);
      this.startChime();
      this.save(0, K.galleryZ - 6, 0);
    }
  }
  private seal(s: Keep['seals'][number]) {
    if (!s.alive) return;
    s.hp--;
    s.flash = 1;
    this.parts.burst(s.center, 24, CRIM, 5, 0.12, 0.7, -4);
    this.flash(s.center, 80, 0xff3050);
    if (s.hp > 0) {
      this.audio.clang();
      this.hud.say('hSealHit', 1.4, 3);
      return;
    }
    s.alive = false;
    this.audio.shatter();
    this.parts.burst(s.center, 60, CRIM, 9, 0.18, 1.1, -5);
    this.rings.spawn(s.center, CRIM, 5, 0.6);
    this.shake(0.5);
    if (this.keep!.seals.every((x) => !x.alive)) {
      this.quest = 'abbot';
      this.hud.objective('abbot');
      this.abbot!.breakWard(this);
      this.hud.say('hShield', 3.5, 5);
    }
  }
  private startBoss() {
    const k = this.keep!;
    k.arenaGate.target = 0;
    this.quest = 'abbot';
    if (!this.abbot) {
      this.abbot = new Abbot(this.mats, { x: 0, z: K.choirZ, r: K.choirR });
      this.abbot.spawn(k, 0, K.choirZ - 13, 0);
      this.tune(this.abbot);
      this.enemies.push(this.abbot);
      this.abbot.onPhase = (n) => {
        if (n === 2) {
          this.quest = 'seals';
          k.seals.forEach((s) => {
            s.alive = true;
            s.hp = 3;
          });
          this.player.hp = Math.min(this.player.max, this.player.hp + 2);
          this.hud.objective('oSeals');
          this.hud.card('second', 'secondSub', 3.5);
          this.hud.say('hSeal', 5, 4);
        } else {
          this.hud.card('third', 'thirdSub', 3);
          this.player.hp = Math.min(this.player.max, this.player.hp + 1);
        }
      };
    }
    this.abbot.reset();
    this.abbot.aggro = true;
    this.abbot.intro = 3.2;
    this.fightT = 0;
    this.reach('abbot');
    this.hud.objective('abbot');
    this.hud.card('abbot', 'abbotSub', 3.6);
    this.audio.bell(110, 0.8, 1.3);
    this.mood();
    this.save(0, K.stair1 - 1.5, 0);
  }
  /** The last bell rings, but the sun stays chained; its light carries the wayfarer to the ridge. */
  private toCrown() {
    this.quest = 'braziers';
    this.audio.bell(65, 1, 2);
    this.shake(1);
    this.hud.clear();
    this.hud.say('quote2', 4.5, 5);
    this.player.inv = 6;
    this.whiteTo = 1;
    this.after(() => {
      const P = this.player;
      this.keep!.lastBell.lit = 0.35;
      this.crown = new Crown(this.mats);
      P.hp = P.max;
      this.enter(this.crown);
      this.whiteTo = 0;
      this.hud.objective('oBraziers', '0 / 3');
      this.hud.card('crown', 'crownSub', 4.5);
      this.hud.say('hBrazier', 6, 2);
      this.mood();
    }, 2.6);
  }
  /** Lights a brazier on the ridge or an altar in the arena. */
  private light3(b: SunBrazier) {
    const c = this.crown!,
      P = this.player;
    b.lit = true;
    this.audio.bell(this.quest === 'altars' ? 392 : 262, 0.5);
    this.audio.boom(0.6);
    this.rings.spawn(b.center, GOLD, 5, 0.9);
    this.parts.burst(b.center, 50, SUN, 6, 0.18, 1.1, 1);
    this.flash(b.center, 120);
    this.shake(0.3);
    if (this.quest === 'altars') {
      const n = c.altars.filter((x) => x.lit).length;
      this.hud.objective('oAltars', `${n} / 3`);
      if (n < 3) return;
      this.quest = 'wyrm';
      c.dark.target = 0;
      this.hud.objective('wyrm');
      this.hud.say('hDragged', 3.5, 5);
      this.wyrm!.breakWard(this);
      return;
    }
    const n = c.braziers.filter((x) => x.lit).length;
    P.hp = P.max;
    this.hud.objective('oBraziers', `${n} / 3`);
    this.hud.say((['fire1', 'fire2', 'fire3'] as const)[n - 1], 2.6, 3, `   ·   ${n} / 3`);
    if (n === 3) this.quest = 'ascend';
    this.save(b.center.x + 2.2, b.center.z + 1.8, 0);
    for (const e of this.enemies) if (e.alive && e.dist(b.center) < 22) e.wake(this);
    if (n === 3)
      this.after(() => {
        c.gate.target = 1;
        this.audio.gate();
        this.hud.objective('oAscend');
        this.hud.say('hThorns', 4, 3);
      }, 1.5);
  }
  private startWyrm() {
    const c = this.crown!,
      place = { x: 0, z: C.arenaZ, r: C.arenaR, y: C.top };
    c.gate.target = 0;
    this.quest = 'wyrm';
    if (!this.wyrm) {
      this.wyrm = new Wyrm(this.mats, place);
      this.wyrm.spawn(c, place.x, place.z, 0);
      this.tune(this.wyrm);
      this.enemies.push(this.wyrm);
      this.wyrm.onPhase = (n) => {
        const P = this.player;
        if (n === 2) {
          this.quest = 'altars';
          c.altars.forEach((a) => (a.lit = false));
          c.dark.target = 1;
          P.hp = Math.min(P.max, P.hp + 2);
          this.hud.objective('oAltars', '0 / 3');
          this.hud.card('eclipse', 'eclipseSub', 3.5);
          this.hud.say('hAltars', 5, 4);
        } else {
          P.hp = Math.min(P.max, P.hp + 1);
          this.hud.card('frenzy', 'frenzySub', 3);
        }
      };
    }
    this.wyrm.reset();
    this.wyrm.aggro = true;
    this.wyrm.intro = 4.2;
    this.fightT = 0;
    this.reach('wyrm');
    this.hud.objective('wyrm');
    this.hud.card('wyrm', 'wyrmSub', 3.8);
    this.audio.bell(82, 0.8, 1.4);
    this.shake(0.8);
    this.mood();
    this.save(0, C.gateZ + 5, 0);
  }
  /** The chains break and, after a moment of quiet, the ending begins. */
  private dawn(wait: number) {
    this.hud.clear();
    this.after(() => {
      this.crown!.release();
      this.audio.shatter();
      this.audio.bell(131, 0.8, 1.8);
      this.shake(0.9);
      this.hud.card('free', 'freeSub', 4);
    }, wait);
    this.after(() => this.finale(), wait + 5.5);
  }
  private finale() {
    this.quest = 'ending';
    this.audio.bell(65, 1, 2);
    this.shake(1);
    this.hud.playing(false);
    this.hud.clear();
    this.lastBellT = 100;
    this.endT = 0;
    this.mode = 'ending';
    if (!this.visit) {
      this.records.wins++;
      this.records.last = structuredClone({ ups: this.ups, light: this.light, gear: this.gear, plus: this.plus });
      saveRecords(this.records);
      this.forget();
    }
    this.mood();
  }
  private toVale() {
    for (const e of this.enemies) e.remove();
    this.world = this.vale;
    const v = this.vale;
    v.scene.add(this.parts.mesh, this.rings.group, ...this.lampPool, this.orbL, this.flashL);
    this.enemies = [];
    this.applyQuality();
    v.setDawn(1);
    this.lampOn.forEach((l) => {
      l.l = null;
      l.k = 0;
    });
    v.bells.forEach((b, i) => {
      b.rung = true;
      b.hit(i & 1 ? 1 : -1);
    });
    for (const f of v.folk) f.cheer = true;
    this.bird = phoenix();
    this.bird.group.scale.setScalar(1.7);
    v.scene.add(this.bird.group);
    if (document.pointerLockElement) document.exitPointerLock();
  }
  respawn() {
    this.hud.showDead(false);
    this.mode = 'play';
    this.fade(() => {
      const P = this.player;
      this.rescued = false;
      P.alive = true;
      P.hp = P.max;
      P.inv = 1.5;
      P.stam = 1;
      P.cd = 1;
      P.vel.set(0, 0, 0);
      for (const b of this.bolts) b.m.removeFromParent();
      this.bolts = [];
      for (const s of this.shocks) s.m.removeFromParent();
      this.shocks = [];
      if (this.quest === 'abbot' || this.quest === 'seals') {
        this.quest = 'climb';
        this.keep!.arenaGate.target = 1;
        this.keep!.seals.forEach((s) => (s.alive = false));
        this.abbot!.reset();
        this.abbot!.aggro = false;
        this.hud.bossBar(false);
        this.hud.objective('oClimb');
        this.save(0, K.stair0 + 1, 0);
        this.mood();
      }
      if (this.quest === 'wyrm' || this.quest === 'altars') {
        const c = this.crown!;
        this.quest = 'ascend';
        c.gate.target = 1;
        c.altars.forEach((a) => (a.lit = true));
        c.dark.target = 0;
        this.wyrm!.reset();
        this.hud.bossBar(false);
        this.hud.objective('oAscend');
        this.mood();
      }
      for (const e of this.enemies) if (e.alive) e.reset();
      const c = this.check;
      P.pos.set(c.x, 0, c.z);
      this.world.collide(P.pos, 0.45);
      P.pos.y = P.y = this.world.ground(P.pos.x, P.pos.z);
      P.yaw = c.yaw;
      P.pitch = 0;
      this.hurtK = 0;
      this.hud.playing(true);
    });
  }

  // ---------------------------------------------------------------- frame
  frame(rawDt: number) {
    const dt0 = Math.min(rawDt, 0.05);
    this.padTick(dt0);
    let dt = dt0;
    if (this.stop > 0) {
      this.stop -= dt0;
      dt *= 0.06;
    }
    if (this.guideOn) dt *= 0.12;
    if (this.mode === 'pause') dt = 0;
    this.t += dt;
    time.value = this.t;
    if (this.later.length) {
      const due = this.later.filter((x) => x.t <= this.t);
      if (due.length) {
        this.later = this.later.filter((x) => x.t > this.t);
        for (const x of due) x.fn();
      }
    }
    this.black = damp(this.black, this.blackTo, this.blackTo > 0.5 ? 7 : 3, dt0);
    if (this.pending && this.black > 0.985) {
      const f = this.pending;
      this.pending = null;
      f();
      this.blackTo = 0;
    }
    if (this.mode === 'play' && !this.pending) {
      if (this.talk) this.talkTick(dt);
      else {
        this.movePlayer(dt, dt0);
        this.questTick(dt);
        if (this.mode === 'play' && !this.talk) this.lookAround();
      }
    }
    if (this.mode === 'title') this.titleCam(dt0);
    else if (this.mode === 'ending') this.endingCam(dt0);
    else this.playerCam(dt, dt0);
    if (this.mode !== 'pause' && this.mode !== 'title') {
      // nobody attacks during a talk
      for (const e of this.enemies) e.update(this.talk ? 0 : dt, this, this.cam);
      this.enemies = this.enemies.filter((e) => {
        if (e.gone && !e.boss) e.obj.removeFromParent();
        return !e.gone || e.boss;
      });
    }
    this.updateBolts(dt);
    this.updateShocks(dt);
    this.parts.update(dt);
    this.rings.update(dt, this.cam);
    this.world.update(dt, this.t, this.cam);
    this.sealLinks();
    this.lights(dt0);
    this.audio.intensity = BEFORE[this.quest]
      ? (this.foe?.phase ?? 1) > 1
        ? 1
        : 0.4
      : damp(
          this.audio.intensity,
          this.enemies.some((e) => e.alive && e.aggro && e.dist(this.player.pos) < 24) ? 1 : 0,
          1.5,
          dt0,
        );
    this.audio.update();
    if (this.mode === 'dead') this.deadT += dt0;
    this.hurtK = damp(this.hurtK, 0, 2.8, dt0);
    this.hudTick(dt0);
    this.render(dt0);
  }
  /** The boss of the current fight. */
  private get foe(): Abbot | Wyrm | null {
    return this.world === this.crown ? this.wyrm : this.abbot;
  }
  private movePlayer(dt: number, dt0: number) {
    const P = this.player,
      sens = 0.0021 * this.settings.sens;
    if (!this.locked && !onPad()) {
      this.mdx += this.edgeX * 1100 * dt;
      this.mdy += this.edgeY * 600 * dt;
    }
    P.yaw -= this.mdx * sens;
    P.pitch = clamp(P.pitch - this.mdy * sens, -1.35, 1.35);
    // a stick pushed all the way runs
    const run = (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || this.pads.move.length() > 0.9) && !this.guideOn;
    const w = this.wish();
    if (w.lengthSq() > 1) w.normalize();
    const sp = run ? 8.4 : 5.1,
      acc = 1 - Math.exp(-11 * dt);
    P.vel.x += (w.x * sp - P.vel.x) * acc;
    P.vel.z += (w.z * sp - P.vel.z) * acc;
    let vx = P.vel.x,
      vz = P.vel.z;
    if (P.dash > 0) {
      P.dash -= dt;
      const k = this.pow.dashSpeed * clamp(P.dash / 0.24 + 0.35);
      vx = P.dashDir.x * k;
      vz = P.dashDir.z * k;
      P.vel.set(vx * 0.4, 0, vz * 0.4);
    }
    // small sub-steps keep fast dashes from tunnelling through fences
    const n = Math.max(1, Math.ceil((Math.hypot(vx, vz) * dt) / 0.2)),
      ox = P.pos.x,
      oz = P.pos.z;
    for (let i = 0; i < n; i++) {
      P.pos.x += (vx * dt) / n;
      P.pos.z += (vz * dt) / n;
      this.world.collide(P.pos, 0.42);
    }
    for (const e of this.enemies)
      if (e.alive && e.obj.position.y - P.pos.y < 2 && P.dash <= 0) {
        const dx = P.pos.x - e.pos.x,
          dz = P.pos.z - e.pos.z,
          d = Math.hypot(dx, dz),
          m = e.r + 0.45;
        if (d < m && d > 0.01) {
          P.pos.x += (dx / d) * (m - d);
          P.pos.z += (dz / d) * (m - d);
        }
      }
    for (const e of this.enemies)
      if (e.alive && e.column) {
        const dx = P.pos.x - e.column.x,
          dz = P.pos.z - e.column.z,
          d = Math.hypot(dx, dz) || 0.01,
          m = e.column.r + 0.42;
        if (d < m) {
          P.pos.x = e.column.x + (dx / d) * m;
          P.pos.z = e.column.z + (dz / d) * m;
        }
      }
    P.speed = dt > 0 ? Math.hypot(P.pos.x - ox, P.pos.z - oz) / dt : 0;
    P.pos.y = this.world.ground(P.pos.x, P.pos.z);
    P.y = damp(P.y, P.pos.y, 16, dt);
    P.inv = Math.max(0, P.inv - dt);
    P.stam = Math.min(1, P.stam + dt * this.pow.breath);
    P.cd = Math.min(1, P.cd + dt / this.pow.fireCd);
    if (P.dash > 0 && this.pow.scorch) this.scorch();
    if (P.speed > 1 && P.dash <= 0) {
      this.stepAcc += P.speed * dt;
      if (this.stepAcc > (run ? 2.7 : 2.05)) {
        this.stepAcc = 0;
        const stone = this.world !== this.vale || Math.abs(P.pos.x - pathX(P.pos.z)) < 2.4;
        this.audio.footstep(stone, run);
      }
    }
    const s = this.swing;
    s.t += dt;
    s.since += dt;
    this.buffer -= dt0;
    const L = [0.36, 0.36, 0.56],
      rate = this.pow.rate;
    if (this.buffer > 0 && (s.i < 0 || s.t > L[s.i] / rate)) this.startSwing();
    if (s.i >= 0 && !s.done && s.t >= ViewModel.info(s.i).hit / rate) {
      s.done = true;
      this.strikeHits();
    }
    if (s.since > 0.8 / Math.min(1, rate)) s.i = -1;
    this.vm.update(dt, this.t, { speed: P.speed, run, dx: this.mdx, dy: this.mdy, ground: true, ready: P.cd });
    this.mdx = this.mdy = 0;
    for (const [i, h] of this.world.hearts.entries())
      if (!h.taken && Math.hypot(h.p.x - P.pos.x, h.p.z - P.pos.z) < 1.5) {
        h.taken = true;
        P.max++;
        P.hp = P.max;
        this.stats.hearts++;
        this.taken[this.areaOf(this.world)].push(i);
        this.persist();
        this.audio.heart();
        this.parts.burst(h.p.clone().setY(h.p.y + 1.1), 40, TEAL, 4, 0.12, 1.2, 1);
        this.rings.spawn(h.p.clone().setY(h.p.y + 1.1), TEAL, 3, 0.8);
        this.hud.say('hHeart', 3.5, 4);
      }
  }
  private questTick(dt: number) {
    if (BEFORE[this.quest]) this.fightT += dt;
    const P = this.player,
      z = P.pos.z;
    if (this.world === this.vale) {
      const b = this.vale.bells.find((x) => !x.rung);
      if (b && this.quest === 'bells') {
        const d = b.center.distanceTo(this.cam.position);
        if (d < 13) this.hud.say('hBell', 0.4, 1);
        else if (d < 24 && !this.vale.bells.some((x) => x.rung)) this.hud.say('hAim', 0.4, 1);
      }
      if (this.enemies.some((e) => e.alive && e.aggro && e.dist(P.pos) < 11)) this.see('fight', 'hFight', 6);
      if (z < -160 && z > -170) this.see('cnt', 'hCounter', 5);
      if (this.quest === 'enter' && z < GATE_Z + 1.2 && this.vale.gate.open > 0.5)
        this.fade(() => {
          this.keep = new Keep(this.mats);
          this.quest = 'wheels';
          P.hp = P.max;
          this.enter(this.keep);
          this.hud.objective('oWheels', '0 / 2');
          this.hud.card('keep', 'keepSub', 4.5);
          this.hud.say('hWheels', 6, 2);
          this.mood();
        });
      return;
    }
    if (this.world === this.crown) {
      const c = this.crown;
      if (this.quest === 'braziers' || this.quest === 'altars')
        for (const b of this.coldBraziers()) if (b.center.distanceTo(this.cam.position) < 15) this.hud.say('hBrazier', 0.4, 1);
      if (this.quest === 'ascend' && c.gate.open > 0.5 && z < C.arenaZ + C.arenaR - 6) this.startWyrm();
      return;
    }
    const k = this.keep!;
    if (this.quest === 'wheels') {
      for (const w of k.wheels) if (!w.turned && w.center.distanceTo(this.cam.position) < 15) this.hud.say('hWheelHit', 0.4, 1);
    }
    if (this.quest === 'chime') {
      const c = this.chime,
        fighting = this.enemies.some((e) => e.alive && e.aggro && e.dist(P.pos) < 18);
      if (!c.started) {
        if (z < K.galleryZ - 14 && Math.abs(P.pos.x) < 14 && !fighting) {
          c.started = true;
          c.play = 0;
          c.t = -0.8;
          this.hud.say('hChime', 3, 3);
        }
      } else if (c.play >= 0) {
        c.t += dt;
        if (c.t > 0) {
          if (c.play < 3) {
            const b = k.chimes[c.order[c.play]];
            b.flash = 1.6;
            this.audio.bell(b.pitch, 0.5, 0.6);
            this.rings.spawn(b.center, GOLD, 3, 0.7);
            this.hud.say(b.name as 'West', 1, 3);
            c.play++;
            c.t = -1.05;
          } else {
            c.play = -1;
            c.idle = 0;
            this.hud.say('hChime', 4, 2);
          }
        }
      } else if ((c.idle += dt) > 11 && !fighting) {
        c.idle = 0;
        c.idx = 0;
        k.chimes.forEach((b) => (b.rung = false));
        this.hud.objective('oChime', '0 / 3');
        c.play = 0;
        c.t = -0.5;
      }
    }
    if (this.quest === 'climb' && z < K.choirZ + K.choirR - 4) this.startBoss();
    if (this.quest === 'last') {
      const b = this.lastBellT;
      this.lastBellT += dt;
      if (b < 0 && this.lastBellT >= 0) {
        this.lastBellT = 0;
        this.hud.objective('oLast');
        this.hud.card('silence', 'silenceSub', 5);
        k.lastBell.lit = 0.9;
      }
      if (this.lastBellT > 0) this.hud.say('hCast', 0.4, 1);
    }
  }
  private updateBolts(dt: number) {
    const P = this.player,
      eye = this.cam.position;
    for (const b of this.bolts) {
      b.life -= dt;
      const n = Math.max(1, Math.ceil((b.v.length() * dt) / 0.4));
      for (let i = 0; i < n && b.life > 0; i++) {
        b.p.addScaledVector(b.v, dt / n);
        if (this.boltHit(b, eye)) b.life = 0;
      }
      b.m.position.copy(b.p);
      if (b.kind === 'sun') {
        b.m.children[1].rotation.set(this.t * 9, this.t * 7, 0);
        this.flashL.position.copy(b.p);
        this.flashL.color.set(0xff9a40);
        this.flashL.intensity = Math.max(this.flashL.intensity, 26);
      } else if (b.kind === 'note' || b.kind === 'ember') b.m.children[1].rotation.set(this.t * 5, this.t * 6, 0);
      else if (b.kind === 'wave') b.m.scale.setScalar(1 + (0.62 - b.life) * 0.9);
      else b.m.lookAt(b.p.clone().add(b.v));
      b.trail -= dt;
      if (b.trail < 0) {
        b.trail = 0.016;
        const c = b.kind === 'sun' || b.kind === 'wave' || b.kind === 'ember' ? SUN : b.kind === 'note' ? BLUE : CRIM;
        this.parts.spawn(
          b.p.x,
          b.p.y,
          b.p.z,
          (Math.random() - 0.5) * 0.8,
          (Math.random() - 0.2) * 0.8,
          (Math.random() - 0.5) * 0.8,
          b.turned ? GOLD : c,
          b.kind === 'sun' ? 0.3 : 0.14,
          0.45,
          0,
          1,
        );
      }
    }
    this.bolts = this.bolts.filter((b) => {
      if (b.life <= 0) b.m.removeFromParent();
      return b.life > 0;
    });
    void P;
  }
  private boltHit(b: Bolt, eye: THREE.Vector3): boolean {
    const p = b.p,
      P = this.player;
    const boom = (c: THREE.Color, s: number) => {
      this.parts.burst(p, b.kind === 'sun' ? 34 : 14, c, s, 0.13, 0.6, -3);
      if (b.kind === 'sun') {
        this.rings.spawn(p, SUN, 1.6, 0.3);
        this.audio.boom(0.55);
        this.flash(p, 70);
      }
    };
    if (b.kind === 'wave') {
      for (const e of this.enemies)
        if (e.alive && e.obj.visible && !b.cut!.has(e) && e.dist(p) < e.r + 1.5 && e.obj.position.y - P.pos.y < 2.3) {
          b.cut!.add(e);
          // the cut itself has just hit whoever stands right in front
          if (e.dist(P.pos) < this.pow.reach + e.r) continue;
          if (e.hurt(2, P.pos, 'sword', this) !== 'blocked') this.hud.hitMark();
        }
      return this.world.solid(p.x, p.z);
    }
    if (b.kind === 'sun' || b.turned) {
      for (const e of this.enemies)
        if (e.alive && e.obj.visible) {
          const y0 = e.obj.position.y;
          const c = e.column,
            body = c && Math.hypot(p.x - c.x, p.z - c.z) < c.r + 0.3 && p.y < e.pos.y + c.top;
          if ((Math.hypot(p.x - e.pos.x, p.z - e.pos.z) < e.r + 0.4 && p.y > y0 - 0.2 && p.y < y0 + e.height + 0.3) || body) {
            const res = e.hurt(
              body ? 1 : b.turned ? 3 : this.pow.fireDmg,
              b.p.clone().sub(b.v),
              b.turned ? 'note' : 'fire',
              this,
            );
            boom(b.turned ? BLUE : SUN, 6);
            if (b.kind === 'sun' && this.pow.blast) this.blast(p, e);
            if (res !== 'blocked') this.hud.hitMark();
            return true;
          }
        }
      if (b.kind === 'sun') {
        for (const x of this.world.bells)
          if (p.distanceTo(x.center) < 1.15 * x.scale) {
            boom(SUN, 5);
            this.ring(x, eye);
            return true;
          }
        for (const k of this.world.tokens)
          if (!k.done && k.kind !== 'flower' && p.distanceTo(k.center) < 1.05) {
            boom(SUN, 4);
            this.token(k);
            return true;
          }
        for (const c of this.world.chests)
          if (c.sealed && p.distanceTo(c.center) < 1.5) {
            boom(SUN, 5);
            c.scorch();
            this.parts.burst(c.center, 50, SUN, 3, 0.2, 1.4, 2);
            return true;
          }
        for (const x of this.coldBraziers())
          if (p.distanceTo(x.center) < 2) {
            boom(SUN, 6);
            this.light3(x);
            return true;
          }
        if (this.keep && this.world === this.keep) {
          for (const w of this.keep.wheels)
            if (p.distanceTo(w.center) < 2) {
              boom(SUN, 5);
              this.wheel(w);
              return true;
            }
          for (const s of this.keep.seals)
            if (s.alive && p.distanceTo(s.center) < 1.5) {
              boom(CRIM, 6);
              this.seal(s);
              return true;
            }
        }
      }
    } else {
      const d = p.distanceTo(eye.clone().setY(eye.y - 0.35)),
        sw = this.swing;
      if (d < 2.5 && sw.i >= 0 && sw.t < 0.32 && p.clone().sub(eye).normalize().dot(this.look()) > 0.35) {
        b.turned = true;
        b.kind === 'feather' && (b.life = 1.5);
        const o = b.owner;
        b.v
          .copy(o && o.alive ? o.mid(0.6).sub(p) : this.look())
          .normalize()
          .multiplyScalar(24);
        b.life = 2.5;
        this.audio.clang();
        this.audio.note(880);
        this.vm.parry();
        this.shake(0.2);
        this.parts.burst(p, 14, GOLD, 4, 0.08, 0.4, 0);
        return false;
      }
      if (d < 0.62) {
        if (P.inv > 0) return false;
        this.hurtPlayer(1, p.clone().sub(b.v));
        boom(b.kind === 'note' ? BLUE : b.kind === 'ember' ? SUN : CRIM, 4);
        return true;
      }
    }
    if (p.y < this.world.ground(p.x, p.z) + 0.05) {
      p.y += 0.1;
      boom(b.kind === 'sun' || b.kind === 'ember' ? SUN : BLUE, 4);
      return true;
    }
    if (p.y < this.world.ground(p.x, p.z) + 3.6 && this.world.solid(p.x, p.z)) {
      p.addScaledVector(b.v, -0.02);
      boom(b.kind === 'sun' ? SUN : BLUE, 4);
      return true;
    }
    return false;
  }
  /** Third level of the sunfire: the hit spreads to everyone close by. */
  private blast(p: THREE.Vector3, first: Enemy) {
    this.rings.spawn(p, SUN, this.pow.blast, 0.45);
    this.parts.burst(p, 40, SUN, 9, 0.16, 0.7, -3);
    this.shake(0.2);
    for (const e of [...this.enemies])
      if (e !== first && e.alive && e.obj.visible && e.mid().distanceTo(p) < this.pow.blast + e.r)
        e.hurt(2, p.clone(), 'fire', this);
  }
  private updateShocks(dt: number) {
    const P = this.player;
    for (const s of this.shocks) {
      s.r += s.speed * dt;
      const k = clamp((s.max - s.r) / 5);
      s.m.children[0].scale.set(s.r, 2.3, s.r);
      s.m.children[1].scale.setScalar(s.r);
      ((s.m.children[0] as THREE.Mesh).material as THREE.ShaderMaterial).uniforms.k.value = k;
      ((s.m.children[1] as THREE.Mesh).material as THREE.MeshBasicMaterial).opacity = k;
      const d = Math.hypot(P.pos.x - s.x, P.pos.z - s.z);
      if (!s.hit && Math.abs(d - s.r) < 0.55 && k > 0.2) {
        if (P.inv > 0) s.hit = P.dash <= 0;
        else {
          s.hit = true;
          this.hurtPlayer(1, new THREE.Vector3(s.x, 0, s.z));
        }
      }
    }
    this.shocks = this.shocks.filter((s) => {
      if (s.r > s.max) s.m.removeFromParent();
      return s.r <= s.max;
    });
  }
  /** Crimson threads from the seals to the Abbot while they protect him. */
  private sealLinks() {
    const k = this.keep;
    if (!k || this.world !== k || !this.abbot) return;
    if (!this.links.length)
      for (let i = 0; i < 2; i++) {
        const m = new THREE.Mesh(
          new THREE.CylinderGeometry(0.05, 0.05, 1, 6, 1, true),
          new THREE.MeshBasicMaterial({
            color: CRIM,
            transparent: true,
            opacity: 0.75,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
          }),
        );
        m.visible = false;
        k.scene.add(m);
        this.links.push(m);
      }
    k.seals.forEach((s, i) => {
      const m = this.links[i];
      m.visible = s.alive;
      if (!s.alive) return;
      const a = s.center,
        b = this.abbot!.mid(0.65),
        d = b.clone().sub(a);
      m.position.copy(a).addScaledVector(d, 0.5);
      m.scale.set(1 + Math.sin(this.t * 20 + i) * 0.4, d.length(), 1);
      m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
    });
  }

  // ---------------------------------------------------------------- cameras, light, HUD
  private playerCam(dt: number, dt0: number) {
    const P = this.player,
      run = P.speed > 6;
    this.bobT += dt * (P.speed > 0.4 ? (run ? 11.5 : 8.2) : 0);
    const b = clamp(P.speed / 6);
    let h = EYE + Math.sin(this.bobT) * 0.032 * b + Math.sin(this.t * 1.5) * 0.004;
    if (!P.alive) h = lerp(EYE, 0.45, smoothstep(0, 1.1, this.deadT));
    this.shakeK = damp(this.shakeK, 0, 6, dt0);
    const s = this.shakeK * 0.035;
    this.cam.position.set(P.pos.x, P.y + h, P.pos.z);
    this.cam.rotation.set(
      P.pitch + Math.sin(this.t * 71) * s,
      P.yaw + Math.sin(this.t * 63 + 1) * s,
      Math.sin(this.bobT * 0.5) * 0.004 * b + Math.sin(this.t * 57) * s + (P.alive ? 0 : smoothstep(0, 1.1, this.deadT) * 0.5),
      'YXZ',
    );
    const f = 66 + (run ? 5 : 0) + (P.dash > 0 ? 9 : 0);
    if (Math.abs(this.cam.fov - f) > 0.05) {
      this.cam.fov = damp(this.cam.fov, f, 9, dt0);
      this.cam.updateProjectionMatrix();
    }
  }
  private titleCam(dt: number) {
    this.touring += dt;
    const t = this.touring,
      z = -18,
      x = pathX(z) + 1 + Math.sin(t * 0.1) * 1.6;
    this.cam.position.set(x, land(pathX(z), z) + 5.2 + Math.sin(t * 0.17) * 0.4, z);
    this.cam.rotation.set(-0.02, 0.06 + Math.sin(t * 0.08) * 0.05, 0, 'YXZ');
    this.vm.update(dt, this.t, { speed: 0, run: false, dx: 0, dy: 0, ground: true, ready: 1 });
  }
  private endingCam(dt: number) {
    const b = this.endT;
    this.endT += dt;
    const t = this.endT;
    if (this.world !== this.vale) {
      this.white = smoothstep(0.6, 2.6, t);
      this.playerCam(dt, dt);
      if (t > 2.9) {
        this.toVale();
        this.endT = 3;
      }
      return;
    }
    this.white = 1 - smoothstep(3.2, 5.4, t);
    const u = t - 3,
      z = -21 - Math.min(u, 60) * 0.22,
      x = pathX(-26) + 1.2;
    this.cam.position.set(x, land(pathX(-24), -24) + 9.4 + u * 0.03, z);
    this.cam.lookAt(pathX(-110) * 0.4, 13, -140);
    if (this.cam.fov !== 58) {
      this.cam.fov = 58;
      this.cam.updateProjectionMatrix();
    }
    if (this.bird) {
      const p = (v: number) => {
        const a = v * 0.42;
        return new THREE.Vector3(Math.sin(a * 1.0 + 0.6) * 13 - 3, 27 + Math.sin(a * 1.7) * 3.5, -56 + Math.cos(a) * 17);
      };
      const q = p(u);
      this.bird.group.position.copy(q);
      this.bird.group.lookAt(p(u + 0.1));
      this.bird.update(this.t);
      if (Math.random() < 0.8)
        this.parts.spawn(
          q.x + (Math.random() - 0.5) * 3,
          q.y,
          q.z + (Math.random() - 0.5) * 3,
          0,
          -0.5,
          0,
          SUN,
          0.22,
          1.8,
          -0.4,
          0.3,
        );
    }
    for (const [at, i] of [
      [3.6, 0],
      [5, 1],
      [6.6, 2],
    ] as const)
      if (b < at && t >= at) {
        const x2 = this.vale.bells[i];
        x2.hit(1);
        this.audio.bell(x2.pitch, 0.4, 1.4);
        this.rings.spawn(x2.center, GOLD, 9, 1.6);
      }
    if (b < 6.2 && t >= 6.2) this.hud.showWin(this.stats.kills, this.stats.hearts, this.stats.counters);
  }
  private lights(dt: number) {
    const n = QUALITY[this.quality].lights,
      c = this.cam.position,
      f = new THREE.Vector3(0, 0, -4).applyQuaternion(this.cam.quaternion).add(c);
    const near = [...this.world.lamps]
      .map((l) => ({ l, d: l.p.distanceToSquared(f) }))
      .sort((a, b) => a.d - b.d)
      .slice(0, n)
      .map((x) => x.l);
    // a lamp fades out before its slot is given to another one, so nothing pops
    for (let i = 0; i < n; i++) {
      const s = this.lampOn[i],
        L = this.lampPool[i];
      if (s.l && !near.includes(s.l)) {
        s.k = Math.max(0, s.k - dt * 5);
        if (s.k === 0) s.l = null;
      } else if (s.l) s.k = Math.min(1, s.k + dt * 3);
      if (!s.l) {
        const free = near.find((l) => !this.lampOn.some((o, j) => j < n && o.l === l));
        if (free) {
          s.l = free;
          s.k = 0;
          L.position.copy(free.p);
          L.color.copy(free.c);
          L.distance = free.r;
        }
      }
      L.intensity = s.l ? s.l.i * s.k * (1 + (s.l.flick ?? 0) * Math.sin(this.t * 11 + i * 3) * 0.6) : 0;
    }
    const on = this.mode === 'play' || this.mode === 'dead';
    this.orbL.position.copy(c).add(new THREE.Vector3(-0.7, -0.1, -0.9).applyQuaternion(this.cam.quaternion));
    this.orbL.intensity = on ? (5 + Math.sin(this.t * 12) * 0.5) * this.vm.orbSize : 0;
    this.flashL.intensity = damp(this.flashL.intensity, 0, 7, dt);
    const s = this.world.sun,
      g = 4,
      cx = Math.round((c.x + f.x * 0) / g) * g,
      cz = Math.round((c.z - 12) / g) * g,
      gy = this.world.ground(clamp(c.x, -20, 20), c.z);
    s.target.position.set(cx, gy, cz);
    s.position.set(cx + 38, gy + 46, cz - 20);
    if (this.world === this.keep) s.position.set(cx + 10, gy + 60, cz + 16);
    if (this.world === this.crown) s.position.set(cx + 14, gy + 40, cz - 44);
    s.target.updateMatrixWorld();
  }
  private target(): THREE.Vector3 | null {
    if (this.world === this.vale) {
      if (this.quest === 'enter') return new THREE.Vector3(0, 0, GATE_Z);
      return this.vale.bells.find((b) => !b.rung)?.center ?? null;
    }
    const p = this.player.pos;
    if (this.world === this.crown) {
      if (this.quest === 'ascend') return new THREE.Vector3(0, C.top, p.z > C.gateZ + 2 ? C.gateZ : C.arenaZ);
      if (this.quest === 'braziers' || this.quest === 'altars')
        return this.coldBraziers().sort((a, b) => a.center.distanceTo(p) - b.center.distanceTo(p))[0]?.center ?? null;
      return this.quest === 'wyrm' ? (this.wyrm?.pos ?? null) : null;
    }
    const k = this.keep!;
    if (this.quest === 'wheels') {
      const w = k.wheels.filter((x) => !x.turned).sort((a, b) => a.center.distanceTo(p) - b.center.distanceTo(p))[0];
      return w?.center ?? null;
    }
    if (this.quest === 'chime') return k.chimes[1].center;
    if (this.quest === 'climb') return new THREE.Vector3(0, 0, p.z > K.gateZ + 2 ? K.gateZ : K.choirZ);
    if (this.quest === 'seals') return k.seals.find((s) => s.alive)?.center ?? null;
    if (this.quest === 'abbot') return this.abbot?.pos ?? null;
    return k.lastBell.center;
  }
  /** Closest thing that a running side quest needs, or the person who waits for it. */
  private sideTarget(): THREE.Vector3 | null {
    const p = this.player.pos,
      list: THREE.Vector3[] = [];
    for (const s of SIDES) {
      const d = SIDE[s];
      if (this.side[s] !== 1 || d.area !== this.areaOf(this.world)) continue;
      if (this.ready(s)) list.push(...this.world.folk.filter((f) => f.id === d.giver).map((f) => f.p));
      else if (d.token === 'foe')
        list.push(...this.enemies.filter((e) => e.alive && e.id >= 0 && this.world.spawns[e.id].elite).map((e) => e.pos));
      else list.push(...this.world.tokens.filter((k) => k.kind === d.token && !k.done).map((k) => k.p));
    }
    return list.sort((a, b) => a.distanceToSquared(p) - b.distanceToSquared(p))[0] ?? null;
  }
  private bearing(t: THREE.Vector3 | null) {
    if (!t) return null;
    const P = this.player,
      dx = t.x - P.pos.x,
      dz = t.z - P.pos.z;
    return Math.atan2(dx * Math.cos(P.yaw) - dz * Math.sin(P.yaw), -dx * Math.sin(P.yaw) - dz * Math.cos(P.yaw));
  }
  private hudTick(dt: number) {
    const P = this.player;
    this.hud.health(P.hp, P.max);
    this.hud.frame(
      dt,
      P.stam,
      P.cd,
      this.bearing(this.target()),
      this.bearing(this.sideTarget()),
      this.mode === 'play' && !!this.aimTarget(),
    );
    const a = this.foe;
    if (a && BEFORE[this.quest]) this.hud.bossBar(a.intro < 1.6, clamp(a.hp / a.max), a.ward);
  }
  private render(dt: number) {
    const u = this.post.final.uniforms,
      P = this.player;
    u.uHurt.value = Math.max(
      this.hurtK * 0.6,
      P.alive && P.hp <= 2 && this.mode === 'play' ? 0.22 + Math.sin(this.t * 4) * 0.08 : 0,
      P.alive ? 0 : 0.6,
    );
    if (this.mode !== 'ending') this.white = damp(this.white, this.whiteTo, this.whiteTo ? 2.2 : 1.6, dt);
    u.uWhite.value = this.white;
    u.uBlack.value = this.black;
    u.uDash.value = damp(u.uDash.value, P.dash > 0 ? 1 : 0, 14, dt);
    u.uTime.value = this.t % 10;
    this.cam.updateMatrixWorld();
    this.r.info.reset();
    if (this.keep && this.world === this.keep) this.keep.renderReflection(this.r, this.cam, QUALITY[this.quality].refl);
    this.post.render(
      this.world.scene,
      this.cam,
      this.mode === 'play' || this.mode === 'pause' ? this.vm.scene : null,
      this.vm.cam,
    );
  }
  // ---------------------------------------------------------------- gamepad
  /** Hints and the cursor follow the device that was used last. */
  private usePad(on: boolean) {
    if (on === onPad()) return;
    setPad(on);
    document.body.classList.toggle('pad', on);
    this.hud.texts();
    if (!on) this.hud.blurFocus();
  }
  private padTick(dt: number) {
    const g = this.pads;
    g.poll();
    if (g.lost) {
      g.lost = false;
      if (onPad() && this.mode === 'play') this.pause();
    }
    if (g.active) {
      if (!onPad()) {
        this.usePad(true);
        this.hud.toast(T().padOn);
      }
      if (g.anyPressed) this.audio.start();
    }
    if (!onPad()) return;
    if (this.mode === 'play' && !this.panel) {
      if (this.pending) return;
      if (g.hit('start')) return this.pause();
      if (this.talk) {
        if (g.hit('a') || g.hit('y') || g.hit('x') || g.hit('b')) this.nextLine();
        return;
      }
      // the view slows down over a target, a stick is less precise than a mouse
      const slow = this.aimTarget() ? 0.55 : 1,
        curve = (v: number) => v * Math.abs(v);
      this.mdx += (curve(g.look.x) * 3.1 * slow * dt) / 0.0021;
      this.mdy += (curve(g.look.y) * 2.1 * slow * dt) / 0.0021;
      if (g.hit('rt') || g.hit('x') || g.hit('rb')) this.buffer = 0.28;
      if (g.hit('lt') || g.hit('lb')) this.castFire();
      if (g.hit('a') || g.hit('b')) this.dash();
      if (g.hit('y')) this.useNear();
      if (g.hit('up')) this.openPanel('ups');
      if (g.hit('right')) this.openPanel('gear');
      if (g.held('back') !== this.guideOn) {
        this.guideOn = g.held('back');
        this.hud.showGuide(this.guideOn);
      }
      return;
    }
    if (this.mode === 'dead') {
      if (g.hit('a') && this.deadT > 1.2) this.respawn();
      return;
    }
    const step = g.step();
    if (step) this.hud.moveFocus(step[0], step[1]);
    const act = this.hud.focused();
    if (g.hit('a')) {
      if (act) this.act(act);
      else if (this.mode === 'ending') this.act('plus');
      else if (!this.panel) this.begin();
    } else if (g.hit('b') || g.hit('start')) {
      if (this.panel) this.openPanel(null);
      else if (this.mode === 'pause') this.begin();
      else if (this.mode === 'ending' && this.endT > 5) this.toTitle();
    }
  }
  /** Lowers the render resolution when the machine cannot keep up, and restores it when it can. */
  adapt(ms: number) {
    this.ft = lerp(this.ft, Math.min(ms, 100), 0.05);
    if (++this.ftN < 90) return;
    this.ftN = 0;
    const s =
      this.ft > 21
        ? Math.max(0.55, this.scale - 0.12)
        : this.ft < 13.5 && this.scale < 1
          ? Math.min(1, this.scale + 0.06)
          : this.scale;
    if (s !== this.scale) {
      this.scale = s;
      this.resize();
    }
  }
}
