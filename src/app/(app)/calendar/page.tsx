import type { Metadata } from "next";
import { CalendarView } from "@/components/calendar";
import { getT } from "@/i18n/server";

export async function generateMetadata(): Promise<Metadata> { const t = await getT(); return { title: t("Calendar"), description: t("See what is on near you, day by day.") }; }
export default function Page() { return <CalendarView />; }
