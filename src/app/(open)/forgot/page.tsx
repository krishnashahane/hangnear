import type { Metadata } from "next";
import { MailForm } from "@/components/auth-form";
import { getT } from "@/i18n/server";

export async function generateMetadata(): Promise<Metadata> { const t = await getT(); return { title: t("Forgot password"), robots: { index: false }, referrer: "no-referrer" }; }
export default function Page() { return <MailForm kind="forgot" />; }
