import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ChatView } from "@/components/chat";
import { chatAccess, myReading, page } from "@/lib/chat";
import { needViewer } from "@/lib/guard";
import { getT } from "@/i18n/server";

export async function generateMetadata(): Promise<Metadata> { const t = await getT(); return { title: t("Group chat"), robots: { index: false } }; }
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const me = await needViewer();
  const e = await chatAccess((await params).id, me.id);
  if (!e) notFound();
  const [start, reading] = await Promise.all([page(e.id, me.id), myReading(e.id, me.id)]);
  return <ChatView key={e.id} event={e} start={start} reading={reading} />;
}
