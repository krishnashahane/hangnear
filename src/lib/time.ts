/** Every hangnear city is on India Standard Time, which has no daylight saving. */
const IST = 330 * 60_000;
const DAY = 86_400_000;
const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

const shifted = (d: Date | string | number) => new Date(new Date(d).getTime() + IST);
const noon = (day: string) => new Date(`${day}T12:00:00Z`);

export const dayOf = (d: Date | string | number) => shifted(d).toISOString().slice(0, 10);
export const isDay = (s: unknown): s is string => typeof s === "string" && /^\d{4}-\d\d-\d\d$/.test(s) && !isNaN(noon(s).getTime()) && noon(s).toISOString().startsWith(s);
export const addDays = (day: string, n: number) => new Date(noon(day).getTime() + n * DAY).toISOString().slice(0, 10);
export const daysBetween = (a: string, b: string) => Math.round((noon(b).getTime() - noon(a).getTime()) / DAY);
export const weekday = (day: string) => noon(day).getUTCDay();
export const weekdayShort = (day: string) => WEEKDAYS[weekday(day)]!.slice(0, 3);
export const dayNumber = (day: string) => noon(day).getUTCDate();
export const monthYear = (day: string) => `${MONTHS[noon(day).getUTCMonth()]} ${noon(day).getUTCFullYear()}`;
export const weekOf = (day: string) => {
  const monday = addDays(day, -((weekday(day) + 6) % 7));
  return Array.from({ length: 7 }, (_, i) => addDays(monday, i));
};
export const longDay = (day: string) => `${WEEKDAYS[weekday(day)]}, ${dayNumber(day)} ${MONTHS[noon(day).getUTCMonth()]}`;

export function clock(d: string | Date) {
  const s = shifted(d), h = s.getUTCHours(), m = s.getUTCMinutes();
  return `${h % 12 || 12}${m ? `:${String(m).padStart(2, "0")}` : ""} ${h < 12 ? "AM" : "PM"}`;
}

export function relativeDay(day: string, today: string) {
  const n = daysBetween(today, day);
  if (n === 0) return "Today";
  if (n === 1) return "Tomorrow";
  if (n > 1 && n < 7) return weekdayShort(day);
  return `${dayNumber(day)} ${MONTHS[noon(day).getUTCMonth()]!.slice(0, 3)}`;
}

export const when = (start: string, today: string) => `${relativeDay(dayOf(start), today)}, ${clock(start)}`;

export function whenRange(start: string, end: string, today: string) {
  const a = dayOf(start), b = dayOf(end);
  return a === b || (daysBetween(a, b) === 1 && shifted(end).getUTCHours() < 6)
    ? `${relativeDay(a, today)}, ${clock(start)} – ${clock(end)}`
    : `${relativeDay(a, today)}, ${clock(start)} – ${relativeDay(b, today)}, ${clock(end)}`;
}

/** Reads what a datetime-local box holds as Indian time. */
export const fromLocal = (s: string) => new Date(`${s}:00+05:30`);
export const toLocal = (d: string | Date) => shifted(d).toISOString().slice(0, 16);

/** True if the event is on at any point during that day. A late night ending before 6 AM belongs to the evening before. */
export function onDay(e: { startsAt: string; endsAt: string }, day: string) {
  const first = dayOf(e.startsAt);
  const last = dayOf(new Date(e.endsAt).getTime() - 6 * 3_600_000);
  return day === first || (day > first && day <= last);
}
