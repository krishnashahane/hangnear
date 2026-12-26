import type { NextRequest } from "next/server";
import { getViewer } from "@/lib/auth";
import { allow } from "@/lib/limit";
import { findAddress } from "@/lib/outside";
import { currentArea, searchWorld } from "@/lib/world";

const answer = (body: object, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } });

/** ?q= finds countries, regions, cities and towns in our own list. With &street=1 it looks up an address instead. */
export async function GET(request: NextRequest) {
  const me = await getViewer();
  if (!me) return answer({ error: "Please sign in first." }, 401);
  const q = (request.nextUrl.searchParams.get("q") ?? "").slice(0, 120);
  if (request.nextUrl.searchParams.get("street") !== "1") {
    if (!(await allow("areas", me.id, 150, 60))) return answer({ error: "That's a lot at once. Please wait a little." }, 429);
    return answer({ areas: await searchWorld(q) });
  }
  if (!(await allow("streets", me.id, 15, 60))) return answer({ error: "That's a lot at once. Please wait a little." }, 429);
  const found = await findAddress(q, await currentArea());
  return found ? answer({ streets: found }) : answer({ error: "Street search is busy. Try again in a minute, or tap the spot on the map." }, 503);
}
