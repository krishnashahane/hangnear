import type { Metadata } from "next";
import { AccountView } from "@/components/account";
import { goingEvents, myEvents, savedEvents } from "@/lib/data";
import { privacyOf } from "@/lib/people";
import { mustConfirm } from "@/lib/auth";
import { needViewer } from "@/lib/guard";

export const metadata: Metadata = { title: "Your account", robots: { index: false } };
export default async function Page() {
  const me = await needViewer("/account");
  const [posted, saved, going, privacy] = await Promise.all([myEvents(me.id), savedEvents(me.id), goingEvents(me.id), privacyOf(me.id)]);
  return <AccountView name={me.name} email={me.email} owner={me.owner} posted={posted} saved={saved} going={going} privacy={privacy} unconfirmed={mustConfirm(me)} />;
}
