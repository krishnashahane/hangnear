import Link from "next/link";
import { Empty } from "@/components/cards";
import { getT } from "@/i18n/server";

export default async function NotFound() {
  const t = await getT();
  return <div className="narrow"><h1 className="sr">{t("Not found")}</h1><Empty title={t("That's not here")} photo="/places/marine-drive-s.webp"><p>{t("It may have finished, moved or been taken down.")}</p><Link href="/explore" className="btn">{t("See what is")}</Link></Empty></div>;
}
