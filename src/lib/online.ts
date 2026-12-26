import { unstable_rethrow } from "next/navigation";
import type { Result } from "./types";

const offline = (e: unknown): Result => {
  unstable_rethrow(e); // moving to another page also arrives here, and must go through
  return { ok: false, error: "That didn't go through. Check your connection and try again." };
};

/** Runs a change on the server. A lost connection becomes a short message, never a broken page. */
export const attempt = (change: Promise<Result>): Promise<Result> => change.catch(offline);

/** The same, for forms. */
export const steady = (action: (last: Result | null, form: FormData) => Promise<Result>) =>
  (last: Result | null, form: FormData) => action(last, form).catch(offline);
