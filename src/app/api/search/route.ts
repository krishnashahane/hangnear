import type { NextRequest } from "next/server";
import { getViewer } from "@/lib/auth";
import { eventsNamed, NEARBY_KM } from "@/lib/data";
import { km } from "@/lib/geo";
import { address, allow } from "@/lib/limit";
import { famousNamed, knownNamed } from "@/lib/outside";
import { PLACES } from "@/lib/places";
import { findEvents, findPlaces, understand } from "@/lib/search";
import { dayOf } from "@/lib/time";
import { currentArea } from "@/lib/world";

const answer = (body: object, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
const SLOW = { error: "That's a lot at once. Please wait a little." };

/** What fits further away than the area being explored. With &famous=1 it asks Wikipedia for places by that name instead. */
export async function GET(request: NextRequest) {
  const me = await getViewer(), who = me?.id ?? await address();
  const q = (request.nextUrl.searchParams.get("q") ?? "").slice(0, 80), f = understand(q);
  if (!f.words.length) return answer({ events: [], places: [] });
  const area = await currentArea();
  if (request.nextUrl.searchParams.get("famous") === "1") {
    if (!(await allow("famous", who, me ? 15 : 8, 60))) return answer(SLOW, 429);
    const places = await famousNamed(q);
    return places ? answer({ events: [], places }) : answer({ error: "This search is busy. Try again in a minute." }, 503);
  }
  if (!(await allow("search", who, 90, 60))) return answer(SLOW, 429);
  const [events, spots] = await Promise.all([eventsNamed(f.words.slice(0, 8), f.categories, me?.id ?? null), knownNamed(f.words)]);
  const far = (p: { lat: number; lng: number }) => km(p, area) > NEARBY_KM;
  // Pubs and parks far away aren't what anyone means by "pubs", but a place's own name is.
  const own = f.words.every((w) => w.length > 2) && !f.categories.length ? findPlaces(PLACES, f) : [];
  const seen = new Set<string>(), places = [...own, ...findPlaces(spots, f)].filter((p) => far(p) && !seen.has(p.name.toLowerCase()) && seen.add(p.name.toLowerCase()));
  return answer({ events: findEvents(events.filter(far), f, dayOf(Date.now(), area.tz)).slice(0, 12), places: places.slice(0, 12) });
}
