import "server-only";
import { and, asc, desc, eq, lt, notExists, sql } from "drizzle-orm";
import { db } from "@/db";
import { splitPeople, splits, user } from "@/db/schema";
import { notBlocked, person } from "./people";
import type { SplitBrief, SplitPage } from "./types";
import { id as idSchema } from "./validate";

const inSplit = (me: string) => sql`(${splits.ownerId} = ${me} or exists (select 1 from ${splitPeople} where ${splitPeople.splitId} = ${splits.id} and ${splitPeople.userId} = ${me}))`;
export async function mySplits(me: string): Promise<SplitBrief[]> {
  const rows = await db.select({ id: splits.id, what: splits.what, mine: sql<boolean>`${splits.ownerId} = ${me}`, by: user.name,
    left: sql<number>`coalesce((select sum(amount)::int from split_people p where p.split_id = ${splits.id} and p.paid_at is null and (${splits.ownerId} = ${me} or p.user_id = ${me})), 0)` })
    .from(splits).innerJoin(user, eq(user.id, splits.ownerId)).where(and(inSplit(me), notBlocked(me, user.id))).orderBy(desc(splits.createdAt)).limit(40);
  return rows;
}
/** Whoever paid sees everyone's share. Anyone else sees only their own. */
export async function findSplit(id: string, me: string): Promise<SplitPage | null> {
  if (!idSchema.safeParse(id).success) return null;
  const [s] = await db.select({ id: splits.id, what: splits.what, total: splits.total, upi: splits.upi, by: person }).from(splits).innerJoin(user, eq(user.id, splits.ownerId)).where(and(eq(splits.id, id), inSplit(me), notBlocked(me, user.id)));
  if (!s) return null;
  const mine = s.by.id === me;
  const people = await db.select({ person, amount: splitPeople.amount, paid: sql<boolean>`${splitPeople.paidAt} is not null` }).from(splitPeople).innerJoin(user, eq(user.id, splitPeople.userId))
    .where(and(eq(splitPeople.splitId, id), mine ? undefined : eq(splitPeople.userId, me))).orderBy(asc(user.name));
  return { ...s, total: mine ? s.total : 0, mine, people };
}
/** Three months after it was made, or a month once everyone has paid. */
export const clearSplits = () => db.delete(splits).where(sql`${lt(splits.createdAt, sql`now() - interval '90 days'`)} or (${lt(splits.createdAt, sql`now() - interval '30 days'`)} and ${notExists(db.select({ x: splitPeople.userId }).from(splitPeople).where(and(eq(splitPeople.splitId, splits.id), sql`${splitPeople.paidAt} is null`)))})`);
