import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { findEvent } from "@/lib/data";
import { maybeViewer, needViewer } from "@/lib/guard";

/**
 * Opening the address directly waits for the event, so a missing one gets a true 404.
 * Taps inside the app skip the wait: the page makes the same check itself a moment later.
 */
export default async function Layout({ children, params }: { children: React.ReactNode; params: Promise<{ id: string }> }) {
  const h = await headers();
  if (h.get("sec-fetch-mode") !== "cors") {
    // Guests may see the event itself. Its chat, guest list and door are for members.
    const alone = /^\/e\/[^/]+\/?(\?|$)/.test(h.get("x-path") ?? "");
    const [{ id }, me] = await Promise.all([params, alone ? maybeViewer() : needViewer()]);
    if (!(await findEvent(id, me?.id ?? null, me?.owner ?? false))) notFound();
  }
  return children;
}
