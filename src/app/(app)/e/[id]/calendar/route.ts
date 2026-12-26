import { getViewer } from "@/lib/auth";
import { findEvent } from "@/lib/data";
import { SITE } from "@/lib/env";

const esc = (s: string) => s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r\n|\r|\n/g, "\\n");
const utc = (s: string) => s.replace(/[-:]|\.\d{3}/g, "");
/** Calendar files allow at most 75 bytes on a line. */
function fold(l: string) {
  const out: string[] = [];
  let now = "";
  for (const c of l) { if (Buffer.byteLength(now + c) > 73) { out.push(now); now = ""; } now += c; }
  return [...out, now].join("\r\n ");
}

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const me = await getViewer();
  if (!me) return new Response("Please sign in first", { status: 401 });
  const found = await findEvent((await params).id, me.id, false);
  if (!found) return new Response("Not found", { status: 404 });
  const { event: e } = found;
  const body = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//hangnear//events//EN", "BEGIN:VEVENT", `UID:${e.id}@hangnear`, `DTSTAMP:${utc(new Date().toISOString())}`,
    `DTSTART:${utc(e.startsAt)}`, `DTEND:${utc(e.endsAt)}`, `SUMMARY:${esc(e.title)}`, `LOCATION:${esc(`${e.venue}, ${e.address}`)}`, `DESCRIPTION:${esc(e.details)}`, `URL:${SITE}/e/${e.id}`, "END:VEVENT", "END:VCALENDAR", ""].map(fold).join("\r\n");
  return new Response(body, { headers: { "Content-Type": "text/calendar; charset=utf-8", "Content-Disposition": 'attachment; filename="hangnear-event.ics"', "Cache-Control": "no-store" } });
}
