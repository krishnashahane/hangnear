import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { getViewer } from "@/lib/auth";
import { findEvent } from "@/lib/data";

/**
 * Opening the address directly waits for the event, so a missing one gets a true 404.
 * Taps inside the app skip the wait: the page makes the same check itself a moment later.
 */
export default async function Layout({ children, params }: { children: React.ReactNode; params: Promise<{ id: string }> }) {
  if ((await headers()).get("sec-fetch-mode") !== "cors") {
    const [{ id }, me] = await Promise.all([params, getViewer()]);
    if (!(await findEvent(id, me?.id ?? null, me?.owner ?? false))) notFound();
  }
  return children;
}
