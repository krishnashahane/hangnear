import type { NextRequest } from "next/server";
import { getViewer } from "@/lib/auth";
import { chatAccess, markRead, page } from "@/lib/chat";
import { allow } from "@/lib/limit";
import { id } from "@/lib/validate";

const answer = (body: object, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } });

/** The latest messages, or those before one of them, for people who are coming and the host. */
export async function GET(request: NextRequest) {
  const me = await getViewer();
  if (!me) return answer({ error: "Please sign in first." }, 401);
  if (!(await allow("chat-read", me.id, 60, 60))) return answer({ error: "That's a lot at once. Please wait a little." }, 429);
  const e = await chatAccess(request.nextUrl.searchParams.get("event"), me.id);
  if (!e) return answer({ error: "This chat is closed." }, 404);
  const before = id.safeParse(request.nextUrl.searchParams.get("before"));
  if (!before.success) await markRead(e.id, me.id);
  return answer(await page(e.id, me.id, before.data));
}
