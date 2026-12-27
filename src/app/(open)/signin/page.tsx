import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { AuthForm } from "@/components/auth-form";
import { getViewer } from "@/lib/auth";
import { mailOn } from "@/lib/mail";
import { safeNext } from "@/lib/validate";
import { getT } from "@/i18n/server";

export async function generateMetadata(): Promise<Metadata> { const t = await getT(); return { title: t("Sign in"), robots: { index: false } }; }
export default async function Page({ searchParams }: { searchParams: Promise<{ next?: string | string[]; locked?: string; reset?: string }> }) {
  const q = await searchParams;
  const next = safeNext(q.next);
  if (await getViewer()) redirect(next);
  return <AuthForm mode="in" next={next} locked={q.locked === "1"} reset={q.reset === "1"} mail={mailOn} word={(await cookies()).get("why")?.value} />;
}
