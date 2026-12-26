import { desc } from "drizzle-orm";
import { db } from "@/db";
import { auditSeals } from "@/db/schema";
import { address, allow } from "@/lib/limit";

/** The latest signed statement about the audit log, for anyone. It gives a length and a hash, never what's in the log. */
export async function GET() {
  if (!(await allow("audit-read", await address(), 60, 60))) return Response.json({ error: "Please wait a little." }, { status: 429 });
  const [s] = await db.select().from(auditSeals).orderBy(desc(auditSeals.seq)).limit(1);
  return Response.json(s ? { seq: s.seq, hash: s.hash, at: s.at.toISOString(), key: s.key, signature: s.signature } : null, { headers: { "Cache-Control": "no-store" } });
}
