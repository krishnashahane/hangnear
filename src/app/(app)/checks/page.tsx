import type { Metadata } from "next";
import { ChecksView } from "@/components/checks";
import { needAbility } from "@/lib/access";
import { allChecks } from "@/lib/checks";
import { getT } from "@/i18n/server";

export async function generateMetadata(): Promise<Metadata> { const t = await getT(); return { title: t("Requests to check"), robots: { index: false } }; }
/** Only for the site owner. */
export default async function Page() {
  await needAbility("host.verify");
  return <ChecksView {...(await allChecks())} />;
}
