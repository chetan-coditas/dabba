/** Truncates "now" to UTC midnight — the consistent key used throughout
 * for DailyOrder.date, so repeated calls on the same calendar day always
 * produce the exact same Date value for matching/uniqueness. */
export function todayUTC(): Date {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
}

/** `date` plus `days` calendar days, at UTC midnight. */
export function addDaysUTC(date: Date, days: number): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate() + days));
}

/** Monday of the week containing `date`, at UTC midnight — matches
 * CookPayout.weekStartDate's convention. */
export function startOfWeekUTC(date: Date): Date {
  const day = date.getUTCDay(); // 0 = Sunday ... 6 = Saturday
  const diffToMonday = day === 0 ? -6 : 1 - day;
  const monday = new Date(date);
  monday.setUTCDate(date.getUTCDate() + diffToMonday);
  return new Date(Date.UTC(monday.getUTCFullYear(), monday.getUTCMonth(), monday.getUTCDate()));
}
