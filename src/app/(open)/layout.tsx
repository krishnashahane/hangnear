import Link from "next/link";
import { Mark } from "@/components/icons";

/** The only pages anyone can open without an account. No app menu, no events. */
export default function OpenLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="open">
      <header><Link href="/" className="open-brand"><Mark size={34} />hangnear</Link></header>
      <main id="main" tabIndex={-1}>{children}</main>
    </div>
  );
}
