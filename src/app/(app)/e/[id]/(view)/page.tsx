import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { EventView } from "@/components/event-view";
import { headers } from "next/headers";
import { after } from "next/server";
import { getViewer } from "@/lib/auth";
import { findEvent, laterInSeries } from "@/lib/data";
import { memoriesOf, myRating, wasThere } from "@/lib/after-event";
import { chatAccess, unreadIn } from "@/lib/chat";
import { friendsAt } from "@/lib/people";
import { myRsvp } from "@/lib/rsvp";
import { fits } from "@/lib/checks";
import { asksFor, palsFor } from "@/lib/down";
import { linkFor } from "@/lib/link-ask";
import { soloGroup } from "@/lib/solo";
import { maybeViewer } from "@/lib/guard";
import { address } from "@/lib/limit";
import { eventPath } from "@/lib/slug";
import { countView } from "@/lib/views";
import { when, dayOf } from "@/lib/time";

type Props = { params: Promise<{ id: string }> };

async function load({ params }: Props) {
  const [{ id }, me] = await Promise.all([params, getViewer()]);
  return findEvent(id, me?.id ?? null, me?.owner ?? false);
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  const found = await load(props);
  if (!found) return { title: "Event not found" };
  const { event: e } = found;
  if (e.status !== "approved") return { title: e.title, robots: { index: false } };
  const description = `${when(e, dayOf(new Date(0), e.tz))} at ${e.venue}, ${e.city}. ${e.details.slice(0, 120)}`;
  // Search engines are pointed to the public page, which says the same without the app around it.
  return { title: e.title, description, robots: { index: true }, alternates: { canonical: eventPath(e) }, openGraph: { title: e.title, description, images: [{ url: e.photo }] }, twitter: { card: "summary_large_image" } };
}

export default async function Page(props: Props) {
  const me = await maybeViewer();
  const found = await load(props);
  if (!found) notFound();
  const { event, mine } = found;
  const { status, note, ...item } = event;
  const agent = (await headers()).get("user-agent");
  const who = me?.id ?? await address(), ended = new Date(event.endsAt) < new Date();
  if (!mine && status === "approved") after(() => countView(item.id, who, agent));
  const later = item.seriesId ? laterInSeries(item.seriesId, item.startsAt, me?.id ?? null) : [];
  if (!me) return <EventView event={item} series={await later} status={status} ended={ended} />;
  const on = status === "approved" && !ended;
  const [rsvp, friends, series, chat, memories, there, rated, asks, pals, link, solo, may] = await Promise.all([myRsvp(item.id, me.id), friendsAt(me.id, [item.id]), later, chatAccess(item.id, me.id).then((c) => (c ? unreadIn(item.id, me.id) : null)), memoriesOf(item.id, me.id), wasThere(item.id, me.id), myRating(item.id, me.id), on ? asksFor(item.id, me.id) : [], on ? palsFor(item.id, item.hostId, me.id) : [], on ? linkFor(item.id, me.id) : null, on ? soloGroup(item.id, me.id) : null, fits(item.audience, me.id)]);
  return <EventView event={item} rsvp={rsvp} friends={friends[item.id] ?? []} series={series} chat={chat} memories={there ? memories : []} there={!!there} checked={!!there?.checked} link={link} solo={on && rsvp?.state === "going" ? solo : undefined} fits={may} rated={rated} asks={asks} pals={pals} mine={mine} status={status} note={note} ended={ended} />;
}
