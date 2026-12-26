import { z } from "zod";
import { CATEGORIES, CITIES, cityById, REPORT_REASONS } from "./catalog";
import { km } from "./geo";
import { fromLocal } from "./time";
import type { CategoryId, CityId } from "./types";
import { badWord } from "./words";

/* Control characters and invisible direction-changing marks can disguise text, so they are refused. */
const HIDDEN = /[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u200b\u200e\u200f\u202a-\u202e\u2060-\u2069\ufeff]/;
export const notAllowed = (s: string) => { const w = badWord(s); return w && `“${w.slice(0, 30)}” isn't allowed on hangnear. Please change it.`; };
const decent = (s: string, c: z.RefinementCtx) => { const message = notAllowed(s); if (message) c.addIssue({ code: "custom", message }); };
const line = (label: string, min: number, max: number) => z.string().trim()
  .min(min, min === 1 ? `${label} is needed` : `${label} needs at least ${min} characters`).max(max, `${label} is too long`)
  .refine((s) => !HIDDEN.test(s) && !s.includes("\n"), `${label} has characters that can't be used`).superRefine(decent);

export const id = z.uuid();
export const nameField = line("Name", 2, 40);
export const emailField = z.string().trim().toLowerCase().max(200).pipe(z.email("Enter a valid email address"));
export const passwordField = z.string().min(10, "Use at least 10 characters").max(128, "Use 128 characters or fewer");

const COMMON = ["password", "1234567890", "qwertyuiop", "hangnear", "iloveyou", "0987654321", "1111111111"];
export const newPassword = passwordField.refine((p) => {
  const s = p.toLowerCase();
  return new Set(s).size >= 5 && !COMMON.some((c) => s === c || (s.includes(c) && s.length - c.length < 4));
}, "That password is too easy to guess");

export const signUpInput = z.object({ name: nameField, email: emailField, password: newPassword });
export const signInInput = z.object({ email: emailField, password: z.string().min(1, "Enter your password").max(128) });

const localTime = z.string().regex(/^\d{4}-\d\d-\d\dT\d\d:\d\d$/, "Choose a date and time")
  .refine((s) => !isNaN(fromLocal(s).getTime()), "Choose a date and time");

const link = z.string().trim().max(300, "Link is too long").refine((s) => {
  if (!s) return true;
  try {
    const u = new URL(s);
    return u.protocol === "https:" && !u.username && !u.password && u.hostname.includes(".");
  } catch { return false; }
}, "Use a full link that starts with https://").superRefine(decent);

export const eventInput = z.object({
  title: line("Title", 4, 80),
  category: z.enum(CATEGORIES.map((c) => c.id) as [CategoryId, ...CategoryId[]], "Choose a category"),
  details: z.string().trim().min(20, "Tell people a little more (20 characters or longer)").max(2000, "Details are too long")
    .refine((s) => !HIDDEN.test(s.replace(/\r\n/g, "\n")), "Details have characters that can't be used").superRefine(decent),
  city: z.enum(CITIES.map((c) => c.id) as [CityId, ...CityId[]]),
  placeId: z.string().max(60).nullable(),
  venue: line("Venue", 2, 80),
  address: line("Address", 4, 160),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  startsAt: localTime,
  endsAt: localTime,
  price: z.number("Enter a price in rupees").int("Use whole rupees").min(0).max(100_000, "That price is too high"),
  link,
  photoId: z.uuid("Add a photo"),
}).superRefine((v, c) => {
  const bad = (path: string, message: string) => c.addIssue({ code: "custom", path: [path], message });
  const a = fromLocal(v.startsAt).getTime(), b = fromLocal(v.endsAt).getTime(), now = Date.now();
  if (a < now) bad("startsAt", "Choose a start time in the future");
  if (a > now + 366 * 86_400_000) bad("startsAt", "Events can be posted up to a year ahead");
  if (b <= a) bad("endsAt", "The end must be after the start");
  if (b - a > 31 * 86_400_000) bad("endsAt", "Events can last up to 31 days");
  if (km(v, cityById(v.city)!) > 80) bad("lat", "That spot is too far from the city");
});
export type EventInput = z.infer<typeof eventInput>;

export const reportInput = z.object({ eventId: id, reason: z.enum(REPORT_REASONS), details: z.string().trim().max(500) });

/** Only paths on this site, so a sign-in link can never send someone elsewhere. */
export function safeNext(v: unknown): string {
  if (typeof v !== "string" || !/^\/(?![/\\])[\w\-/?=&.%]*$/.test(v)) return "/calendar";
  return v;
}

export const firstIssue = (e: z.ZodError) => ({ ok: false as const, error: e.issues[0]?.message ?? "Check the form", field: String(e.issues[0]?.path[0] ?? "") });
