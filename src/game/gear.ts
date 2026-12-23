import type { Ups } from './upgrades';

/** Blades change the rhythm of the fight; one charm can be worn next to them. */
export const SWORDS = ['dawn', 'thorn', 'breaker', 'ember'] as const;
export const CHARMS = ['feather', 'bell', 'wind', 'coal'] as const;
export type Sword = (typeof SWORDS)[number];
export type Charm = (typeof CHARMS)[number];
export type Item = Sword | Charm;
export interface Gear {
  found: Item[];
  sword: Sword;
  charm: Charm | null;
}
export const noGear = (): Gear => ({ found: ['dawn'], sword: 'dawn', charm: null });
export const isSword = (i: string): i is Sword => (SWORDS as readonly string[]).includes(i);
export const isCharm = (i: string): i is Charm => (CHARMS as readonly string[]).includes(i);

/** Numbers the combat reads; every bonus of the upgrades and the gear is decided here. */
export function power(u: Ups, g: Gear) {
  const p = {
    /** Speed of the cuts; 1 is the first sword. */
    rate: 1,
    cut: 1,
    finisher: u.sword >= 1 ? 3 : 2,
    reach: u.sword >= 2 ? 3.6 : 2.9,
    /** Lowest cosine between the view and a foe that a cut still reaches. */
    arc: u.sword >= 2 ? 0.25 : 0.42,
    wave: u.sword >= 3,
    /** Every cut breaks a guard, not only the finishing one. */
    heavy: false,
    /** Share of the sunfire that a landed cut returns to the hand. */
    refund: 0,
    fireCd: u.fire >= 1 ? 0.62 : 0.95,
    fireDmg: u.fire >= 2 ? 3 : 2,
    blast: u.fire >= 3 ? 3.4 : 0,
    dashCost: u.dash >= 1 ? 0.21 : 0.32,
    dashInv: u.dash >= 2 ? 0.52 : 0.36,
    dashSpeed: u.dash >= 2 ? 24 : 19,
    scorch: u.dash >= 3,
    /** Extra time to counter a blow. */
    window: 0,
    counterHeal: false,
    breath: 0.36,
    rescue: false,
    harvest: false,
  };
  if (g.sword === 'thorn') {
    p.rate = 1.38;
    p.finisher -= 1;
    p.reach += 0.35;
    p.window += 0.03;
  }
  if (g.sword === 'breaker') {
    p.rate = 0.72;
    p.cut = 2;
    p.finisher += 1;
    p.heavy = true;
  }
  if (g.sword === 'ember') {
    p.refund = 0.34;
    p.reach -= 0.3;
  }
  if (g.charm === 'feather') p.rescue = true;
  if (g.charm === 'bell') {
    p.counterHeal = true;
    p.window += 0.06;
  }
  if (g.charm === 'wind') p.breath = 0.58;
  if (g.charm === 'coal') p.harvest = true;
  return p;
}
