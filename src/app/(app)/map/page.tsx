import type { Metadata } from "next";
import { MapPanel } from "@/components/map";

export const metadata: Metadata = { title: "Map", description: "Events and places on a live map." };
export default function Page() { return <MapPanel />; }
