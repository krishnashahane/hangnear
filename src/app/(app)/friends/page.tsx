import type { Metadata } from "next";
import { FriendsView } from "@/components/people";
import { needViewer } from "@/lib/guard";
import { blockedBy, circle, suggestions } from "@/lib/people";

export const metadata: Metadata = { title: "Friends", robots: { index: false } };
export default async function Page() {
  const me = await needViewer("/friends");
  const [c, suggested, blocked] = await Promise.all([circle(me.id), suggestions(me.id), blockedBy(me.id)]);
  return <FriendsView {...c} suggested={suggested} blocked={blocked} />;
}
