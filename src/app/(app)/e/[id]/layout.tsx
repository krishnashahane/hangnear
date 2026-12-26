import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { findEvent } from "@/lib/data";
import { needViewer } from "@/lib/guard";

/**
 * Opening the address directly waits for the event, so a missing one gets a true 404.
 * Taps inside the app skip the wait: the page makes the same check itself a moment later.
 */
export default async function Layout({ children, params }: { children: React.ReactNode; params: Promise<{ id: string }> }) {
  if ((await headers()).get("sec-fetch-mode") !== "cors") {
    const [{ id }, me] = await Promise.all([params, needViewer()]);
    if (!(await findEvent(id, me.id, me.owner))) notFound();
  }
  return children;
}
