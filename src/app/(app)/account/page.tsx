import type { Metadata } from "next";
import { AccountView } from "@/components/account";
import { myEvents, savedEvents } from "@/lib/data";
import { needViewer } from "@/lib/guard";

export const metadata: Metadata = { title: "Your account", robots: { index: false } };
export default async function Page({ searchParams }: { searchParams: Promise<{ posted?: string }> }) {
  const me = await needViewer("/account");
  const [posted, saved, { posted: fresh }] = await Promise.all([myEvents(me.id), savedEvents(me.id), searchParams]);
  return <AccountView name={me.name} email={me.email} owner={me.owner} posted={posted} saved={saved} fresh={fresh === "1"} />;
}
