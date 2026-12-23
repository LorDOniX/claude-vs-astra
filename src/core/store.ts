/** Settings and saved progress. Both live in localStorage; when that is blocked, the game still runs. */
import { type Charm, type Gear, isCharm, isSword, type Item, noGear } from '../game/gear';
import { noUps, PATHS, type Ups } from '../game/upgrades';

export type Difficulty = 'easy' | 'normal' | 'hard';
export type Area = 'vale' | 'keep' | 'crown';
export const AREAS: Area[] = ['vale', 'keep', 'crown'];

export interface Settings {
  /** Multiplier of the base mouse sensitivity. */
  sens: number;
  volume: number;
  music: number;
  difficulty: Difficulty;
  /** Vibrations of a gamepad. */
  rumble: boolean;
}
export interface Progress {
  v: 1;
  area: Area;
  quest: string;
  /** Position of the last checkpoint. */
  check: { x: number; z: number; yaw: number };
  bells: boolean[];
  wheels: boolean[];
  braziers: boolean[];
  /** Indexes of defeated enemies and collected hearts, per area. */
  fallen: Record<Area, number[]>;
  hearts: Record<Area, number[]>;
  stats: { kills: number; hearts: number; counters: number };
  light: number;
  ups: Ups;
  gear: Gear;
  /** Round of the journey: 0 for the first one, more after New journey plus. */
  plus: number;
  /** Side quests and people met, by name: 1 while a quest lasts, 2 when it is over. */
  side: Record<string, number>;
  /** Indexes of opened chests and finished quest things, per area. */
  opened: Record<Area, number[]>;
  tokens: Record<Area, number[]>;
}
export type BossId = 'abbot' | 'wyrm';
/** What stays after a journey ends: places that can be visited again, best times and the hero of the last journey. */
export interface Records {
  reached: (Area | BossId)[];
  times: Partial<Record<BossId, number>>;
  wins: number;
  last: { ups: Ups; light: number; gear: Gear; plus: number } | null;
}

export const DIFFICULTY: Record<Difficulty, { hp: number; pause: number; maxDmg: number; healOnKill: boolean }> = {
  easy: { hp: 0.7, pause: 1.45, maxDmg: 1, healOnKill: true },
  normal: { hp: 1, pause: 1, maxDmg: 9, healOnKill: true },
  hard: { hp: 1.3, pause: 0.7, maxDmg: 9, healOnKill: false },
};

const read = (key: string): unknown => {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null');
  } catch {
    return null;
  }
};
const write = (key: string, v: unknown) => {
  try {
    if (v === null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(v));
    return true;
  } catch {
    return false;
  }
};
const num = (v: unknown, min: number, max: number, def: number) =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : def;

export const emptyLists = (): Record<Area, number[]> => ({ vale: [], keep: [], crown: [] });

export function loadSettings(): Settings {
  const s = (read('wayfarer.settings') ?? {}) as Partial<Settings>;
  return {
    sens: num(s.sens, 0.2, 3, 1),
    volume: num(s.volume, 0, 1, 0.8),
    music: num(s.music, 0, 1, 0.5),
    difficulty: s.difficulty && s.difficulty in DIFFICULTY ? s.difficulty : 'normal',
    rumble: s.rumble !== false,
  };
}
export const saveSettings = (s: Settings) => write('wayfarer.settings', s);

const cleanUps = (u?: Partial<Ups>): Ups => {
  const ups = noUps();
  for (const k of PATHS) ups[k] = Math.floor(num(u?.[k], 0, 3, 0));
  return ups;
};
const cleanGear = (g?: Partial<Gear>): Gear => {
  const found = (Array.isArray(g?.found) ? g.found : []).filter((i): i is Item => isSword(i) || isCharm(i)),
    out: Gear = { ...noGear(), found: [...new Set<Item>(['dawn', ...found])] };
  if (g?.sword && isSword(g.sword) && out.found.includes(g.sword)) out.sword = g.sword;
  if (g?.charm && isCharm(g.charm) && out.found.includes(g.charm)) out.charm = g.charm as Charm;
  return out;
};
const cleanLists = (l?: Partial<Record<Area, number[]>>) => {
  const out = emptyLists();
  for (const a of AREAS) if (Array.isArray(l?.[a])) out[a] = l[a].filter(Number.isInteger);
  return out;
};
/** A journey at the beginning of an area; the rest of the fields is up to the caller. */
export const freshProgress = (): Progress => ({
  v: 1,
  area: 'vale',
  quest: 'bells',
  check: { x: 0, z: 2, yaw: 0 },
  bells: [],
  wheels: [],
  braziers: [],
  fallen: emptyLists(),
  hearts: emptyLists(),
  stats: { kills: 0, hearts: 0, counters: 0 },
  light: 0,
  ups: noUps(),
  gear: noGear(),
  plus: 0,
  side: {},
  opened: emptyLists(),
  tokens: emptyLists(),
});

const PLACES = ['vale', 'keep', 'abbot', 'crown', 'wyrm'] as const;
export function loadRecords(): Records {
  const r = (read('wayfarer.records') ?? {}) as Partial<Records>,
    l = r.last;
  return {
    reached: PLACES.filter((p) => Array.isArray(r.reached) && r.reached.includes(p)),
    times: {
      ...(r.times?.abbot ? { abbot: num(r.times.abbot, 1, 86400, 86400) } : {}),
      ...(r.times?.wyrm ? { wyrm: num(r.times.wyrm, 1, 86400, 86400) } : {}),
    },
    wins: Math.floor(num(r.wins, 0, 9999, 0)),
    last: l
      ? {
          ups: cleanUps(l.ups),
          light: num(l.light, 0, 9999, 0),
          gear: cleanGear(l.gear),
          plus: Math.floor(num(l.plus, 0, 99, 0)),
        }
      : null,
  };
}
export const saveRecords = (r: Records) => write('wayfarer.records', r);

export function loadProgress(): Progress | null {
  const p = read('wayfarer.save') as Progress | null;
  // anything that does not look like a save of this version is ignored rather than half loaded
  if (!p || p.v !== 1 || !AREAS.includes(p.area) || typeof p.quest !== 'string') return null;
  if (!p.check || ![p.check.x, p.check.z, p.check.yaw].every(Number.isFinite)) return null;
  if (!Array.isArray(p.bells) || !Array.isArray(p.wheels) || !Array.isArray(p.braziers) || !p.stats) return null;
  for (const a of AREAS) if (!Array.isArray(p.fallen?.[a]) || !Array.isArray(p.hearts?.[a])) return null;
  p.light = num(p.light, 0, 9999, 0);
  p.ups = cleanUps(p.ups);
  // saves from before the villagers and the gear lack these fields
  p.gear = cleanGear(p.gear);
  p.plus = Math.floor(num(p.plus, 0, 99, 0));
  p.side = p.side && typeof p.side === 'object' ? p.side : {};
  p.opened = cleanLists(p.opened);
  p.tokens = cleanLists(p.tokens);
  return p;
}
export const saveProgress = (p: Progress | null) => write('wayfarer.save', p);
