import "server-only";
import type { Draft } from "@/components/post-form";
import { addDays, dayOf, daysBetween, startDay, toLocal } from "./time";
import type { EventItem } from "./types";

/** What the posting form starts from when an event is changed or copied. */
export const draftOf = (e: EventItem, photoId: string): Draft => ({
  title: e.title, category: e.category, details: e.details, town: `${e.city}, ${e.country}`, tz: e.tz, currency: e.currency, placeId: e.placeId, venue: e.venue, address: e.address, lat: e.lat, lng: e.lng,
  startsAt: toLocal(e.startsAt, e.tz), endsAt: toLocal(e.endsAt, e.tz), price: String(e.price), link: e.link ?? "", photoId, photo: e.photo, spots: e.spots ? String(e.spots) : "", ticketed: e.ticketed, every: "", times: "4", audience: e.audience,
});
/** The same weekday and time, on the first week still to come after the one copied. */
export function copyOf(e: EventItem, photoId: string, now = new Date()): Draft {
  const d = draftOf(e, photoId), from = startDay(e), gap = Math.max(0, daysBetween(from, dayOf(now, e.tz)));
  const move = (s: string, days: number) => `${addDays(s.slice(0, 10), days)}${s.slice(10)}`, days = 7 * Math.floor(gap / 7) + 7;
  return { ...d, startsAt: move(d.startsAt, days), endsAt: move(d.endsAt, days) };
}
