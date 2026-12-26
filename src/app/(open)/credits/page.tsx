import type { Metadata } from "next";
import Link from "next/link";
import { CITIES } from "@/lib/catalog";
import { placesIn } from "@/lib/places";

export const metadata: Metadata = { title: "Photo credits" };
export default function Page() {
  return (
    <div className="narrow legal">
      <h1>Photo credits</h1>
      <p>Place photos are shared by their photographers on Wikimedia Commons. We resized and compressed each one, and small versions are cropped. Photos under a ShareAlike licence stay under that same licence. Place facts draw on Wikipedia and Wikidata.</p>
      <p>Maps are by <a className="link" href="https://openfreemap.org" target="_blank" rel="noopener noreferrer">OpenFreeMap</a> with data from <a className="link" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap contributors</a>.</p>
      {CITIES.map((c) => <section key={c.id}><h2>{c.name}</h2><ul>{placesIn(c.id).map((p) => (
        <li key={p.id}><Link className="link" href={`/p/${p.id}`}>{p.name}</Link>: <a className="link" href={p.photo.source} target="_blank" rel="noopener noreferrer">{p.photo.author}</a>, <a className="link" href={p.photo.licenseUrl} target="_blank" rel="noopener noreferrer license">{p.photo.license}</a></li>
      ))}</ul></section>)}
    </div>
  );
}
