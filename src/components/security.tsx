"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { attempt } from "@/lib/online";
import { confirmMfa, pause, resolveAlert, respond, startMfa, stopMfa } from "@/lib/security-actions";
import type { Result } from "@/lib/types";
import { Qr } from "./going";
import { Icon } from "./icons";
import { useStore } from "./store";
import { Dialog, Field } from "./ui";
import { useT } from "@/i18n/client";

/** Turning two-step sign-in on or off. */
export function TwoStep({ on }: { on: boolean }) {
  const t = useT();
  const { say } = useStore();
  const [open, setOpen] = useState(false);
  const [setup, setSetup] = useState<{ secret: string; link: string } | null>(null);
  const [codes, setCodes] = useState<string[] | null>(null);
  const [bad, setBad] = useState<{ field?: string; error: string } | null>(null);
  const [busy, start] = useTransition();
  const at = (f: string) => bad?.field === f && t.known(bad.error);
  const close = () => { setOpen(false); setSetup(null); setCodes(null); setBad(null); };
  const go = (form: FormData) => start(async () => {
    const typed = (k: string) => String(form.get(k) ?? "");
    setBad(null);
    if (on && !codes) { const r = await attempt(stopMfa(typed("password"), typed("code"))); if (r.ok) { close(); say(t("Two-step sign-in is off")); } else setBad(r); return; }
    if (!setup) { const r = await attempt(startMfa(typed("password"))) as Awaited<ReturnType<typeof startMfa>>; if (r.ok && r.secret && r.link) setSetup({ secret: r.secret, link: r.link }); else if (!r.ok) setBad(r); return; }
    const r = await attempt(confirmMfa(typed("code"))) as Awaited<ReturnType<typeof confirmMfa>>;
    if (r.ok && r.codes) setCodes(r.codes); else if (!r.ok) setBad(r);
  });
  const password = <Field label={t("Your password")} name="password" error={at("password")}>{(p) => <input {...p} type="password" autoComplete="current-password" maxLength={128} required />}</Field>;
  const code = <Field label={t("Code")} name="code" error={at("code")}>{(p) => <input {...p} autoComplete="one-time-code" autoCapitalize="none" maxLength={20} required />}</Field>;
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}><Icon name="shield" />{t(on ? "Two-step sign-in: on" : "Two-step sign-in: off")}</button>
      <Dialog open={open} onClose={close} title={codes ? t("Save your recovery codes") : on ? t("Turn off two-step sign-in?") : t("Two-step sign-in")}>
        {codes ? <><p>{t("Each works once if you lose your phone. This is the only time they're shown, so save them somewhere safe.")}</p><pre className="panel">{codes.join("\n")}</pre><button type="button" className="btn wide" onClick={close}>{t("I've saved them")}</button></> : (
          <form className="form" key={setup ? "code" : "password"} onSubmit={(e) => { e.preventDefault(); go(new FormData(e.currentTarget)); }}>
            {on ? <>{password}{code}</> : setup ? <><p>{t("Scan this with an authenticator app, then type the code it shows.")}</p><Qr text={setup.link} label={t("Setup code for your authenticator app")} /><p className="hint">{t("Can't scan? Type this in the app:")} <b style={{ overflowWrap: "anywhere" }}>{setup.secret}</b></p>{code}</> : <><p>{t("After your password, you'll also type a code from an app on your phone. Someone who learns your password still can't get in.")}</p>{password}</>}
            {bad && !bad.field && <p className="error" role="alert">{t.known(bad.error)}</p>}
            <button className={`btn wide ${on ? "bad" : ""}`} disabled={busy}>{busy ? t("One moment…") : on ? t("Turn off") : setup ? t("Turn on") : t("Continue")}</button>
          </form>)}
      </Dialog>
    </>
  );
}

type Props = { alerts: { id: string; what: string; at: string }[]; log: { lines: number; problem: string | null }; recent: { seq: number; at: string; action: string; detail: string }[]; publicKey: string; paused: boolean };
export function SecurityView({ alerts, log, recent, publicKey, paused }: Props) {
  const t = useT();
  const { say } = useStore();
  const router = useRouter();
  const [sure, setSure] = useState<"pause" | "respond" | null>(null);
  const [busy, start] = useTransition();
  const act = (f: () => Promise<Result>, done: string) => start(async () => { const r = await attempt(f()); setSure(null); say(r.ok ? done : t.known(r.error)); if (r.ok) router.refresh(); });
  return (
    <div className="narrow">
      <h1 className="page-title">{t("Security")}</h1>
      <p className={log.problem ? "error" : "notice good-notice"} role="status">{log.problem ? t("The audit log doesn't add up: {0}.", log.problem) : t("The audit log is unbroken: {0} lines checked just now.", log.lines)}</p>
      <section className="shelf"><div className="shelf-head"><h2>{t("Alerts")}</h2></div>
        {!alerts.length && <p className="hint">{t("Nothing unusual.")}</p>}
        {alerts.map((a) => <article key={a.id} className="panel"><p>{a.what}</p><p className="hint">{a.at}</p><button type="button" className="btn small light" disabled={busy} onClick={() => act(() => resolveAlert(a.id), t("Alert closed"))}>{t("Close")}</button></article>)}</section>
      <section className="shelf"><div className="shelf-head"><h2>{t("In an emergency")}</h2></div>
        <div className="row-card stacked"><span className="row-icon"><Icon name="shield" size={28} /></span><span><b>{paused ? t("hangnear is paused") : t("Pause hangnear")}</b><small>{t("Stops sign-ups, sign-ins and every change, except yours")}</small></span><span className="row-end"><button type="button" className="btn small" disabled={busy} onClick={() => (paused ? act(() => pause(false), t("hangnear is running again")) : setSure("pause"))}>{paused ? t("Resume") : t("Pause")}</button></span></div>
        <div className="row-card stacked"><span className="row-icon"><Icon name="forward" size={28} /></span><span><b>{t("Sign everyone out")}</b><small>{t("Also replaces the keys that lock stored secrets")}</small></span><span className="row-end"><button type="button" className="btn small" disabled={busy} onClick={() => setSure("respond")}>{t("Sign out all")}</button></span></div></section>
      <section className="shelf"><div className="shelf-head"><h2>{t("Audit log")}</h2></div>
        <ul className="plain-list">{recent.map((l) => <li key={l.seq} className="hint">{l.seq}. {l.at} · <b>{l.action}</b> {l.detail}</li>)}</ul>
        {publicKey && <p className="hint">{t("Anyone can check the log's signatures with this public key:")} <span style={{ overflowWrap: "anywhere" }}>{publicKey}</span></p>}</section>
      <Dialog open={sure !== null} onClose={() => setSure(null)} title={sure === "pause" ? t("Pause hangnear?") : t("Sign everyone out?")}><p>{sure === "pause" ? t("Nobody else will be able to sign in, join or change anything until you resume.") : t("Everyone but you will have to sign in again.")}</p><button type="button" className="btn wide bad" disabled={busy} onClick={() => (sure === "pause" ? act(() => pause(true), t("hangnear is paused")) : act(respond, t("Everyone else is signed out and the keys are new")))}>{sure === "pause" ? t("Pause") : t("Sign everyone out")}</button></Dialog>
    </div>
  );
}
