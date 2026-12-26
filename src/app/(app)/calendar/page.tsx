import type { Metadata } from "next";
import { CalendarView } from "@/components/calendar";

export const metadata: Metadata = { title: "Calendar", description: "See what is on near you, day by day." };
export default function Page() { return <CalendarView />; }
