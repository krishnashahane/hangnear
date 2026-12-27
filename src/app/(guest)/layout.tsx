import Link from "next/link";
import { Mark } from "@/components/icons";
import { getT } from "@/i18n/server";

/** Pages anyone can read without an account. They never look at who is visiting. */
export default async function GuestLayout({ children }: { children: React.ReactNode }) {
  const t = await getT();
  return (
    <div className="open guest">
      <header><Link href="/" prefetch={false} className="open-brand"><Mark size={34} />hangnear</Link><Link href="/signin?next=/explore" prefetch={false} className="btn small">{t("Open hangnear")}</Link></header>
      <main id="main" tabIndex={-1}>{children}</main>
      <footer className="foot"><Link href="/credits" prefetch={false}>{t("Photo credits")}</Link><Link href="/privacy" prefetch={false}>{t("Privacy")}</Link><Link href="/terms" prefetch={false}>{t("Terms")}</Link></footer>
    </div>
  );
}
