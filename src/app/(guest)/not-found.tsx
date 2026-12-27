import Link from "next/link";
import { getT } from "@/i18n/server";

export default async function NotFound() {
  const t = await getT();
  return <div className="empty"><h1>{t("This page isn't here")}</h1><p>{t("The event may have finished or been removed.")}</p><Link className="btn" href="/">{t("Go to the start")}</Link></div>;
}
