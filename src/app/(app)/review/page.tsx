import type { Metadata } from "next";
import { ReviewView } from "@/components/review";
import { openReports, reviewQueue } from "@/lib/data";
import { needOwner } from "@/lib/guard";

export const metadata: Metadata = { title: "Review queue", robots: { index: false } };
export default async function Page() {
  await needOwner();
  const [queue, reports] = await Promise.all([reviewQueue(), openReports()]);
  return <ReviewView queue={queue} reports={reports} />;
}
