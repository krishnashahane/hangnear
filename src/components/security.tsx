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

/** Turning two-step sign-in on or off. */
export function TwoStep({ on }: { on: boolean }) {
  const { say } = useStore();
  const [open, setOpen] = useState(false);
  const [setup, setSetup] = useState<{ secret: string; link: string } | null>(null);
  const [codes, setCodes] = useState<string[] | null>(null);
  const [bad, setBad] = useState<{ field?: string; error: string } | null>(null);
  const [busy, start] = useTransition();
  const at = (f: string) => bad?.field === f && bad.error;
  const close = () => { setOpen(false); setSetup(null); setCodes(null); setBad(null); };
  const go = (form: FormData) => start(async () => {
    const t = (k: string) => String(form.get(k) ?? "");
    setBad(null);
    if (on && !codes) { const r = await attempt(stopMfa(t("password"), t("code"))); if (r.ok) { close(); say("Two-step sign-in is off"); } else setBad(r); return; }
    if (!setup) { const r = await attempt(startMfa(t("password"))) as Awaited<ReturnType<typeof startMfa>>; if (r.ok && r.secret && r.link) setSetup({ secret: r.secret, link: r.link }); else if (!r.ok) setBad(r); return; }
    const r = await attempt(confirmMfa(t("code"))) as Awaited<ReturnType<typeof confirmMfa>>;
    if (r.ok && r.codes) setCodes(r.codes); else if (!r.ok) setBad(r);
  });
  const password = <Field label="Your password" name="password" error={at("password")}>{(p) => <input {...p} type="password" autoComplete="current-password" maxLength={128} required />}</Field>;
  const code = <Field label="Code" name="code" error={at("code")}>{(p) => <input {...p} autoComplete="one-time-code" autoCapitalize="none" maxLength={20} required />}</Field>;
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}><Icon name="shield" />Two-step sign-in: {on ? "on" : "off"}</button>
      <Dialog open={open} onClose={close} title={codes ? "Save your recovery codes" : on ? "Turn off two-step sign-in?" : "Two-step sign-in"}>
        {codes ? <><p>Each works once if you lose your phone. This is the only time they&apos;re shown, so save them somewhere safe.</p><pre className="panel">{codes.join("\n")}</pre><button type="button" className="btn wide" onClick={close}>I&apos;ve saved them</button></> : (
          <form className="form" key={setup ? "code" : "password"} onSubmit={(e) => { e.preventDefault(); go(new FormData(e.currentTarget)); }}>
            {on ? <>{password}{code}</> : setup ? <><p>Scan this with an authenticator app, then type the code it shows.</p><Qr text={setup.link} label="Setup code for your authenticator app" /><p className="hint">Can&apos;t scan? Type this in the app: <b style={{ overflowWrap: "anywhere" }}>{setup.secret}</b></p>{code}</> : <><p>After your password, you&apos;ll also type a code from an app on your phone. Someone who learns your password still can&apos;t get in.</p>{password}</>}
            {bad && !bad.field && <p className="error" role="alert">{bad.error}</p>}
            <button className={`btn wide ${on ? "bad" : ""}`} disabled={busy}>{busy ? "One moment…" : on ? "Turn off" : setup ? "Turn on" : "Continue"}</button>
          </form>)}
      </Dialog>
    </>
  );
}

type Props = { alerts: { id: string; what: string; at: string }[]; log: { lines: number; problem: string | null }; recent: { seq: number; at: string; action: string; detail: string }[]; publicKey: string; paused: boolean };
export function SecurityView({ alerts, log, recent, publicKey, paused }: Props) {
  const { say } = useStore();
  const router = useRouter();
  const [sure, setSure] = useState<"pause" | "respond" | null>(null);
  const [busy, start] = useTransition();
  const act = (f: () => Promise<Result>, done: string) => start(async () => { const r = await attempt(f()); setSure(null); say(r.ok ? done : r.error); if (r.ok) router.refresh(); });
  return (
    <div className="narrow">
      <h1 className="page-title">Security</h1>
      <p className={log.problem ? "error" : "notice good-notice"} role="status">{log.problem ? `The audit log doesn't add up: ${log.problem}.` : `The audit log is unbroken: ${log.lines} lines checked just now.`}</p>
      <section className="shelf"><div className="shelf-head"><h2>Alerts</h2></div>
        {!alerts.length && <p className="hint">Nothing unusual.</p>}
        {alerts.map((a) => <article key={a.id} className="panel"><p>{a.what}</p><p className="hint">{a.at}</p><button type="button" className="btn small light" disabled={busy} onClick={() => act(() => resolveAlert(a.id), "Alert closed")}>Close</button></article>)}</section>
      <section className="shelf"><div className="shelf-head"><h2>In an emergency</h2></div>
        <div className="row-card stacked"><span className="row-icon"><Icon name="shield" size={28} /></span><span><b>{paused ? "hangnear is paused" : "Pause hangnear"}</b><small>Stops sign-ups, sign-ins and every change, except yours</small></span><span className="row-end"><button type="button" className="btn small" disabled={busy} onClick={() => (paused ? act(() => pause(false), "hangnear is running again") : setSure("pause"))}>{paused ? "Resume" : "Pause"}</button></span></div>
        <div className="row-card stacked"><span className="row-icon"><Icon name="forward" size={28} /></span><span><b>Sign everyone out</b><small>Also replaces the keys that lock stored secrets</small></span><span className="row-end"><button type="button" className="btn small" disabled={busy} onClick={() => setSure("respond")}>Sign out all</button></span></div></section>
      <section className="shelf"><div className="shelf-head"><h2>Audit log</h2></div>
        <ul className="plain-list">{recent.map((l) => <li key={l.seq} className="hint">{l.seq}. {l.at} · <b>{l.action}</b> {l.detail}</li>)}</ul>
        {publicKey && <p className="hint">Anyone can check the log&apos;s signatures with this public key: <span style={{ overflowWrap: "anywhere" }}>{publicKey}</span></p>}</section>
      <Dialog open={sure !== null} onClose={() => setSure(null)} title={sure === "pause" ? "Pause hangnear?" : "Sign everyone out?"}><p>{sure === "pause" ? "Nobody else will be able to sign in, join or change anything until you resume." : "Everyone but you will have to sign in again."}</p><button type="button" className="btn wide bad" disabled={busy} onClick={() => (sure === "pause" ? act(() => pause(true), "hangnear is paused") : act(respond, "Everyone else is signed out and the keys are new"))}>{sure === "pause" ? "Pause" : "Sign everyone out"}</button></Dialog>
    </div>
  );
}
