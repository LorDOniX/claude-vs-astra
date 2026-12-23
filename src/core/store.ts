/** Settings and saved progress. Both live in localStorage; when that is blocked, the game still runs. */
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
  };
}
export const saveSettings = (s: Settings) => write('wayfarer.settings', s);

export function loadProgress(): Progress | null {
  const p = read('wayfarer.save') as Progress | null;
  // anything that does not look like a save of this version is ignored rather than half loaded
  if (!p || p.v !== 1 || !AREAS.includes(p.area) || typeof p.quest !== 'string') return null;
  if (!p.check || ![p.check.x, p.check.z, p.check.yaw].every(Number.isFinite)) return null;
  if (!Array.isArray(p.bells) || !Array.isArray(p.wheels) || !Array.isArray(p.braziers) || !p.stats) return null;
  for (const a of AREAS) if (!Array.isArray(p.fallen?.[a]) || !Array.isArray(p.hearts?.[a])) return null;
  p.light = num(p.light, 0, 9999, 0);
  const ups = noUps();
  for (const k of PATHS) ups[k] = Math.floor(num(p.ups?.[k], 0, 3, 0));
  p.ups = ups;
  return p;
}
export const saveProgress = (p: Progress | null) => write('wayfarer.save', p);
