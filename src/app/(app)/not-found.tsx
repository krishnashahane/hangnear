import Link from "next/link";
import { Empty } from "@/components/cards";

export default function NotFound() {
  return <div className="narrow"><h1 className="sr">Not found</h1><Empty title="That's not here" photo="/places/marine-drive-s.webp"><p>It may have finished, moved or been taken down.</p><Link href="/explore" className="btn">See what is</Link></Empty></div>;
}
