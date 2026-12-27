import type { NextRequest } from "next/server";
import { getViewer } from "@/lib/auth";
import { address, allow } from "@/lib/limit";
import { isPoint } from "@/lib/geo";
import { findAddress, findPin } from "@/lib/outside";
import { currentArea, searchWorld } from "@/lib/world";

const answer = (body: object, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } });

/** ?q= finds countries, regions, cities and towns in our own list. With &street=1 it looks up an address instead. ?pin=1 says where an event's venue and address are. */
export async function GET(request: NextRequest) {
  const me = await getViewer(), who = me?.id ?? await address();
  const ask = request.nextUrl.searchParams, q = (ask.get("q") ?? "").slice(0, 120);
  if (ask.get("pin") === "1") {
    if (!me) return answer({ error: "Please sign in first." }, 401); // only for posting
    if (!(await allow("pin", me.id, 30, 60))) return answer({ error: "That's a lot at once. Please wait a little." }, 429);
    const from = { lat: Number(ask.get("lat") || NaN), lng: Number(ask.get("lng") || NaN) };
    const pin = await findPin((ask.get("venue") ?? "").slice(0, 80), (ask.get("address") ?? "").slice(0, 160), isPoint(from) ? from : await currentArea());
    return pin ? answer({ pin: pin === "none" ? null : pin }) : answer({ error: "busy" }, 503);
  }
  if (ask.get("street") !== "1") {
    if (!(await allow("areas", who, 150, 60))) return answer({ error: "That's a lot at once. Please wait a little." }, 429);
    return answer({ areas: await searchWorld(q) });
  }
  if (!(await allow("streets", who, me ? 15 : 8, 60))) return answer({ error: "That's a lot at once. Please wait a little." }, 429);
  const found = await findAddress(q, await currentArea());
  return found ? answer({ streets: found }) : answer({ error: "Street search is busy. Try again in a minute, or tap the spot on the map." }, 503);
}
