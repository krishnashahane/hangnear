import type { Metadata } from "next";
import { SearchView } from "@/components/search";
import { getT } from "@/i18n/server";

export async function generateMetadata(): Promise<Metadata> { const t = await getT(); return { title: t("Search"), description: t("Search events and places near you.") }; }
export default function Page() { return <SearchView />; }
