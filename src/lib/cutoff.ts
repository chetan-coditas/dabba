/**
 * Skip/pause/reroute cutoff window — see docs/plan.md Phase 2 and
 * requirements-brief.md open question #1 ("what counts as 'in time'?").
 * The client never confirmed a real value, so this is a NOT FINAL
 * placeholder (6pm the evening before, IST — Dabba operates in India). All
 * cutoff math is isolated here so the real value can be dropped in later
 * without touching the callers.
 */
const CUTOFF_HOUR_IST = 18; // 6pm
const IST_OFFSET_MINUTES = 330; // UTC+5:30, fixed — India has no DST

/**
 * The instant (UTC) after which `date`'s order can no longer be
 * skipped/rerouted, or a subscription paused effective `date`: 6pm IST on
 * the calendar day before `date`. `date` is a UTC-midnight marker, per the
 * convention in src/lib/dates.ts.
 */
function cutoffInstantFor(date: Date): Date {
  const dayBefore = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate() - 1);
  const cutoffUtcMinutesAfterMidnight = CUTOFF_HOUR_IST * 60 - IST_OFFSET_MINUTES;
  return new Date(dayBefore + cutoffUtcMinutesAfterMidnight * 60 * 1000);
}

/** Whether a skip/reroute/pause request for `date` can still be made (or
 * undone) at `now`. Also false for today or any past date, since the
 * cutoff for those has necessarily already passed. */
export function canModifyOrderForDate(date: Date, now: Date = new Date()): boolean {
  return now.getTime() < cutoffInstantFor(date).getTime();
}

export class CutoffPassedError extends Error {
  constructor(date: Date) {
    super(
      `Too late to change the order for ${date.toISOString().slice(0, 10)} — ` +
        "the cutoff (6pm the evening before, not yet finalized — see open question #1) has passed",
    );
    this.name = "CutoffPassedError";
  }
}

export function assertBeforeCutoff(date: Date, now: Date = new Date()): void {
  if (!canModifyOrderForDate(date, now)) {
    throw new CutoffPassedError(date);
  }
}
