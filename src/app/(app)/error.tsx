"use client";

import { Empty } from "@/components/cards";
import { useT } from "@/i18n/client";

export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  const t = useT();
  return <div className="narrow"><h1 className="sr">{t("Something went wrong")}</h1><Empty title={t("Something went wrong")}><p>{t("It's us, not you. Try again in a moment.")}</p><button type="button" className="btn" onClick={reset}>{t("Try again")}</button></Empty></div>;
}
