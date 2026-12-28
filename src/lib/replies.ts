import type { Result } from "./types";

/* What actions say when they refuse. In one place, so each has one translation. */
export const no = (error: string, field?: string): Result => ({ ok: false, error, field });
export const SIGN_IN = no("Please sign in first.");
export const SLOW = no("That's a lot at once. Please wait a little.");
export const CONFIRM = no("Confirm your email first. You can get a new link in your account.");
export const EVENT_GONE = no("That event isn't available any more.");
export const NOT_FRIENDS = no("You can only ask friends.");
/** An account's id. Uuids are checked with `id` from ./validate. */
export const isId = (v: unknown): v is string => typeof v === "string" && /^[\w-]{1,64}$/.test(v);
export const isIds = (v: unknown, max: number): v is string[] => Array.isArray(v) && v.length <= max && v.every(isId);
