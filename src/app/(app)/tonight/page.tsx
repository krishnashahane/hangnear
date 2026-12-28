import type { Metadata } from "next";
import { TonightView } from "@/components/tonight";
import { maybeViewer } from "@/lib/guard";
import { freeNow } from "@/lib/together";
import { getT } from "@/i18n/server";

export async function generateMetadata(): Promise<Metadata> { const t = await getT(); return { title: t("Tonight near me"), robots: { index: false } }; }
export default async function Page() {
  const me = await maybeViewer();
  return <TonightView free={me && await freeNow(me.id)} />;
}
