import type { Metadata } from "next";
import { SecurityView } from "@/components/security";
import { needAbility } from "@/lib/access";
import { auditKey, checkLog, recentLines } from "@/lib/audit";
import { lockdown, openAlerts } from "@/lib/watch";
import { getT } from "@/i18n/server";

export async function generateMetadata(): Promise<Metadata> { const t = await getT(); return { title: t("Security"), robots: { index: false } }; }
const when = (d: Date) => `${d.toISOString().slice(0, 16).replace("T", " ")} UTC`;
export default async function Page() {
  await needAbility("security.read");
  const [alerts, log, recent, paused] = await Promise.all([openAlerts(), checkLog(), recentLines(new Date(new Date().getTime() - 30 * 86_400_000)), lockdown()]);
  return <SecurityView alerts={alerts.map((a) => ({ id: a.id, what: a.what, at: when(a.createdAt) }))} log={log} paused={paused} publicKey={auditKey()}
    recent={recent.map((l) => ({ seq: l.seq, at: when(l.at), action: l.action, detail: Object.entries(l.detail).map(([k, v]) => `${k}: ${v}`).join(", ") }))} />;
}
