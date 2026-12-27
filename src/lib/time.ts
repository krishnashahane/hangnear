const DAY = 86_400_000;
/** Turns words into the reader's language. Left out, they stay English. */
type Say = (text: string, ...bits: (string | number)[]) => string;
const plain: Say = (text, ...bits) => text.replace(/\{(\d)\}/g, (_, i: string) => String(bits[+i] ?? ""));
const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

const formats = new Map<string, Intl.DateTimeFormat>();
function format(tz: string) {
  let f = formats.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" });
    formats.set(tz, f);
  }
  return f;
}
export const isZone = (tz: unknown): tz is string => { try { return typeof tz === "string" && !!format(tz); } catch { return false; } };

/** Moves a moment so that its UTC fields read as the wall clock in that time zone. */
function wall(d: Date | string | number, tz: string) {
  const p: Record<string, string> = {};
  for (const x of format(tz).formatToParts(new Date(d))) p[x.type] = x.value;
  return new Date(Date.UTC(+p.year!, +p.month! - 1, +p.day!, +p.hour!, +p.minute!, +p.second!));
}
const noon = (day: string) => new Date(`${day}T12:00:00Z`);

export const dayOf = (d: Date | string | number, tz: string) => wall(d, tz).toISOString().slice(0, 10);
export const isDay = (s: unknown): s is string => typeof s === "string" && /^\d{4}-\d\d-\d\d$/.test(s) && !isNaN(noon(s).getTime()) && noon(s).toISOString().startsWith(s);
export const addDays = (day: string, n: number) => new Date(noon(day).getTime() + n * DAY).toISOString().slice(0, 10);
export const daysBetween = (a: string, b: string) => Math.round((noon(b).getTime() - noon(a).getTime()) / DAY);
export const weekday = (day: string) => noon(day).getUTCDay();
export const weekdayShort = (day: string, t = plain) => t(WEEKDAYS[weekday(day)]!.slice(0, 3));
export const dayNumber = (day: string) => noon(day).getUTCDate();
export const monthYear = (day: string, t = plain) => `${t(MONTHS[noon(day).getUTCMonth()]!)} ${noon(day).getUTCFullYear()}`;
export const weekOf = (day: string) => {
  const monday = addDays(day, -((weekday(day) + 6) % 7));
  return Array.from({ length: 7 }, (_, i) => addDays(monday, i));
};
export const longDay = (day: string, t = plain) => t("{0}, {1} {2}", t(WEEKDAYS[weekday(day)]!), dayNumber(day), t(MONTHS[noon(day).getUTCMonth()]!));

export function clock(d: string | Date, tz: string) {
  const s = wall(d, tz), h = s.getUTCHours(), m = s.getUTCMinutes();
  return `${h % 12 || 12}${m ? `:${String(m).padStart(2, "0")}` : ""} ${h < 12 ? "AM" : "PM"}`;
}

export const shortDay = (day: string, t = plain) => `${dayNumber(day)} ${t(MONTHS[noon(day).getUTCMonth()]!.slice(0, 3))}`;
export function relativeDay(day: string, today: string, t = plain) {
  const n = daysBetween(today, day);
  if (n === 0) return t("Today");
  if (n === 1) return t("Tomorrow");
  if (n > 1 && n < 7) return weekdayShort(day, t);
  return shortDay(day, t);
}

/** An event's times are always shown on the clock of the place it happens in. */
export type Timed = { startsAt: string; endsAt: string; tz: string };
export const startDay = (e: Timed) => dayOf(e.startsAt, e.tz);
export const startClock = (e: Timed) => clock(e.startsAt, e.tz);
export const when = (e: Timed, today: string, t = plain) => `${relativeDay(startDay(e), today, t)}, ${startClock(e)}`;

export function whenRange(e: Timed, today: string, t = plain) {
  const a = startDay(e), b = dayOf(e.endsAt, e.tz), end = clock(e.endsAt, e.tz);
  return a === b || (daysBetween(a, b) === 1 && wall(e.endsAt, e.tz).getUTCHours() < 6)
    ? `${relativeDay(a, today, t)}, ${startClock(e)} – ${end}`
    : `${relativeDay(a, today, t)}, ${startClock(e)} – ${relativeDay(b, today, t)}, ${end}`;
}

/** A moment as that place's own clock shows it, with its distance from UTC: 2026-12-28T18:00:00+05:30. */
export function offsetTime(iso: string, tz: string) {
  const local = toLocal(iso, tz), mins = Math.round((Date.parse(`${local}:00Z`) - Math.floor(Date.parse(iso) / 60_000) * 60_000) / 60_000), two = (n: number) => String(n).padStart(2, "0");
  return `${local}:00${mins < 0 ? "-" : "+"}${two(Math.floor(Math.abs(mins) / 60))}:${two(Math.abs(mins) % 60)}`;
}

/** Reads what a datetime-local box holds as that place's time. In the hour a clock change skips, moves on past it. */
export function fromLocal(s: string, tz: string) {
  const target = /^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(s) ? Date.parse(`${s}:00Z`) : NaN;
  if (isNaN(target)) return new Date(NaN);
  const offset = (t: number) => wall(t, tz).getTime() - t;
  const first = target - offset(target - DAY), second = target - offset(target + DAY);
  for (const t of [first, second]) if (wall(t, tz).getTime() === target) return new Date(t);
  return new Date(first);
}
export const toLocal = (d: string | Date, tz: string) => wall(d, tz).toISOString().slice(0, 16);
/** Adds hours to a datetime-local value as written on the clock. */
export const shiftLocal = (s: string, ms: number) => new Date(Date.parse(`${s}:00Z`) + ms).toISOString().slice(0, 16);

export type Repeat = { every: "week" | "fortnight" | "month"; times: number };
/** The clock times of a repeating event, the first included. A month without that date (31 June) is left out. */
export function repeats(startsAt: string, endsAt: string, r: Repeat | null): { startsAt: string; endsAt: string }[] {
  const long = Date.parse(`${endsAt}:00Z`) - Date.parse(`${startsAt}:00Z`);
  const out: { startsAt: string; endsAt: string }[] = [];
  for (let i = 0; out.length < (r?.times ?? 1) && i < 24; i++) {
    let at = startsAt;
    if (r?.every === "month") {
      const d = new Date(`${startsAt}:00Z`), date = d.getUTCDate();
      d.setUTCMonth(d.getUTCMonth() + i, date);
      if (d.getUTCDate() !== date) continue;
      at = d.toISOString().slice(0, 16);
    } else if (r) at = shiftLocal(startsAt, i * (r.every === "week" ? 7 : 14) * DAY);
    out.push({ startsAt: at, endsAt: shiftLocal(at, long) });
  }
  return out;
}

/** True if the event is on at any point during that day. A late night ending before 6 AM belongs to the evening before. */
export function onDay(e: Timed, day: string) {
  const first = startDay(e);
  const last = dayOf(new Date(e.endsAt).getTime() - 6 * 3_600_000, e.tz);
  return day === first || (day > first && day <= last);
}
