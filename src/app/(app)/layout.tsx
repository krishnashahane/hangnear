import { cookies, headers } from "next/headers";
import { AppShell } from "@/components/shell";
import { StoreProvider } from "@/components/store";
import { getViewer } from "@/lib/auth";
import { CITIES, cityById } from "@/lib/catalog";
import { cityEvents, reviewCount, savedIds } from "@/lib/data";
import { placesIn } from "@/lib/places";
import { dayOf } from "@/lib/time";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const city = cityById((await cookies()).get("city")?.value) ?? CITIES[0]!;
  const viewer = await getViewer();
  const [events, saved, waiting] = await Promise.all([
    cityEvents(city.id), viewer ? savedIds(viewer.id) : [], viewer?.owner ? reviewCount() : 0,
  ]);
  const now = new Date();
  const me = viewer && { name: viewer.name, owner: viewer.owner, waiting };
  return (
    <StoreProvider data={{ city, events, places: placesIn(city.id), saved, me, today: dayOf(now), now: now.getTime() }}>
      <AppShell nonce={(await headers()).get("x-nonce") ?? undefined}>{children}</AppShell>
    </StoreProvider>
  );
}
