import { eq } from "drizzle-orm";
import { db } from "@/db";
import { reports } from "@/db/schema";
import { getViewer } from "@/lib/auth";
import { myEvents, savedEvents } from "@/lib/data";

export async function GET() {
  const me = await getViewer();
  if (!me) return Response.json({ error: "Please sign in first." }, { status: 401 });
  const [posted, saved, sent] = await Promise.all([
    myEvents(me.id), savedEvents(me.id),
    db.select({ eventId: reports.eventId, reason: reports.reason, details: reports.details, createdAt: reports.createdAt }).from(reports).where(eq(reports.reporterId, me.id)),
  ]);
  return new Response(JSON.stringify({ name: me.name, email: me.email, posted, interested: saved.map((e) => ({ id: e.id, title: e.title, startsAt: e.startsAt })), reports: sent }, null, 2), {
    headers: { "Content-Type": "application/json", "Content-Disposition": 'attachment; filename="hangnear-my-data.json"', "Cache-Control": "no-store" },
  });
}
