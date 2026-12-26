import { getViewer } from "@/lib/auth";
import { allow } from "@/lib/limit";
import { learnNear, placesAround } from "@/lib/outside";
import { currentArea } from "@/lib/world";

/** Famous places around the chosen spot, looked up the first time anyone goes there. */
export async function GET() {
  const headers = { "Cache-Control": "private, no-store" };
  const me = await getViewer();
  if (!me) return Response.json({ error: "Please sign in first." }, { status: 401, headers });
  if (!(await allow("look", me.id, 30, 60))) return Response.json({ error: "That's a lot at once. Please wait a little." }, { status: 429, headers });
  const area = await currentArea();
  await learnNear(area);
  return Response.json({ id: area.id, places: (await placesAround(area)).places }, { headers });
}
