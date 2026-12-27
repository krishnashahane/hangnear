"use client";

import { useParams } from "next/navigation";
import { EventView } from "@/components/event-view";
import { useStore } from "@/components/store";
import { useT } from "@/i18n/client";

/** The list already knows this event, so show it at once while the full page arrives. */
export default function Loading() {
  const t = useT();
  const { id } = useParams<{ id: string }>();
  const event = useStore().events.find((e) => e.id === id);
  return event ? <EventView event={event} pending /> : <div className="hero wait" role="status"><span className="sr">{t("Loading")}</span></div>;
}
