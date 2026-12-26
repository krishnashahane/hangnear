import type { NextRequest } from "next/server";
import { getViewer } from "@/lib/auth";
import { chatAccess, lines } from "@/lib/chat";
import { allow } from "@/lib/limit";

const answer = (body: object, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } });

/** The latest messages, for people who are coming and the host. */
export async function GET(request: NextRequest) {
  const me = await getViewer();
  if (!me) return answer({ error: "Please sign in first." }, 401);
  if (!(await allow("chat-read", me.id, 60, 60))) return answer({ error: "That's a lot at once. Please wait a little." }, 429);
  const e = await chatAccess(request.nextUrl.searchParams.get("event"), me.id);
  return e ? answer({ lines: await lines(e.id, me.id) }) : answer({ error: "This chat is closed." }, 404);
}
