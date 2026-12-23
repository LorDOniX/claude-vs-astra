/** The three paths the wayfarer can strengthen with the light of defeated foes. */
export const PATHS = ['sword', 'fire', 'dash'] as const;
export type Path = (typeof PATHS)[number];
export type Ups = Record<Path, number>;
export const COST = [5, 8, 12];
export const noUps = (): Ups => ({ sword: 0, fire: 0, dash: 0 });

/** Price of the next level, or null when the path is complete. */
export const price = (u: Ups, p: Path): number | null => COST[u[p]] ?? null;
export const canBuy = (u: Ups, light: number) => PATHS.some((p) => (price(u, p) ?? Infinity) <= light);
