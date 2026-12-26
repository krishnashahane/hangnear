import { headers } from "next/headers";
import { AppShell } from "@/components/shell";
import { StoreProvider } from "@/components/store";
import { eventsNear, reportCount, savedIds } from "@/lib/data";
import { needViewer } from "@/lib/guard";
import { placesAround } from "@/lib/outside";
import { dayOf } from "@/lib/time";
import { currentArea } from "@/lib/world";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const viewer = await needViewer();
  const area = await currentArea();
  const [events, saved, waiting, { places, fresh }] = await Promise.all([
    eventsNear(area), savedIds(viewer.id), viewer.owner ? reportCount() : 0, placesAround(area),
  ]);
  const now = new Date().getTime();
  const me = { name: viewer.name, owner: viewer.owner, waiting };
  return (
    <StoreProvider data={{ area, fresh, events, places, saved, me, today: dayOf(now, area.tz), now }}>
      <AppShell nonce={(await headers()).get("x-nonce") ?? undefined}>{children}</AppShell>
    </StoreProvider>
  );
}
