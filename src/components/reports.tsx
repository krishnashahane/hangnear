"use client";

import Link from "next/link";
import { useTransition } from "react";
import { closeReport } from "@/lib/event-actions";
import { attempt } from "@/lib/online";
import { Empty } from "./cards";
import { useStore } from "./store";
import { useT } from "@/i18n/client";

type Report = { id: string; reason: string; details: string; eventId: string; title: string; status: string };

export function ReportsView({ reports }: { reports: Report[] }) {
  const t = useT();
  const { say } = useStore();
  const [busy, start] = useTransition();
  const close = (id: string, takeDown: boolean) => start(async () => {
    const r = await attempt(closeReport(id, takeDown));
    say(r.ok ? (takeDown ? t("Event taken down") : t("Report closed")) : t.known(r.error));
  });
  return (
    <div className="narrow">
      <h1 className="page-title">{t("Reports")}</h1>
      {!reports.length && <Empty title={t("All clear")}><p>{t("If someone reports an event, it will show up here.")}</p></Empty>}
      {reports.map((r) => (
        <article key={r.id} className="panel"><p>{t.rich("{0} on {1}", <b>{t(r.reason)}</b>, <Link className="link" href={`/e/${r.eventId}`}>{r.title}</Link>)}{r.status === "hidden" && " (hidden for now)"}</p>{r.details && <p className="prose">{r.details}</p>}
          <div className="pair"><button type="button" className="btn small light" disabled={busy} onClick={() => close(r.id, false)}>{t("Leave it up")}</button><button type="button" className="btn small bad" disabled={busy} onClick={() => close(r.id, true)}>{t("Take it down")}</button></div></article>
      ))}
    </div>
  );
}
