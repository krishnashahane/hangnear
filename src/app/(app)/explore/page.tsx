import type { Metadata } from "next";
import { ExploreView } from "@/components/explore";
import { taste } from "@/lib/after-event";
import { followedEvents } from "@/lib/data";
import { needViewer } from "@/lib/guard";
import { getT } from "@/i18n/server";

export async function generateMetadata(): Promise<Metadata> { const t = await getT(); return { title: t("Explore"), description: t("Upcoming, popular and free things to do.") }; }
export default async function Page() {
  const me = await needViewer("/explore");
  const [followed, likes] = await Promise.all([followedEvents(me.id), taste(me.id)]);
  return <ExploreView followed={followed} likes={likes} />;
}
