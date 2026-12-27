import { stopWeekly, whose } from "@/lib/weekly";

/** The unsubscribe button built into mail apps. The signed link is the only thing it needs, and all it can do is stop the email. */
export async function POST(request: Request) {
  const id = whose(new URL(request.url).searchParams.get("token"));
  if (!id) return new Response("Not found", { status: 404 });
  await stopWeekly(id);
  return new Response("Stopped", { headers: { "Cache-Control": "no-store" } });
}
