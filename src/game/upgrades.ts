/** The three paths the wayfarer can strengthen with the light of defeated foes. */
export const PATHS = ['sword', 'fire', 'dash'] as const;
export type Path = (typeof PATHS)[number];
export type Ups = Record<Path, number>;
export const COST = [5, 8, 12];
export const noUps = (): Ups => ({ sword: 0, fire: 0, dash: 0 });

/** Numbers the combat reads; every bonus of the upgrades is decided here. */
export const power = (u: Ups) => ({
  finisher: u.sword >= 1 ? 3 : 2,
  reach: u.sword >= 2 ? 3.6 : 2.9,
  /** Lowest cosine between the view and a foe that a cut still reaches. */
  arc: u.sword >= 2 ? 0.25 : 0.42,
  wave: u.sword >= 3,
  fireCd: u.fire >= 1 ? 0.62 : 0.95,
  fireDmg: u.fire >= 2 ? 3 : 2,
  blast: u.fire >= 3 ? 3.4 : 0,
  dashCost: u.dash >= 1 ? 0.21 : 0.32,
  dashInv: u.dash >= 2 ? 0.52 : 0.36,
  dashSpeed: u.dash >= 2 ? 24 : 19,
  scorch: u.dash >= 3,
});
/** Price of the next level, or null when the path is complete. */
export const price = (u: Ups, p: Path): number | null => COST[u[p]] ?? null;
export const canBuy = (u: Ups, light: number) => PATHS.some((p) => (price(u, p) ?? Infinity) <= light);
