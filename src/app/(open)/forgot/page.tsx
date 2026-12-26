import type { Metadata } from "next";
import { MailForm } from "@/components/auth-form";

export const metadata: Metadata = { title: "Forgot password", robots: { index: false }, referrer: "no-referrer" };
export default function Page() { return <MailForm kind="forgot" />; }
