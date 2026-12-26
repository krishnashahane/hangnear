import type { Metadata } from "next";
import { ExploreView } from "@/components/explore";

export const metadata: Metadata = { title: "Explore", description: "Upcoming, popular and free things to do." };
export default function Page() { return <ExploreView />; }
