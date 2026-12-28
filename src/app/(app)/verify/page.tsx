import type { Metadata } from "next";
import { VerifyView } from "@/components/checks";
import { user } from "@/db/schema";
import { db } from "@/db";
import { eq } from "drizzle-orm";
import { myChecks } from "@/lib/checks";
import { needViewer } from "@/lib/guard";
import { getT } from "@/i18n/server";

export async function generateMetadata(): Promise<Metadata> { const t = await getT(); return { title: t("Get checked"), robots: { index: false } }; }
export default async function Page() {
  const me = await needViewer("/verify"), [mine, [u]] = await Promise.all([myChecks(me.id), db.select({ host: user.verifiedHost }).from(user).where(eq(user.id, me.id))]);
  return <VerifyView mine={mine} host={!!u?.host} />;
}
