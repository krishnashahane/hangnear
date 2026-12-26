import Link from "next/link";
import { Mark } from "@/components/icons";
import { Phones } from "@/components/phones";
import { PLACES } from "@/lib/places";
import { dayOf } from "@/lib/time";
import "./landing.css";

export default async function Home({ searchParams }: { searchParams: Promise<{ bye?: string }> }) {
  const { bye } = await searchParams;
  return (
    <div className="landing">
      <main id="main" tabIndex={-1}>
        <section className="pitch">
          <p className="wordmark"><Mark size={46} />hangnear</p>
          {bye === "1" && <p className="bye" role="status">Your account has been deleted.</p>}
          <h1>The world is out there. Go see it.</h1>
          <p className="lede">Events and places around you, on a calendar and a map. Any street, any city, any country. All you need is a free account.</p>
          <div className="cta"><Link href="/calendar" className="btn sun">Open hangnear</Link><Link href="/post" className="btn ghost">Post an event</Link></div>
          <p className="cities">Pune · Paris · Nairobi · New York · Suva · everywhere else</p>
        </section>
        <Phones places={PLACES.filter((p) => p.city === "pune")} today={dayOf(new Date(), "Asia/Kolkata")} />
      </main>
      <footer><Link href="/privacy">Privacy</Link><Link href="/terms">Terms</Link><Link href="/credits">Photo credits</Link><a href="https://github.com/krishnashahane/hangnear" target="_blank" rel="noopener noreferrer">Source code</a></footer>
    </div>
  );
}
