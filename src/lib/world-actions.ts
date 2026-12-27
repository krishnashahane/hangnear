"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { getViewer } from "./auth";
import { isPoint } from "./geo";
import { address, allow } from "./limit";
import { round, spotKey } from "./spot-key";
import type { Area, Point, Result } from "./types";
import { areaAt, areaFrom } from "./world";

const SLOW: Result = { ok: false, error: "That's a lot at once. Please wait a little." };

/** Moves the whole app to another town, street or spot. */
export async function goTo(to: string | (Point & { label?: string })): Promise<Result> {
  // Guests can look anywhere too. The choice is only a cookie on their own device.
  const me = await getViewer();
  if (!(await allow("go", me?.id ?? await address(), 60, 60))) return SLOW;
  const key = typeof to === "string" ? to : isPoint({ lat: to?.lat, lng: ((to?.lng + 540) % 360) - 180 }) ? spotKey(to, typeof to.label === "string" ? to.label.trim().slice(0, 80) : undefined) : "";
  if (!(await areaFrom(key))) return { ok: false, error: "We couldn't find that place." };
  (await cookies()).set("area", key, { path: "/", maxAge: 31_536_000, sameSite: "lax", httpOnly: true, secure: process.env.VERCEL === "1" });
  revalidatePath("/", "layout");
  return { ok: true };
}

/** The town, time zone and currency at a spot, for the posting form. */
export async function describeSpot(p: Point): Promise<Area | null> {
  const me = await getViewer();
  if (!me || !isPoint(p) || !(await allow("spot", me.id, 60, 60))) return null;
  return areaAt(round(p.lat), round(p.lng));
}
