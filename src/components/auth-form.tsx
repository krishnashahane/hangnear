"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { steady } from "@/lib/online";
import { signIn, signUp } from "@/lib/account-actions";
import type { Result } from "@/lib/types";
import { Field } from "./ui";

export function AuthForm({ mode, next, locked, word }: { mode: "in" | "up"; next: string; locked?: boolean; word?: string }) {
  const up = mode === "up";
  // The boxes look after their own text, so nothing typed while the page is still loading gets lost.
  const [v, setV] = useState<{ name?: string; email?: string }>({});
  const [state, action, busy] = useActionState(async (last: Result | null, form: FormData) => {
    setV({ name: String(form.get("name") ?? ""), email: String(form.get("email") ?? "") }); // kept if the answer is no
    return steady(up ? signUp : signIn)(last, form);
  }, null);
  const [show, setShow] = useState(false);
  const error = state && !state.ok ? state : null;
  const at = (f: string) => error?.field === f && error.error;
  return (
    <div className="auth">
      <h1>{up ? "Join hangnear" : "Welcome back"}</h1>
      <p className="hint">{up ? "A free account lets you see what's on, save things you like and post your own." : "Sign in to see what's on around you."}</p>
      {locked && !state && <p className="notice" role="alert"><b>{word ? `“${word}” isn't allowed on hangnear.` : "You used a word that isn't allowed on hangnear."}</b> Swearing, sexual words and slurs can&apos;t be posted, so nothing was saved. We signed you out and locked your account for 2 minutes. After that you can sign in and try again without it.</p>}
      <form className="form" action={action}>
        <input type="hidden" name="next" value={next} />
        {up && <Field label="Name" name="name" error={at("name")} hint="Shown on events you post.">{(p) => <input {...p} autoComplete="name" maxLength={40} required defaultValue={v.name} />}</Field>}
        <Field label="Email" name="email" error={at("email")}>{(p) => <input {...p} type="email" autoComplete="email" maxLength={200} required defaultValue={v.email} />}</Field>
        <Field label="Password" name="password" error={at("password")} hint={up ? "At least 10 characters. Keep it somewhere safe: we can't email you a reset yet." : undefined}>
          {(p) => <span className="password"><input {...p} type={show ? "text" : "password"} autoComplete={up ? "new-password" : "current-password"} maxLength={128} required /><button type="button" onClick={() => setShow(!show)} aria-pressed={show}>{show ? "Hide" : "Show"}<span className="sr"> password</span></button></span>}
        </Field>
        {error && !error.field && <p className="error" role="alert">{error.error}</p>}
        <button className="btn wide" disabled={busy}>{busy ? "One moment…" : up ? "Create account" : "Sign in"}</button>
      </form>
      {up && <p className="hint">By joining you agree to the <Link className="link" href="/terms">terms</Link> and <Link className="link" href="/privacy">privacy policy</Link>.</p>}
      <p>{up ? "Already have an account?" : "New here?"} <Link className="link" href={`/${up ? "signin" : "signup"}?next=${encodeURIComponent(next)}`}>{up ? "Sign in" : "Create an account"}</Link></p>
    </div>
  );
}
