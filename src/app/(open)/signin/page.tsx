import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { AuthForm } from "@/components/auth-form";
import { getViewer } from "@/lib/auth";
import { safeNext } from "@/lib/validate";

export const metadata: Metadata = { title: "Sign in", robots: { index: false } };
export default async function Page({ searchParams }: { searchParams: Promise<{ next?: string | string[]; locked?: string }> }) {
  const q = await searchParams;
  const next = safeNext(q.next);
  if (await getViewer()) redirect(next);
  return <AuthForm mode="in" next={next} locked={q.locked === "1"} word={(await cookies()).get("why")?.value} />;
}
