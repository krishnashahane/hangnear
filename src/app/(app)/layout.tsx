import { headers } from "next/headers";
import { after } from "next/server";
import { AppShell } from "@/components/shell";
import { StoreProvider } from "@/components/store";
import { eventsNear, reportCount, savedIds } from "@/lib/data";
import { tickSometimes, unread } from "@/lib/notices";
import { asksWaiting, following, friendsAt } from "@/lib/people";
import { maybeViewer } from "@/lib/guard";
import { placesAround } from "@/lib/outside";
import { dayOf } from "@/lib/time";
import { lockdown } from "@/lib/watch";
import { currentArea } from "@/lib/world";
import { getT } from "@/i18n/server";

export const metadata = { robots: { index: false } }; // search engines get the public pages instead

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const t = await getT();
  const viewer = await maybeViewer();
  const area = await currentArea();
  const [events, saved, waiting, { places, fresh }, asks, follows, news] = await Promise.all([
    eventsNear(area, viewer?.id ?? null), viewer ? savedIds(viewer.id) : [], viewer && viewer.role !== "member" ? reportCount() : 0, placesAround(area), viewer ? asksWaiting(viewer.id) : 0, viewer ? following(viewer.id) : [], viewer ? unread(viewer.id) : 0,
  ]);
  after(tickSometimes); // reminders also go out while people are using the app
  const withFriends = viewer ? await friendsAt(viewer.id, events.map((e) => e.id)) : {};
  const now = new Date().getTime();
  const me = viewer && { id: viewer.id, name: viewer.name, owner: viewer.owner, waiting, asks, unread: news };
  return (
    <StoreProvider data={{ area, fresh, events, places, saved, follows, withFriends, me, today: dayOf(now, area.tz), now }}>
      <AppShell nonce={(await headers()).get("x-nonce") ?? undefined}>{await lockdown() && <p className="notice" role="status"><b>{t("hangnear is paused for safety.")}</b> {t("You can look around, but nothing can be posted or changed right now.")}</p>}{children}</AppShell>
    </StoreProvider>
  );
}
