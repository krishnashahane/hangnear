import type { Metadata } from "next";
import { AccountView } from "@/components/account";
import { checksWaiting } from "@/lib/checks";
import { goingEvents, myEvents, savedEvents } from "@/lib/data";
import { privacyOf } from "@/lib/people";
import { mustConfirm } from "@/lib/auth";
import { needViewer } from "@/lib/guard";
import { mailOn } from "@/lib/mail";
import { weeklyOf } from "@/lib/weekly";
import { getT } from "@/i18n/server";

export async function generateMetadata(): Promise<Metadata> { const t = await getT(); return { title: t("Your account"), robots: { index: false } }; }
export default async function Page({ searchParams }: { searchParams: Promise<{ secure?: string }> }) {
  const me = await needViewer("/account"), secure = (await searchParams).secure === "1";
  const [posted, saved, going, privacy, weekly, checks] = await Promise.all([myEvents(me.id), savedEvents(me.id), goingEvents(me.id), privacyOf(me.id), weeklyOf(me.id), me.owner ? checksWaiting() : 0]);
  return <AccountView weekly={mailOn ? { town: weekly } : null} name={me.name} email={me.email} owner={me.owner} posted={posted} saved={saved} going={going} privacy={privacy} unconfirmed={mustConfirm(me)} staff={me.role !== "member"} mfa={me.mfa} secure={secure} checks={checks} />;
}
