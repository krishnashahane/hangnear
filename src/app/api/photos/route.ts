import { and, eq, isNull, lt, sql } from "drizzle-orm";
import { db } from "@/db";
import { events, memories, photos } from "@/db/schema";
import { getViewer } from "@/lib/auth";
import { SITE } from "@/lib/env";
import { allow } from "@/lib/limit";
import { clean, discard, MAX_BYTES, store } from "@/lib/photos";

const no = (error: string, status: number) => Response.json({ error }, { status });

export async function POST(request: Request) {
  if (request.headers.get("origin") !== new URL(SITE).origin) return no("Not allowed", 403);
  const me = await getViewer();
  if (!me) return no("Please sign in first.", 401);
  if (Number(request.headers.get("content-length") ?? Infinity) > MAX_BYTES) return no("That photo is too large.", 413);
  if (!(await allow("photo", me.id, 30, 86_400))) return no("That's a lot of photos for one day. Try again tomorrow.", 429);
  const input = Buffer.from(await request.arrayBuffer());
  if (!input.length) return no("That photo didn't arrive. Please try again.", 400);
  if (input.length > MAX_BYTES) return no("That photo is too large.", 413);

  let pic;
  try { pic = await clean(input); } catch { return no("Use a JPG, PNG or WebP photo at least 300 pixels wide.", 415); }
  const saved = await store(pic.large, pic.thumb);
  let row;
  try {
    [row] = await db.insert(photos).values({ ownerId: me.id, ...saved, color: pic.color }).returning({ id: photos.id });
  } catch (e) { await discard([saved]); throw e; }

  // Photos uploaded but never used on an event are cleared after a day.
  const stale = await db.delete(photos).where(and(eq(photos.ownerId, me.id), lt(photos.createdAt, sql`now() - interval '1 day'`),
    isNull(db.select({ id: events.id }).from(events).where(eq(events.photoId, photos.id)).limit(1)),
    isNull(db.select({ id: memories.id }).from(memories).where(eq(memories.photoId, photos.id)).limit(1)))).returning({ url: photos.url, thumbUrl: photos.thumbUrl });
  await discard(stale);
  return Response.json({ id: row!.id, url: saved.url, color: pic.color });
}
