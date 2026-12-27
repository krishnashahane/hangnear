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
import { needViewer } from "@/lib/guard";
import { countView } from "@/lib/views";
import { when, dayOf } from "@/lib/time";

type Props = { params: Promise<{ id: string }> };

async function load({ params }: Props) {
  const [{ id }, me] = await Promise.all([params, getViewer()]);
  return findEvent(id, me?.id ?? null, me?.owner ?? false);
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  const found = await load(props);
  if (!found || !(await getViewer())) return { title: "Event not found" };
  const { event: e } = found;
  if (e.status !== "approved") return { title: e.title, robots: { index: false } };
  const description = `${when(e, dayOf(new Date(0), e.tz))} at ${e.venue}, ${e.city}. ${e.details.slice(0, 120)}`;
  return { title: e.title, description, openGraph: { title: e.title, description, images: [{ url: e.photo }] }, twitter: { card: "summary_large_image" } };
}

export default async function Page(props: Props) {
  const me = await needViewer();
  const found = await load(props);
  if (!found) notFound();
  const { event, mine } = found;
  const { status, note, ...item } = event;
  const agent = (await headers()).get("user-agent");
  if (!mine && status === "approved") after(() => countView(item.id, me.id, agent));
  const [rsvp, friends, series, chat, memories, there, rated] = await Promise.all([myRsvp(item.id, me.id), friendsAt(me.id, [item.id]), item.seriesId ? laterInSeries(item.seriesId, item.startsAt) : [], chatAccess(item.id, me.id).then((c) => (c ? unreadIn(item.id, me.id) : null)), memoriesOf(item.id, me.id), wasThere(item.id, me.id), myRating(item.id, me.id)]);
  return <EventView event={item} rsvp={rsvp} friends={friends[item.id] ?? []} series={series} chat={chat} memories={memories} there={!!there} rated={rated} mine={mine} status={status} note={note} ended={new Date(event.endsAt) < new Date()} />;
}
