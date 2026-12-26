import "server-only";
import { notFound, redirect } from "next/navigation";
import { getViewer } from "./auth";

export async function needViewer(next: string) {
  return (await getViewer()) ?? redirect(`/signin?next=${encodeURIComponent(next)}`);
}
/** Everyone else sees an ordinary "not found", so the page's existence isn't advertised. */
export async function needOwner() {
  const me = await getViewer();
  if (!me?.owner) notFound();
  return me;
}
