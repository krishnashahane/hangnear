import { eq } from "drizzle-orm";
import { db } from "@/db";
import { orders } from "@/db/schema";
import { fromRazorpay } from "@/lib/pay";
import { settle } from "@/lib/tickets";

/** Razorpay tells us about a payment here. It sends the same message again until it gets a 200, and that is harmless. */
export async function POST(request: Request) {
  if (Number(request.headers.get("content-length") ?? 0) > 200_000) return new Response("Too large", { status: 413 });
  const raw = Buffer.from(await request.arrayBuffer());
  if (raw.length > 200_000 || !fromRazorpay(raw, request.headers.get("x-razorpay-signature"))) return new Response("Not found", { status: 404 });
  const m = JSON.parse(raw.toString()) as { event?: string; payload?: { payment_link?: { entity?: { id?: unknown } } } }, link = m.payload?.payment_link?.entity?.id;
  if (m.event === "payment_link.paid" && typeof link === "string") {
    const [o] = await db.select({ id: orders.id }).from(orders).where(eq(orders.linkId, link));
    if (o) await settle(o.id);
  }
  return new Response("ok");
}
