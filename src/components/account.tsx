"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { attempt, steady } from "@/lib/online";
import { changePassword, deleteAccount, rename, signOut } from "@/lib/account-actions";
import type { EventItem, MyEvent, Result } from "@/lib/types";
import { Empty, EventCard } from "./cards";
import { Icon } from "./icons";
import { useStore } from "./store";
import { Dialog, Field } from "./ui";

const LABEL = { pending: "In review", approved: "Public", rejected: "Not approved" } as const;
type Act = (s: Result | null, f: FormData) => Promise<Result>;

function Form({ act, done, button, bad, children }: { act: Act; done: string; button: string; bad?: boolean; children: (at: (f: string) => string | false) => React.ReactNode }) {
  const [state, action, busy] = useActionState(steady(act), null);
  const error = state && !state.ok ? state : null;
  return (
    <form className="form" action={action}>
      {children((f) => error?.field === f && error.error)}
      {error && !error.field && <p className="error" role="alert">{error.error}</p>}
      {state?.ok && <p className="good" role="status">{done}</p>}
      <button className={`btn wide ${bad ? "bad" : ""}`} disabled={busy}>{busy ? "One moment…" : button}</button>
    </form>
  );
}

export function AccountView({ name, email, owner, posted, saved, fresh }: { name: string; email: string; owner: boolean; posted: MyEvent[]; saved: EventItem[]; fresh: boolean }) {
  const { me, say } = useStore();
  const [open, setOpen] = useState<"name" | "password" | "delete" | null>(null);
  const close = () => setOpen(null);
  return (
    <div className="narrow">
      <header className="you"><span className="face">{[...name][0]?.toUpperCase()}</span><div><h1>{name}</h1><p className="hint">{email}</p></div></header>
      {fresh && <p className="notice good-notice" role="status"><b>Sent for review.</b> It will appear for everyone once it&apos;s approved.</p>}
      {owner && <Link href="/review" className="row-card"><span className="row-icon"><Icon name="shield" size={28} /></span><span><b>Review queue</b><small>{me?.waiting ? `${me.waiting} waiting for you` : "Nothing waiting"}</small></span><Icon name="right" /></Link>}
      <section className="shelf"><div className="shelf-head"><h2>Interested</h2></div>
        {saved.length ? <ul className="cards">{saved.map((e) => <li key={e.id}><EventCard event={e} /></li>)}</ul> : <Empty title="Nothing saved yet"><p>Tap Interested on an event and it will wait for you here.</p><Link href="/explore" className="btn light">Look around</Link></Empty>}</section>
      <section className="shelf"><div className="shelf-head"><h2>Your events</h2><Link href="/post" className="round" aria-label="Post an event"><Icon name="plus" /></Link></div>
        {posted.length ? <ul className="cards">{posted.map((e) => <li key={e.id} className="mine"><EventCard event={e} /><span className="status" data-status={e.status}>{LABEL[e.status]}</span>{e.note && <p className="hint">{e.note}</p>}</li>)}</ul> : <p className="hint">Events you post show up here.</p>}</section>
      <section className="shelf"><div className="shelf-head"><h2>Account</h2></div>
        <div className="menu">
          <button type="button" onClick={() => setOpen("name")}><Icon name="edit" />Change name</button>
          <button type="button" onClick={() => setOpen("password")}><Icon name="shield" />Change password</button>
          <a href="/api/me/export" download><Icon name="download" />Download my data</a>
          <form action={async () => { const r = await attempt(signOut()); if (!r.ok) say(r.error); }}><button><Icon name="forward" />Sign out</button></form>
          <button type="button" className="danger" onClick={() => setOpen("delete")}><Icon name="trash" />Delete account</button>
        </div></section>
      <footer className="foot"><Link href="/privacy">Privacy</Link><Link href="/terms">Terms</Link><Link href="/credits">Photo credits</Link></footer>
      <Dialog open={open === "name"} onClose={close} title="Change name"><Form act={rename} done="Saved" button="Save">{(at) => <Field label="Name" name="name" error={at("name")} hint={posted.some((e) => e.status === "approved") ? "Your public events will go back for a quick review." : undefined}>{(p) => <input {...p} defaultValue={name} maxLength={40} required autoComplete="name" />}</Field>}</Form></Dialog>
      <Dialog open={open === "password"} onClose={close} title="Change password"><Form act={changePassword} done="Password changed. Other devices have been signed out." button="Change password">{(at) => <>
        <Field label="Current password" name="current" error={at("current")}>{(p) => <input {...p} type="password" autoComplete="current-password" maxLength={128} required />}</Field>
        <Field label="New password" name="next" error={at("next")} hint="At least 10 characters.">{(p) => <input {...p} type="password" autoComplete="new-password" maxLength={128} required />}</Field></>}</Form></Dialog>
      <Dialog open={open === "delete"} onClose={close} title="Delete your account?"><p>Your account, events, photos and saved list will be erased for good.</p><Form act={deleteAccount} done="" button="Delete everything" bad>{(at) => <Field label="Enter your password to confirm" name="password" error={at("password")}>{(p) => <input {...p} type="password" autoComplete="current-password" maxLength={128} required />}</Field>}</Form></Dialog>
    </div>
  );
}
