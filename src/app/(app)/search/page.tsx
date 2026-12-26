import type { Metadata } from "next";
import { SearchView } from "@/components/search";

export const metadata: Metadata = { title: "Search", description: "Search events and places near you." };
export default function Page() { return <SearchView />; }
