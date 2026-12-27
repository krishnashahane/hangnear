import type { Metadata } from "next";
import { FriendsView } from "@/components/people";
import { needViewer } from "@/lib/guard";
import { blockedBy, circle, suggestions } from "@/lib/people";
import { freeNow } from "@/lib/together";
import { getT } from "@/i18n/server";

export async function generateMetadata(): Promise<Metadata> { const t = await getT(); return { title: t("Friends"), robots: { index: false } }; }
export default async function Page() {
  const me = await needViewer("/friends");
  const [c, suggested, blocked, free] = await Promise.all([circle(me.id), suggestions(me.id), blockedBy(me.id), freeNow(me.id)]);
  return <FriendsView {...c} suggested={suggested} blocked={blocked} free={free} />;
}
