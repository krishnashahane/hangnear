import { getViewer } from "@/lib/auth";
import { SITE } from "@/lib/env";
import { allow } from "@/lib/limit";
import { MAX_BYTES } from "@/lib/photos";
import { readPoster } from "@/lib/poster";
import { readWords } from "@/lib/read-poster";
import { dayOf } from "@/lib/time";
import { badWord } from "@/lib/words";
import { currentArea } from "@/lib/world";

export const maxDuration = 60;
const no = (error: string, status: number) => Response.json({ error }, { status, headers: { "Cache-Control": "no-store" } });

/** Reads a poster and answers with a draft. Nothing is saved. */
export async function POST(request: Request) {
  if (request.headers.get("origin") !== new URL(SITE).origin) return no("Not allowed", 403);
  const me = await getViewer();
  if (!me) return no("Please sign in first.", 401);
  if (Number(request.headers.get("content-length") ?? Infinity) > MAX_BYTES) return no("That photo is too large.", 413);
  if (!(await allow("poster", me.id, 15, 86_400)) || !(await allow("poster-all", "all", 300, 86_400))) return no("That's a lot of posters for one day. Fill in the form yourself, or try again tomorrow.", 429);
  const input = Buffer.from(await request.arrayBuffer());
  if (!input.length || input.length > MAX_BYTES) return no("That photo didn't arrive. Please try again.", 400);
  let lines;
  try { lines = await readWords(input); } catch (e) { console.error("poster not read", e instanceof Error ? e.message.slice(0, 80) : "unknown"); return no("We couldn't read that poster. Fill in the form yourself.", 422); }
  if (!lines) return no("Too many posters are being read right now. Try again in a minute.", 503);
  const area = await currentArea();
  const draft = readPoster(lines.filter((l) => !badWord(l.text)), dayOf(Date.now(), area.tz), area.cc === "US"); // a misread word must never lock anyone's account
  return Object.keys(draft).length ? Response.json({ draft }, { headers: { "Cache-Control": "no-store" } }) : no("We couldn't read that poster. Fill in the form yourself.", 422);
}
