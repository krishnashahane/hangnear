import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AnswerLink } from "@/components/answer-link";
import { getViewer } from "@/lib/auth";
import { address, allow } from "@/lib/limit";
import { askByCode } from "@/lib/link-ask";
import { price } from "@/lib/money";
import { dayOf, whenRange } from "@/lib/time";
import { getT } from "@/i18n/server";

type Props = { params: Promise<{ code: string }> };
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const a = await askByCode((await params).code), t = await getT();
  if (!a) return { title: t("Down?"), robots: { index: false } };
  const title = t("{0} wants to go to {1}. You in?", a.from, a.title), description = `${whenRange(a, dayOf(new Date(), a.tz), t)}, ${a.venue}, ${a.city}`;
  return { title, description, robots: { index: false }, referrer: "no-referrer", openGraph: { siteName: "hangnear", type: "website", title, description, images: [{ url: a.photo }] }, twitter: { card: "summary_large_image", title, description, images: [a.photo] } };
}

/** Sent by WhatsApp or anything else. Whoever has the link can answer, without an account. */
export default async function Page({ params }: Props) {
  if (!(await allow("browse", `down:${await address()}`, 120, 60))) notFound();
  const { code } = await params, [a, me, t] = await Promise.all([askByCode(code), getViewer(), getT()]);
  if (!a) notFound();
  return (
    <>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img className="ask-photo" src={a.photo} alt={t("Photo for {0}", a.title)} width={640} height={400} />
      <h1>{t("{0} wants to go. You in?", a.from)}</h1>
      <p className="hint ask-facts"><b>{a.title}</b><br />{whenRange(a, dayOf(new Date(), a.tz), t)}<br />{a.venue}, {a.city} · {price(a.price, a.currency, t)}</p>
      {a.audience !== "all" && <p className="notice">{a.audience === "women" ? t("Women only") : t("Students only")}</p>}
      {a.yes > 0 && <p className="hint">{t(a.yes === 1 ? "{0} person is in" : "{0} people are in", a.yes)}</p>}
      {me?.id === a.fromId ? <p className="notice">{t("This is your own invite. Send the link to a friend.")}</p> : <AnswerLink code={code} from={a.from} name={me?.name.split(/\s+/)[0] ?? ""} />}
      <p className="ask-more"><Link className="link" href={`/e/${a.eventId}`} prefetch={false}>{t("See the event")}</Link></p>
    </>
  );
}
