import type { Metadata } from "next";
import { NoticesView } from "@/components/notices";
import { needViewer } from "@/lib/guard";
import { myNotices } from "@/lib/notices";
import { PUSH_KEY, pushOn } from "@/lib/push";

export const metadata: Metadata = { title: "Notifications", robots: { index: false } };
export default async function Page() {
  const me = await needViewer("/notices");
  return <NoticesView list={await myNotices(me.id)} publicKey={pushOn ? PUSH_KEY : ""} />;
}
