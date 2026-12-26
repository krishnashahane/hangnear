import { createHash, timingSafeEqual } from "node:crypto";
import { tick } from "@/lib/notices";
import { patrol } from "@/lib/watch";

export const maxDuration = 60;
const hash = (s: string) => createHash("sha256").update(s).digest();

/** Sends reminders. Called by a timer that knows the secret; without one it answers "not found". */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET ?? "";
  if (secret.length < 24 || !timingSafeEqual(hash(request.headers.get("authorization") ?? ""), hash(`Bearer ${secret}`))) return new Response("Not found", { status: 404 });
  const done = await tick();
  return Response.json({ ...done, ...(await patrol()) }, { headers: { "Cache-Control": "no-store" } });
}
