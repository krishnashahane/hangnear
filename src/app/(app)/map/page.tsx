import type { Metadata } from "next";
import { MapPanel } from "@/components/map";
import { getT } from "@/i18n/server";

export async function generateMetadata(): Promise<Metadata> { const t = await getT(); return { title: t("Map"), description: t("Events and places on a live map.") }; }
export default function Page() { return <MapPanel />; }
