import type { FolkId } from '../actors/folk';
import type { TokenKind } from '../world/finds';
import type { Area } from '../core/store';
import type { Item } from './gear';

/** Side quests. Their state is 0 before the talk, 1 while they last and 2 when they are over. */
export const SIDES = ['lamps', 'hammer', 'flowers', 'voices'] as const;
export type Side = (typeof SIDES)[number];
export interface SideDef {
  giver: FolkId;
  area: Area;
  need: number;
  /** What is counted; the hammer is taken from the marked foe instead. */
  token: TokenKind | 'foe';
  reward: Item | 'heart' | number;
  /** Ends by itself, without going back to the giver. */
  auto?: boolean;
}
export const SIDE: Record<Side, SideDef> = {
  lamps: { giver: 'tobias', area: 'vale', need: 4, token: 'lamp', reward: 6, auto: true },
  hammer: { giver: 'borek', area: 'vale', need: 1, token: 'foe', reward: 'heart' },
  flowers: { giver: 'marta', area: 'vale', need: 3, token: 'flower', reward: 'feather' },
  voices: { giver: 'lucie', area: 'keep', need: 3, token: 'voice', reward: 'bell' },
};
export const sideOf = (f: FolkId): Side | null => SIDES.find((s) => SIDE[s].giver === f) ?? null;
