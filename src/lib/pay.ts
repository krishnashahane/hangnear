import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";

const KEY = process.env.RAZORPAY_KEY_ID ?? "", SECRET = process.env.RAZORPAY_KEY_SECRET ?? "", HOOK = process.env.RAZORPAY_WEBHOOK_SECRET ?? "";
/** Tickets can be sold only once all three keys are set. */
export const ticketsOn = !!KEY && !!SECRET && HOOK.length >= 16;
/** A stand-in is possible in tests, never on the live site. */
const API = process.env.VERCEL !== "1" && process.env.RAZORPAY_URL || "https://api.razorpay.com";
/** What hangnear keeps, in percent. Razorpay's own charge comes out of this. */
const cut = Number(process.env.TICKET_FEE_PERCENT ?? 5);
export const feeOf = (paise: number) => Math.round((paise * (cut >= 0 && cut <= 30 ? cut : 5)) / 100);

async function ask<T>(path: string, body?: object): Promise<T> {
  const r = await fetch(`${API}/v1/${path}`, { method: body ? "POST" : "GET", redirect: "error", cache: "no-store", signal: AbortSignal.timeout(12_000),
    headers: { Authorization: `Basic ${Buffer.from(`${KEY}:${SECRET}`).toString("base64")}`, ...(body && { "Content-Type": "application/json" }) }, body: body && JSON.stringify(body) });
  if (!r.ok) throw new Error(`payments answered ${r.status}`); // never the answer itself, which can name people
  return await r.json() as T;
}
const isId = (kind: string, v: unknown): v is string => typeof v === "string" && new RegExp(`^${kind}_[A-Za-z0-9]{6,40}$`).test(v);

export type Link = { id: string; status: string; reference_id: string; amount: number; amount_paid: number; currency: string; payments: { payment_id: string; status: string }[] | null };
/** The host's part waits with Razorpay until a day after the event, so there's always money to give back if it's cancelled. */
export async function makeLink(o: { id: string; amount: number; fee: number; account: string; title: string; back: string; expires: Date; release: Date }) {
  const l = await ask<{ id: unknown; short_url: unknown }>("payment_links", {
    amount: o.amount, currency: "INR", accept_partial: false, reference_id: o.id, description: `Ticket: ${o.title}`.slice(0, 200), expire_by: Math.floor(o.expires.getTime() / 1000), reminder_enable: false, notify: { sms: false, email: false },
    callback_url: o.back, callback_method: "get", options: { order: { transfers: [{ account: o.account, amount: o.amount - o.fee, currency: "INR", on_hold: true, on_hold_until: Math.floor(o.release.getTime() / 1000) }] } },
  });
  const u = typeof l.short_url === "string" ? new URL(l.short_url) : null;
  if (!isId("plink", l.id) || !u || !(u.protocol === "https:" && /(^|\.)(rzp\.io|razorpay\.com)$/.test(u.hostname))) throw new Error("payments sent an odd link");
  return { id: l.id, url: u.href };
}
export const readLink = (id: string) => ask<Link>(`payment_links/${encodeURIComponent(id)}`);
/** Gives everything back, once: Razorpay is asked first whether it already did. */
export async function giveBack(paymentId: string, amount: number) {
  if (!isId("pay", paymentId)) throw new Error("not a payment");
  const p = await ask<{ amount: number; amount_refunded?: number }>(`payments/${paymentId}`);
  if ((p.amount_refunded ?? 0) >= amount) return;
  if (p.amount !== amount || p.amount_refunded) throw new Error("refund amounts differ");
  await ask(`payments/${paymentId}/refund`, { amount, reverse_all: true });
}
/** Whether a message really came from Razorpay. Checked against the exact bytes received. */
export function fromRazorpay(raw: Buffer, signature: string | null) {
  if (!ticketsOn || !signature || !/^[0-9a-f]{64}$/.test(signature)) return false;
  return timingSafeEqual(createHmac("sha256", HOOK).update(raw).digest(), Buffer.from(signature, "hex"));
}
