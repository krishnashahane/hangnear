"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { steady } from "@/lib/online";
import { confirmEmail, forgot, resetPassword, signIn, signUp } from "@/lib/account-actions";
import type { Result } from "@/lib/types";
import { Field } from "./ui";

export function AuthForm({ mode, next, locked, word, reset, mail }: { reset?: boolean; mail?: boolean; mode: "in" | "up"; next: string; locked?: boolean; word?: string }) {
  const up = mode === "up";
  // The boxes look after their own text, so nothing typed while the page is still loading gets lost.
  const [v, setV] = useState<{ name?: string; email?: string; password?: string }>({});
  const [state, action, busy] = useActionState(async (last: Result | null, form: FormData) => {
    setV({ name: String(form.get("name") ?? ""), email: String(form.get("email") ?? ""), password: up ? "" : String(form.get("password") ?? "") }); // kept if the answer is no
    return steady(up ? signUp : signIn)(last, form);
  }, null);
  const [show, setShow] = useState(false);
  const error = state && !state.ok ? state : null;
  const at = (f: string) => error?.field === f && error.error;
  const second = error?.field === "code"; // the password was right and this account has two-step sign-in
  return (
    <div className="auth">
      <h1>{up ? "Join hangnear" : "Welcome back"}</h1>
      <p className="hint">{up ? "A free account lets you see what's on, save things you like and post your own." : "Sign in to see what's on around you."}</p>
      {locked && !state && <p className="notice" role="alert"><b>{word ? `“${word}” isn't allowed on hangnear.` : "You used a word that isn't allowed on hangnear."}</b> Swearing, sexual words and slurs can&apos;t be posted, so nothing was saved. We signed you out and locked your account for 2 minutes. After that you can sign in and try again without it.</p>}
      {reset && !state && <p className="notice good-notice" role="status">Your password is changed. Sign in with the new one.</p>}
      <form className="form" action={action}>
        <input type="hidden" name="next" value={next} />
        {up && <Field label="Name" name="name" error={at("name")} hint="Shown on events you post.">{(p) => <input {...p} autoComplete="name" maxLength={40} required defaultValue={v.name} />}</Field>}
        <Field label="Email" name="email" error={at("email")}>{(p) => <input {...p} type="email" autoComplete="email" maxLength={200} required defaultValue={v.email} />}</Field>
        <Field label="Password" name="password" error={at("password")} hint={!up ? undefined : mail ? "At least 10 characters." : "At least 10 characters. Keep it somewhere safe: we can't email you a reset yet."}>
          {(p) => <span className="password"><input {...p} type={show ? "text" : "password"} autoComplete={up ? "new-password" : "current-password"} maxLength={128} required defaultValue={second ? v.password : undefined} /><button type="button" onClick={() => setShow(!show)} aria-pressed={show}>{show ? "Hide" : "Show"}<span className="sr"> password</span></button></span>}
        </Field>
        {second && <Field label="Code" name="code" error={at("code")}>{(p) => <input {...p} inputMode="text" autoComplete="one-time-code" autoCapitalize="none" maxLength={20} required autoFocus />}</Field>}
        {error && !error.field && <p className="error" role="alert">{error.error}</p>}
        <button className="btn wide" disabled={busy}>{busy ? "One moment…" : up ? "Create account" : "Sign in"}</button>
      </form>
      {!up && mail && <p><Link className="link" href="/forgot">Forgot your password?</Link></p>}
      {up && <p className="hint">By joining you agree to the <Link className="link" href="/terms">terms</Link> and <Link className="link" href="/privacy">privacy policy</Link>.</p>}
      <p>{up ? "Already have an account?" : "New here?"} <Link className="link" href={`/${up ? "signin" : "signup"}?next=${encodeURIComponent(next)}`}>{up ? "Sign in" : "Create an account"}</Link></p>
    </div>
  );
}

/** One-step forms: ask for a reset link, choose a new password, confirm an address. */
export function MailForm({ kind, token }: { kind: "forgot" | "reset" | "confirm"; token?: string }) {
  const [state, action, busy] = useActionState(steady({ forgot, reset: resetPassword, confirm: confirmEmail }[kind]), null);
  const error = state && !state.ok ? state : null, at = (f: string) => error?.field === f && error.error;
  const [title, button, done] = { forgot: ["Forgot your password?", "Email me a link", "If that address has an account, a link is on its way. Check your spam folder too."], reset: ["Choose a new password", "Change password", ""], confirm: ["Confirm your email", "Confirm", "Your email is confirmed. You're all set."] }[kind] as [string, string, string];
  return (
    <div className="auth">
      <h1>{title}</h1>
      {state?.ok ? <p className="notice good-notice" role="status">{done}</p> : (
        <form className="form" action={action}>
          {token !== undefined && <input type="hidden" name="token" value={token} />}
          {kind === "forgot" && <Field label="Email" name="email" error={at("email")}>{(p) => <input {...p} type="email" autoComplete="email" maxLength={200} required />}</Field>}
          {kind === "reset" && <Field label="New password" name="next" error={at("next")} hint="At least 10 characters. All your devices will be signed out.">{(p) => <input {...p} type="password" autoComplete="new-password" maxLength={128} required />}</Field>}
          {error && !error.field && <p className="error" role="alert">{error.error}</p>}
          <button className="btn wide" disabled={busy}>{busy ? "One moment…" : button}</button>
        </form>)}
      <p><Link className="link" href="/signin">{state?.ok && kind === "confirm" ? "Open hangnear" : "Back to sign in"}</Link></p>
    </div>
  );
}
