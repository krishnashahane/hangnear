import "server-only";
import { createTransport, type Transporter } from "nodemailer";
import { SITE } from "./env";

const URL_ = process.env.SMTP_URL ?? "", FROM = process.env.MAIL_FROM ?? "";
/** Email is optional: without a mail account, the pages that need it say so. */
export const mailOn = !!URL_ && !!FROM;

let mailer: Transporter | undefined;
async function send(to: string, subject: string, text: string, headers?: Record<string, string>) {
  if (!mailOn) return false;
  mailer ??= createTransport({ url: URL_, connectionTimeout: 8000, greetingTimeout: 8000, socketTimeout: 15_000, requireTLS: !/@?(127\.0\.0\.1|localhost)(:|\/|$)/.test(URL_), // never sends a link unencrypted across the internet
    disableFileAccess: true, disableUrlAccess: true });
  try { await mailer.sendMail({ from: { name: "hangnear", address: FROM }, to: { name: "", address: to }, subject, text, headers }); return true; }
  catch (e) { console.error("email failed", (e as { code?: string }).code ?? "unknown"); return false; } // never logs the address
}

/* Plain text, with no name in it: anyone can type any name or address into a sign-up form. */
export const sendConfirm = (to: string, token: string) => send(to, "Confirm your email for hangnear", `Open this link and press the button to confirm your email address:\n\n${SITE}/confirm?token=${encodeURIComponent(token)}\n\nIt works for 24 hours. If you didn't join hangnear, ignore this email.`);
export const sendReset = (to: string, token: string) => send(to, "Reset your hangnear password", `Open this link to choose a new password:\n\n${SITE}/reset?token=${encodeURIComponent(token)}\n\nIt works once, for 30 minutes. If you didn't ask for this, ignore this email and your password stays the same.`);
export const sendChanged = (to: string) => send(to, "Your hangnear password was changed", `The password for your hangnear account was just changed, and every device was signed out.\n\nIf this wasn't you, reset it now: ${SITE}/forgot`);
/** The stop link also works from the mail app's own unsubscribe button. */
export const sendWeekly = (to: string, subject: string, text: string, stop: string) => send(to, subject, text, { "List-Unsubscribe": `<${stop}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" });
