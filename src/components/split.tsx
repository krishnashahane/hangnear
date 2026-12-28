"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { attempt } from "@/lib/online";
import { rupees, shareOut, toPaise, upiLink } from "@/lib/share-out";
import { dropSplit, setPaid, startSplit } from "@/lib/split-actions";
import type { Person, SplitBrief, SplitPage } from "@/lib/types";
import { Qr } from "./going";
import { Icon } from "./icons";
import { PersonRow, useDo } from "./people";
import { useStore } from "./store";
import { Dialog, Field } from "./ui";
import { useT } from "@/i18n/client";

export function SplitsView({ list, friends, what }: { list: SplitBrief[]; friends: Person[]; what: string }) {
  const t = useT();
  const { say } = useStore();
  const router = useRouter();
  const [who, setWho] = useState<string[]>([]), [amount, setAmount] = useState(""), [withMe, setWithMe] = useState(true);
  const [bad, setBad] = useState<{ field?: string; error: string } | null>(null);
  const [busy, start] = useTransition();
  const total = toPaise(amount), each = total && who.length ? shareOut(total, who.length, withMe)[0]! : null;
  const err = (f: string) => bad?.field === f && t.known(bad.error);
  return (
    <div className="narrow">
      <h1 className="page-title">{t("Split the bill")}</h1>
      <p className="hint">{t("For bills in India. Your friends pay you straight from their own UPI app; hangnear never touches the money.")}</p>
      {list.length > 0 && <ul className="plain-list">{list.map((s) => <li key={s.id}><Link href={`/split/${s.id}`} className="row-card"><span className="row-icon"><Icon name="ticket" size={26} /></span><span><b>{s.what}</b><small>{!s.left ? t("All paid") : s.mine ? t("{0} still to come", rupees(s.left)) : t("You owe {0} {1}", s.by, rupees(s.left))}</small></span><Icon name="right" /></Link></li>)}</ul>}
      {!friends.length ? <><p>{t("You can split a bill once you've added friends on hangnear.")}</p><Link className="btn wide" href="/friends">{t("Find friends")}</Link></> : (
        <form className="form" onSubmit={(ev) => { ev.preventDefault(); const f = new FormData(ev.currentTarget); start(async () => {
          const r = await attempt(startSplit({ what: String(f.get("what") ?? ""), total: total ?? 0, upi: String(f.get("upi") ?? ""), withMe, friends: who }));
          if (r.ok) router.push(`/split/${r.id}`); else { setBad(r); say(t.known(r.error)); }
        }); }}>
          <Field label={t("What was it for?")} name="what" error={err("what")}>{(p) => <input {...p} required maxLength={80} defaultValue={what} placeholder={t("Dinner on Friday")} />}</Field>
          <Field label={t("Whole bill in ₹")} name="total" error={err("total")}>{(p) => <input {...p} required inputMode="decimal" maxLength={12} value={amount} onChange={(e) => setAmount(e.target.value)} />}</Field>
          <Field label={t("Your UPI ID")} name="upi" error={err("upi")} hint={t("Only the friends you pick here see it. It's erased with the bill, after 3 months at most.")}>{(p) => <input {...p} required maxLength={100} autoComplete="off" autoCapitalize="none" spellCheck={false} placeholder="name@bank" />}</Field>
          <fieldset className="poll-pick"><legend>{t("Who shares it?")}</legend>
            <label className="row-card"><span className="row-icon"><Icon name="user" size={26} /></span><span><b>{t("Me too")}</b><small>{t("Your own share isn't asked for")}</small></span><input type="checkbox" className="tick" checked={withMe} onChange={(e) => setWithMe(e.target.checked)} /></label>
            {friends.map((f) => <label key={f.id} className="row-card"><span className="row-icon" aria-hidden="true"><b>{[...f.name][0]?.toUpperCase()}</b></span><span><b>{f.name}</b></span><input type="checkbox" className="tick" checked={who.includes(f.id)} disabled={!who.includes(f.id) && who.length >= 20} onChange={() => setWho((x) => (x.includes(f.id) ? x.filter((y) => y !== f.id) : [...x, f.id]))} /></label>)}</fieldset>
          <p className="hint" role="status">{each ? t("About {0} each", rupees(each)) : ""}</p>
          {bad && !["what", "total", "upi"].includes(bad.field ?? "") && <p className="error" role="alert">{t.known(bad.error)}</p>}
          <button className="btn wide" disabled={busy || !who.length}>{t("Ask for the money")}</button>
        </form>)}
    </div>
  );
}

export function SplitView({ split: s }: { split: SplitPage }) {
  const t = useT();
  const { me } = useStore();
  const { busy, act } = useDo();
  const router = useRouter();
  const [remove, setRemove] = useState(false);
  const mine = s.people.find((p) => p.person.id === me!.id), link = mine && upiLink({ upi: s.upi, name: s.by.name, paise: mine.amount, what: s.what });
  return (
    <div className="narrow">
      <Link href="/split" className="link back"><Icon name="left" size={18} />{t("Split the bill")}</Link>
      <h1 className="page-title">{s.what}</h1>
      {s.mine ? <>
        <p className="hint">{t("{0} in all, paid to {1}", rupees(s.total), s.upi)}</p>
        <ul className="plain-list">{s.people.map((p) => <PersonRow key={p.person.id} person={p.person} note={`${rupees(p.amount)} · ${p.paid ? t("Paid") : t("Not paid yet")}`}><button type="button" className={`btn small ${p.paid ? "light" : ""}`} disabled={busy} onClick={() => act(() => setPaid(s.id, p.person.id, !p.paid))}>{p.paid ? t("Not paid") : t("Mark as paid")}<span className="sr"> {p.person.name}</span></button></PersonRow>)}</ul>
        <div className="wrap"><button type="button" className="btn small light" onClick={() => setRemove(true)}>{t("Delete")}</button></div>
      </> : mine && link && <section className="panel">
        <p>{t("Your share is {0}, to {1}.", rupees(mine.amount), s.by.name)}</p>
        {mine.paid ? <p className="notice good-notice" role="status">{t("You said you've paid.")}</p> : <>
          <a className="btn sun wide" href={link}>{t("Pay {0} by UPI", rupees(mine.amount))}</a>
          <Qr text={link} label={t("Scan with a UPI app to pay {0}", rupees(mine.amount))} />
          <p className="hint">{t("Paying to {0}. Check the name in your UPI app before you pay.", s.upi)}</p></>}
        <button type="button" className="btn light wide" disabled={busy} onClick={() => act(() => setPaid(s.id, me!.id, !mine.paid), mine.paid ? undefined : t("We told {0}", s.by.name))}>{mine.paid ? t("I haven't paid yet") : t("I've paid")}</button>
      </section>}
      <Dialog open={remove} onClose={() => setRemove(false)} title={t("Delete this bill?")}><p>{t("Nobody will be able to see it or pay from it any more.")}</p>
        <div className="pair"><button type="button" className="btn light" onClick={() => setRemove(false)}>{t("Keep it")}</button><button type="button" className="btn bad" disabled={busy} onClick={() => act(() => dropSplit(s.id), t("Deleted"), () => router.replace("/split"))}>{t("Delete")}</button></div></Dialog>
    </div>
  );
}
