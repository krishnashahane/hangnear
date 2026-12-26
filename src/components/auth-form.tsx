"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { steady } from "@/lib/online";
import { signIn, signUp } from "@/lib/account-actions";
import { Mark } from "./icons";
import { Field } from "./ui";

export function AuthForm({ mode, next }: { mode: "in" | "up"; next: string }) {
  const up = mode === "up";
  const [state, action, busy] = useActionState(steady(up ? signUp : signIn), null);
  const [v, setV] = useState({ name: "", email: "" });
  const [show, setShow] = useState(false);
  const error = state && !state.ok ? state : null;
  const at = (f: string) => error?.field === f && error.error;
  return (
    <div className="auth">
      <Mark size={56} />
      <h1>{up ? "Join hangnear" : "Welcome back"}</h1>
      <p className="hint">{up ? "Save things you like and post your own." : "Sign in to save and post events."}</p>
      <form className="form" action={action}>
        <input type="hidden" name="next" value={next} />
        {up && <Field label="Name" name="name" error={at("name")} hint="Shown on events you post.">{(p) => <input {...p} autoComplete="name" maxLength={40} required value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} />}</Field>}
        <Field label="Email" name="email" error={at("email")}>{(p) => <input {...p} type="email" autoComplete="email" maxLength={200} required value={v.email} onChange={(e) => setV({ ...v, email: e.target.value })} />}</Field>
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
