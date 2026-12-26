import type { Metadata } from "next";
import { MailForm } from "@/components/auth-form";

export const metadata: Metadata = { title: "Confirm email", robots: { index: false }, referrer: "no-referrer" };
export default async function Page({ searchParams }: { searchParams: Promise<{ token?: string | string[] }> }) {
  const { token } = await searchParams;
  return <MailForm kind="confirm" token={typeof token === "string" ? token : ""} />;
}
