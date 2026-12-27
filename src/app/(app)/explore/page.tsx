import type { Metadata } from "next";
import { ExploreView } from "@/components/explore";
import { taste } from "@/lib/after-event";
import { followedEvents } from "@/lib/data";
import { after } from "next/server";
import { maybeViewer } from "@/lib/guard";
import { learnWonders, wonders } from "@/lib/outside";
import { getT } from "@/i18n/server";

export async function generateMetadata(): Promise<Metadata> { const t = await getT(); return { title: t("Explore"), description: t("Upcoming, popular and free things to do.") }; }
export default async function Page() {
  const me = await maybeViewer();
  const [followed, likes, famous] = await Promise.all([me ? followedEvents(me.id) : [], me ? taste(me.id) : {}, wonders()]);
  if (!famous.length) after(learnWonders);
  return <ExploreView followed={followed} likes={likes} famous={famous} />;
}
