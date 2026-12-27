import "server-only";
import { cache } from "react";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getViewer } from "./auth";
import { unhurried } from "./open";

/** Posting, friends, chat and everything personal need an account. Anyone else goes to sign in, then comes back to where they were headed. */
export async function needViewer(next?: string) {
  next ??= (await headers()).get("x-path") ?? "/calendar";
  return (await getViewer()) ?? redirect(`/signin?next=${encodeURIComponent(next)}`);
}

/** For pages anyone may look at: the person, or null for a guest. Something copying the site is slowed down. */
export const maybeViewer = cache(async () => {
  const me = await getViewer();
  if (!me) await unhurried(); // counted once for each page, however many of its parts ask
  return me;
});
