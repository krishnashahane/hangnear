import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AuthForm } from "@/components/auth-form";
import { getViewer } from "@/lib/auth";
import { mailOn } from "@/lib/mail";
import { safeNext } from "@/lib/validate";
import { getT } from "@/i18n/server";

export async function generateMetadata(): Promise<Metadata> { const t = await getT(); return { title: t("Create an account"), robots: { index: false } }; }
export default async function Page({ searchParams }: { searchParams: Promise<{ next?: string | string[] }> }) {
  const next = safeNext((await searchParams).next);
  if (await getViewer()) redirect(next);
  return <AuthForm mode="up" mail={mailOn} next={next} />;
}
