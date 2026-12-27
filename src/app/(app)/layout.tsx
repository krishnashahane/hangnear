import { headers } from "next/headers";
import { after } from "next/server";
import { AppShell } from "@/components/shell";
import { StoreProvider } from "@/components/store";
import { eventsNear, reportCount, savedIds } from "@/lib/data";
import { tickSometimes, unread } from "@/lib/notices";
import { asksWaiting, following, friendsAt } from "@/lib/people";
import { needViewer } from "@/lib/guard";
import { placesAround } from "@/lib/outside";
import { dayOf } from "@/lib/time";
import { lockdown } from "@/lib/watch";
import { currentArea } from "@/lib/world";
import { getT } from "@/i18n/server";

export const metadata = { robots: { index: false } }; // everything in here needs an account

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const t = await getT();
  const viewer = await needViewer();
  const area = await currentArea();
  const [events, saved, waiting, { places, fresh }, asks, follows, news] = await Promise.all([
    eventsNear(area, viewer.id), savedIds(viewer.id), viewer.role !== "member" ? reportCount() : 0, placesAround(area), asksWaiting(viewer.id), following(viewer.id), unread(viewer.id),
  ]);
  after(tickSometimes); // reminders also go out while people are using the app
  const withFriends = await friendsAt(viewer.id, events.map((e) => e.id));
  const now = new Date().getTime();
  const me = { id: viewer.id, name: viewer.name, owner: viewer.owner, waiting, asks, unread: news };
  return (
    <StoreProvider data={{ area, fresh, events, places, saved, follows, withFriends, me, today: dayOf(now, area.tz), now }}>
      <AppShell nonce={(await headers()).get("x-nonce") ?? undefined}>{await lockdown() && <p className="notice" role="status"><b>{t("hangnear is paused for safety.")}</b> {t("You can look around, but nothing can be posted or changed right now.")}</p>}{children}</AppShell>
    </StoreProvider>
  );
}
