"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { attempt, steady } from "@/lib/online";
import { changePassword, deleteAccount, rename, sendConfirmAgain, signOut } from "@/lib/account-actions";
import type { EventItem, MyEvent, Result } from "@/lib/types";
import { Empty, EventCard } from "./cards";
import { Icon } from "./icons";
import { forgetDevice } from "./notices";
import { PrivacyChoices } from "./people";
import { TwoStep } from "./security";
import { WeeklyChoice } from "./weekly";
import { forgetSearches } from "@/lib/recent";
import { useStore } from "./store";
import { Dialog, Field } from "./ui";
import { LangPicker, useT } from "@/i18n/client";

const LABEL = { approved: "Public", hidden: "Being checked", rejected: "Taken down" } as const;
type Act = (s: Result | null, f: FormData) => Promise<Result>;

function Form({ act, done, button, bad, children }: { act: Act; done: string; button: string; bad?: boolean; children: (at: (f: string) => string | false) => React.ReactNode }) {
  const t = useT();
  const [state, action, busy] = useActionState(steady(act), null);
  const error = state && !state.ok ? state : null;
  return (
    <form className="form" action={action}>
      {children((f) => error?.field === f && t.known(error.error))}
      {error && !error.field && <p className="error" role="alert">{t.known(error.error)}</p>}
      {state?.ok && <p className="good" role="status">{done}</p>}
      <button className={`btn wide ${bad ? "bad" : ""}`} disabled={busy}>{busy ? t("One moment…") : button}</button>
    </form>
  );
}

