"use client";

import { useActionState } from "react";
import { answerLink } from "@/lib/link-actions";
import { steady } from "@/lib/online";
import { Field } from "./ui";
import { useT } from "@/i18n/client";

/** For someone who got the link and has no account: a first name and one tap. */
export function AnswerLink({ code, from, name }: { code: string; from: string; name: string }) {
  const t = useT(), [r, act, busy] = useActionState(steady(answerLink), null);
  if (r?.ok) return <p className="notice good-notice" role="status"><b>{r.id === "yes" ? t("You said yes") : t("You said no")}.</b> {t("We told {0}", from)}. {t("Open this link again if you change your mind.")}</p>;
  return (
    <form className="form" action={act}>
      <input type="hidden" name="code" value={code} />
      <Field label={t("Your first name")} name="name" error={!!r && !r.ok && r.field === "name" && t.known(r.error)} hint={t("Only {0} sees it.", from)}>{(p) => <input {...p} type="text" required minLength={2} maxLength={40} defaultValue={name} autoComplete="given-name" />}</Field>
      {r && !r.ok && r.field !== "name" && <p className="error" role="alert">{t.known(r.error)}</p>}
      <div className="pair"><button className="btn sun" name="answer" value="yes" disabled={busy}>{t("Yes, I'm in")}</button><button className="btn light" name="answer" value="no" disabled={busy}>{t("No, not this time")}</button></div>
    </form>
  );
}
