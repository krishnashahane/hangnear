import { z } from "zod";
import { CATEGORIES, REPORT_REASONS } from "./catalog";
import { fromLocal } from "./time";
import type { CategoryId } from "./types";
import { badWord } from "./words";
import { REACTIONS } from "./reactions";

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
  .refine((s) => !isNaN(fromLocal(s, "UTC").getTime()), "Choose a date and time");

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
  placeId: z.string().max(60).nullable(),
  venue: line("Venue", 2, 80),
  address: line("Address", 4, 160),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  startsAt: localTime,
  endsAt: localTime,
  price: z.number("Enter a price").int("Use a whole number").min(0).max(100_000_000, "That price is too high"),
  link,
  photoId: z.uuid("Add a photo"),
  ticketed: z.boolean().default(false),
  spots: z.number("Use a whole number").int("Use a whole number").min(1, "At least 1 person has to be able to come").max(100_000, "That's more than we can handle").nullable(),
  audience: z.enum(["all", "women", "students"]).optional(),
  repeat: z.object({ every: z.enum(["week", "fortnight", "month"]), times: z.number().int().min(2).max(12) }).nullable(),
}).refine((v) => v.endsAt > v.startsAt, { path: ["endsAt"], message: "The end must be after the start" });
export type EventInput = z.infer<typeof eventInput>;

/** Checked once the place is known, because only then is it clear which moment "7 PM" means. */
export function timeProblem(start: Date, end: Date, now = Date.now()): { field: "startsAt" | "endsAt"; error: string } | null {
  const a = start.getTime(), b = end.getTime();
  if (!(a >= now)) return { field: "startsAt", error: "Choose a start time in the future" };
  if (a > now + 366 * 86_400_000) return { field: "startsAt", error: "Events can be posted up to a year ahead" };
  if (!(b > a)) return { field: "endsAt", error: "The end must be after the start" };
  if (b - a > 31 * 86_400_000) return { field: "endsAt", error: "Events can last up to 31 days" };
  return null;
}

export const ratingInput = z.object({ eventId: id, stars: z.number().int().min(1, "Choose 1 to 5 stars").max(5), body: z.string().trim().max(300, "That's too long").refine((t) => !HIDDEN.test(t.replace(/\r\n/g, "\n")), "That has characters that can't be used") });
export const reactInput = z.object({ id, emoji: z.enum(REACTIONS).nullable() });
/** The id is chosen by the sender's browser, so trying again never posts a message twice. */
export const chatInput = z.object({ id, eventId: id, replyTo: id.nullable(), body: z.string().trim().min(1, "Write something first").max(1000, "That message is too long").refine((s) => !HIDDEN.test(s.replace(/\r\n/g, "\n")), "That has characters that can't be used") });
export const pollInput = z.object({ title: line("Name", 2, 80), events: z.array(id).min(2, "Pick at least 2 events").max(8, "Pick up to 8 events") });
/** An evening on the clock where it happens. */
export const planTime = localTime;
export const planInput = z.object({
  title: line("Name", 2, 80), when: planTime, crewId: id.nullable(), friends: z.array(z.string().regex(/^[\w-]{1,64}$/)).max(30, "Pick up to 30 friends"),
  goal: z.number().int().min(2).max(20),
  options: z.array(z.union([z.object({ eventId: id }), z.object({ placeId: z.string().min(1).max(60) })])).min(2, "Pick 2 or 3 options").max(3, "Pick 2 or 3 options"),
});
export const crewInput = z.object({ id: id.nullable(), name: line("Name", 2, 40), every: z.enum(["week", "fortnight", "month"]).nullable() });
export const safeInput = z.object({ friendId: z.string().regex(/^[\w-]{1,64}$/, "Pick a friend"), what: line("Where you're going", 2, 80), dueAt: z.iso.datetime("Choose a date and time") });
export const splitInput = z.object({
  what: line("What it was for", 2, 80), total: z.number("Enter an amount").int().min(100, "Enter an amount").max(50_000_000, "That's too much"), withMe: z.boolean(),
  upi: z.string().trim().max(100).regex(/^[a-z0-9._-]{2,64}@[a-z][a-z0-9]{1,31}$/i, "Enter a UPI ID, such as name@bank"),
  friends: z.array(z.string().regex(/^[\w-]{1,64}$/)).min(1, "Pick at least one friend").max(20, "Pick up to 20 friends"),
});
export const checkInput = z.object({ kind: z.enum(["host", "place", "women", "students"]), placeId: z.string().max(60).default(""), note: z.string().trim().max(500, "That's too long").refine((t) => !HIDDEN.test(t.replace(/\r\n/g, "\n")), "That has characters that can't be used").superRefine(decent) });
export const noteInput = line("Message", 2, 300);
export const reportInput = z.object({ eventId: id, reason: z.enum(REPORT_REASONS), details: z.string().trim().max(500) });

/** Only paths on this site, so a sign-in link can never send someone elsewhere. */
export function safeNext(v: unknown): string {
  if (typeof v !== "string" || !/^\/(?![/\\])[\w\-/?=&.%]*$/.test(v)) return "/calendar";
  return v;
}

export const firstIssue = (e: z.ZodError) => ({ ok: false as const, error: e.issues[0]?.message ?? "Check the form", field: String(e.issues[0]?.path[0] ?? "") });
