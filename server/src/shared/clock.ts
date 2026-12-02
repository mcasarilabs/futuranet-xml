/** Source of "now" for all domain, application and job code (CLAUDE.md §4.10). */
export interface Clock {
  now(): Date;
}

/** The only production place allowed to read the wall clock. */
export const systemClock: Clock = { now: () => new Date() };
