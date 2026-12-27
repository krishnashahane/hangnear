import type { Metadata } from "next";
import { MailForm } from "@/components/auth-form";
import { getT } from "@/i18n/server";

export async function generateMetadata(): Promise<Metadata> { const t = await getT(); return { title: t("Confirm email"), robots: { index: false }, referrer: "no-referrer" }; }
export default async function Page({ searchParams }: { searchParams: Promise<{ token?: string | string[] }> }) {
  const { token } = await searchParams;
  return <MailForm kind="confirm" token={typeof token === "string" ? token : ""} />;
}
