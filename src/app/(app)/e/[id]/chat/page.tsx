import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ChatView } from "@/components/going";
import { chatAccess, lines } from "@/lib/chat";
import { needViewer } from "@/lib/guard";

export const metadata: Metadata = { title: "Group chat", robots: { index: false } };
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const me = await needViewer();
  const e = await chatAccess((await params).id, me.id);
  if (!e) notFound();
  return <ChatView event={e} start={await lines(e.id, me.id)} />;
}
