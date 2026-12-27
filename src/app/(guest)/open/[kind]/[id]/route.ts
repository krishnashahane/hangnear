import { NextResponse } from "next/server";
import { openEventById, unhurried } from "@/lib/open";
import { storedPlace } from "@/lib/outside";
import { SITE } from "@/lib/env";
import { eventPath, placePath } from "@/lib/slug";
import { id as idSchema } from "@/lib/validate";

/** Sends links shared from inside the app, such as /e/…, on to the public page. */
export async function GET(_: Request, { params }: { params: Promise<{ kind: string; id: string }> }) {
  await unhurried();
  const { kind, id } = await params;
  const e = kind === "e" && idSchema.safeParse(id).success ? await openEventById(id) : null, p = kind === "p" ? await storedPlace(id) : null;
  const to = e ? eventPath(e) : p ? placePath(p) : "/events/gone"; // that page answers with a true 404
  return NextResponse.redirect(new URL(to, SITE), e || p ? 308 : 307);
}
