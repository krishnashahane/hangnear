import { after } from "next/server";
import { getViewer } from "@/lib/auth";
import { address, allow } from "@/lib/limit";
import { learnNear, learnWonders, placesAround } from "@/lib/outside";
import { currentArea } from "@/lib/world";

/** Famous places around the chosen spot, looked up the first time anyone goes there. */
export async function GET() {
  const headers = { "Cache-Control": "private, no-store" };
  const me = await getViewer();
  // Guests share what is already known; only so many new spots an hour can be looked up from one connection.
  if (!(me ? await allow("look", me.id, 30, 60) : await allow("look-guest", await address(), 20, 60) && await allow("look-guest-hour", await address(), 120, 3600))) return Response.json({ error: "That's a lot at once. Please wait a little." }, { status: 429, headers });
  const area = await currentArea();
  after(learnWonders);
  // Each new area takes room in our store, so guests together can only open up so many a day. Known areas always work.
  if (me || await allow("learn-guest", "all", 400, 86_400)) await learnNear(area);
  return Response.json({ id: area.id, places: (await placesAround(area)).places }, { headers });
}
