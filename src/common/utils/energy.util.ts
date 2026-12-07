/**
 * Energy is logged once a day in the Morning Check-in (1-10) and stored on DailyLog.energy.
 * Dashboard, Reviews, AI Coach and the CEO Score all read that one value. When no DailyLog
 * exists for a day the energy is unknown (null), never a made-up number.
 */
export const ENERGY_MIN = 1;
export const ENERGY_MAX = 10;
/** Used only when a DailyLog must be created without an energy reading (matches the schema default). */
export const DEFAULT_ENERGY = 5;

/** Average energy of the logged days, rounded to 1 decimal; null when nothing was logged. */
export function averageEnergy(logs: { energy: number }[]): number | null {
  if (logs.length === 0) return null;
  const avg = logs.reduce((sum, l) => sum + l.energy, 0) / logs.length;
  return Math.round(avg * 10) / 10;
}
