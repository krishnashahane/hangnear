import type { Metadata } from "next";
import { PollMaker } from "@/components/together";
import { eventsByIds, eventsNear, savedIds } from "@/lib/data";
import { needViewer } from "@/lib/guard";
import { myPolls } from "@/lib/together";
import { currentArea } from "@/lib/world";
import { getT } from "@/i18n/server";

export async function generateMetadata(): Promise<Metadata> { const t = await getT(); return { title: t("Pick something together"), robots: { index: false } }; }
export default async function Page({ searchParams }: { searchParams: Promise<{ with?: string | string[] }> }) {
  const me = await needViewer(), first = (await searchParams).with;
  const [near, saved, polls] = await Promise.all([currentArea().then((a) => eventsNear(a, me.id)), savedIds(me.id), myPolls(me.id)]);
  const start = near.find((e) => e.id === first), liked = await eventsByIds(saved.slice(0, 200), me.id), now = new Date().toISOString();
  // The one they came from first, then what they like, then what's around.
  const all = [...new Map([...(start ? [start] : []), ...liked, ...near].map((e) => [e.id, e])).values()].filter((e) => e.endsAt > now).slice(0, 40);
  return <PollMaker events={all} first={start?.id ?? null} polls={polls} />;
}
