import type { Metadata } from "next";
import { NoticesView } from "@/components/notices";
import { needViewer } from "@/lib/guard";
import { myNotices } from "@/lib/notices";
import { PUSH_KEY, pushOn } from "@/lib/push";
import { getT } from "@/i18n/server";

export async function generateMetadata(): Promise<Metadata> { const t = await getT(); return { title: t("Notifications"), robots: { index: false } }; }
export default async function Page() {
  const me = await needViewer("/notices");
  return <NoticesView list={await myNotices(me.id)} publicKey={pushOn ? PUSH_KEY : ""} />;
}