export function AccountView({ weekly, name, email, owner, posted, saved, going, privacy, unconfirmed, staff, mfa, secure, checks }: { /** Waiting for the site owner. */ checks: number; /** Null until emails are set up. */ weekly: { town: string | null } | null; unconfirmed: boolean; staff: boolean; mfa: boolean; secure: boolean; name: string; email: string; owner: boolean; posted: MyEvent[]; saved: EventItem[]; going: EventItem[]; privacy: { shareActivity: boolean; findable: boolean } }) {
  const t = useT();
  const { me, say } = useStore();
  const [open, setOpen] = useState<"name" | "password" | "delete" | null>(null);
  const close = () => setOpen(null);
  return (
    <div className="narrow">
      <header className="you"><span className="face">{[...name][0]?.toUpperCase()}</span><div><h1>{name}</h1><p className="hint">{email}</p></div></header>
      {unconfirmed && <div className="notice"><p><b>{t("Confirm your email.")}</b> {t("We sent you a link. You need it to post, chat and add friends.")}</p><button type="button" className="btn small" onClick={async () => { const r = await attempt(sendConfirmAgain()); say(r.ok ? t("Sent. Check your inbox and spam.") : t.known(r.error)); }}>{t("Send it again")}</button></div>}
      {secure && <p className="notice" role="alert"><b>{t("One more step.")}</b> {mfa ? t("For your safety, sign out and in again, then try that within half an hour.") : t("Staff tools need two-step sign-in. Turn it on below, under Account.")}</p>}
      {owner && <Link href="/security" className="row-card"><span className="row-icon"><Icon name="shield" size={28} /></span><span><b>{t("Security")}</b><small>{t("Alerts, the audit log and emergency controls")}</small></span><Icon name="right" /></Link>}
      {owner && <Link href="/checks" className="row-card"><span className="row-icon"><Icon name="check" size={28} /></span><span><b>{t("Requests to check")}</b><small>{checks ? t("{0} to read", checks) : t("Nothing to read")}</small></span><Icon name="right" /></Link>}
      {staff && <Link href="/reports" className="row-card"><span className="row-icon"><Icon name="shield" size={28} /></span><span><b>{t("Reports")}</b><small>{me?.waiting ? t("{0} to read", me.waiting) : t("Nothing to read")}</small></span><Icon name="right" /></Link>}
      <Link href="/friends" className="row-card"><span className="row-icon"><Icon name="community" size={28} /></span><span><b>{t("Friends")}</b><small>{me?.asks ? t(me.asks === 1 ? "{0} person wants to be friends" : "{0} people want to be friends", me.asks) : t("Find people, and see who you follow")}</small></span><Icon name="right" /></Link>
      <Link href="/notices" className="row-card"><span className="row-icon"><Icon name="bell" size={28} /></span><span><b>{t("Notifications")}</b><small>{me?.unread ? t("{0} new", me.unread) : t("Reminders and changes")}</small></span><Icon name="right" /></Link>
      {going.length > 0 && <section className="shelf"><div className="shelf-head"><h2>{t("Going")}</h2></div><ul className="cards">{going.map((e) => <li key={e.id}><EventCard event={e} /></li>)}</ul></section>}
      <section className="shelf"><div className="shelf-head"><h2>{t("Interested")}</h2></div>
        {saved.length ? <ul className="cards">{saved.map((e) => <li key={e.id}><EventCard event={e} /></li>)}</ul> : <Empty title={t("Nothing saved yet")}><p>{t("Tap Interested on an event and it will wait for you here.")}</p><Link href="/explore" className="btn light">{t("Look around")}</Link></Empty>}</section>
      <section className="shelf"><div className="shelf-head"><h2>{t("Your events")}</h2><Link href="/post" className="round" aria-label={t("Post an event")}><Icon name="plus" /></Link></div>
        {posted.length > 0 && <Link href="/your-events" className="row-card"><span className="row-icon"><Icon name="list" size={28} /></span><span><b>{t("How your events are doing")}</b><small>{t("Views, sign-ups and turnout")}</small></span><Icon name="right" /></Link>}
        {posted.length ? <ul className="cards">{posted.map((e) => <li key={e.id} className="mine"><EventCard event={e} /><span className="status" data-status={e.status}>{t(LABEL[e.status])}</span>{e.note && <p className="hint">{e.note}</p>}</li>)}</ul> : <p className="hint">{t("Events you post show up here.")}</p>}</section>
      {weekly && <WeeklyChoice town={weekly.town} />}
      <PrivacyChoices start={privacy} />
      <section className="shelf"><div className="shelf-head"><h2>{t("Account")}</h2></div>
        <div className="menu">
          <button type="button" onClick={() => setOpen("name")}><Icon name="edit" />{t("Change name")}</button>
          <button type="button" onClick={() => setOpen("password")}><Icon name="shield" />{t("Change password")}</button>
          <Link href="/verify"><Icon name="shield" />{t("Get checked")}</Link>
          <TwoStep on={mfa} />
          <LangPicker />
          <a href="/api/me/export" download><Icon name="download" />{t("Download my data")}</a>
          <form action={async () => { forgetSearches(); await forgetDevice(); const r = await attempt(signOut()); if (!r.ok) say(t.known(r.error)); }}><button><Icon name="forward" />{t("Sign out")}</button></form>
          <button type="button" className="danger" onClick={() => setOpen("delete")}><Icon name="trash" />{t("Delete account")}</button>
        </div></section>
      <footer className="foot"><Link href="/privacy">{t("Privacy")}</Link><Link href="/terms">{t("Terms")}</Link><Link href="/credits">{t("Photo credits")}</Link></footer>
      <Dialog open={open === "name"} onClose={close} title={t("Change name")}><Form act={rename} done={t("Saved")} button={t("Save")}>{(at) => <Field label={t("Name")} name="name" error={at("name")}>{(p) => <input {...p} defaultValue={name} maxLength={40} required autoComplete="name" />}</Field>}</Form></Dialog>
      <Dialog open={open === "password"} onClose={close} title={t("Change password")}><Form act={changePassword} done={t("Password changed. Other devices have been signed out.")} button={t("Change password")}>{(at) => <>
        <Field label={t("Current password")} name="current" error={at("current")}>{(p) => <input {...p} type="password" autoComplete="current-password" maxLength={128} required />}</Field>
        <Field label={t("New password")} name="next" error={at("next")} hint={t("At least 10 characters.")}>{(p) => <input {...p} type="password" autoComplete="new-password" maxLength={128} required />}</Field></>}</Form></Dialog>
      <Dialog open={open === "delete"} onClose={close} title={t("Delete your account?")}><p>{t("Your account, events, photos and saved list will be erased for good.")}</p><Form act={deleteAccount} done="" button={t("Delete everything")} bad>{(at) => <Field label={t("Enter your password to confirm")} name="password" error={at("password")}>{(p) => <input {...p} type="password" autoComplete="current-password" maxLength={128} required />}</Field>}</Form></Dialog>
    </div>
  );
}
