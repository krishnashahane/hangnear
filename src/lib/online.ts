import { unstable_isUnrecognizedActionError as outOfDate, unstable_rethrow } from "next/navigation";
import type { Result } from "./types";

const lost = (e: unknown): Result => {
  unstable_rethrow(e); // moving to another page also arrives here, and must go through
  return outOfDate(e)
    ? { ok: false, stale: true, error: "hangnear was just updated. Reload the page and try again." }
    : { ok: false, error: "That didn't go through. Check your connection and try again." };
};

/** Runs a change on the server. A lost connection becomes a short message, never a broken page. */
export const attempt = (change: Promise<Result>): Promise<Result> => change.catch(lost);

/** The same, for forms. */
export const steady = (action: (last: Result | null, form: FormData) => Promise<Result>) =>
  (last: Result | null, form: FormData) => action(last, form).catch(lost);
