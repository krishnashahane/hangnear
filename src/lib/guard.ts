import "server-only";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { getViewer } from "./auth";

/** Everything inside the app needs an account. Anyone else goes to sign in, then comes back to where they were headed. */
export async function needViewer(next?: string) {
  next ??= (await headers()).get("x-path") ?? "/calendar";
  return (await getViewer()) ?? redirect(`/signin?next=${encodeURIComponent(next)}`);
}
/** Everyone else sees an ordinary "not found", so the page's existence isn't advertised. */
export async function needOwner() {
  const me = await getViewer();
  if (!me?.owner) notFound();
  return me;
}
