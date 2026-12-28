import type { Metadata } from "next";
import Link from "next/link";
import { LANDMARKS } from "@/lib/world-places";
import { PLACES } from "@/lib/places";
import { TYPICAL } from "@/lib/typical";

const CITIES = [["pune", "Pune"], ["mumbai", "Mumbai"], ["bengaluru", "Bengaluru"], ["delhi", "Delhi"]] as const;

export const metadata: Metadata = { title: "Photo credits" };
export default function Page() {
  return (
    <div className="narrow legal">
      <h1>Photo credits</h1>
      <p>Place photos are shared by their photographers on Wikimedia Commons. We resized and compressed each one, and small versions are cropped. Photos under a ShareAlike licence stay under that same licence. Place facts draw on Wikipedia and Wikidata.</p>
      <p>Maps are by <a className="link" href="https://openfreemap.org" target="_blank" rel="noopener noreferrer">OpenFreeMap</a> with data from <a className="link" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap contributors</a>.{process.env.NEXT_PUBLIC_MAPTILER_KEY && <> The satellite view is by <a className="link" href="https://www.maptiler.com/copyright/" target="_blank" rel="noopener noreferrer">MapTiler</a>, also with data from OpenStreetMap contributors.</>}</p>
      <p>Elsewhere, places and their descriptions come from <a className="link" href="https://en.wikipedia.org" target="_blank" rel="noopener noreferrer">Wikipedia</a>. Each place&apos;s page names its photographer and licence.</p>
      <p>Cities, towns, regions and countries come from <a className="link" href="https://www.geonames.org" target="_blank" rel="noopener noreferrer">GeoNames</a> (<a className="link" href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener noreferrer license">CC BY 4.0</a>). Street search is by <a className="link" href="https://photon.komoot.io" target="_blank" rel="noopener noreferrer">Photon</a>, using OpenStreetMap data.</p>
      <p>Pubs, bars, and many monuments come from OpenStreetMap, whose volunteers map the world. We have no photos of those, so each shows a real photo of another place of the same kind, and says so.</p>
      <section><h2>Front page</h2><ul>{LANDMARKS.map((p) => (
        <li key={p.id}>{p.name}: <a className="link" href={p.photo.source} target="_blank" rel="noopener noreferrer">{p.photo.author}</a>, {p.photo.licenseUrl ? <a className="link" href={p.photo.licenseUrl} target="_blank" rel="noopener noreferrer license">{p.photo.license}</a> : p.photo.license}, resized and cropped.</li>
      ))}</ul></section>
      <section><h2>Example photos</h2><ul>{Object.values(TYPICAL).flat().map((p) => (
        <li key={p.id}><a className="link" href={p.photo.source} target="_blank" rel="noopener noreferrer">{p.photo.author}</a>, {p.photo.licenseUrl ? <a className="link" href={p.photo.licenseUrl} target="_blank" rel="noopener noreferrer license">{p.photo.license}</a> : p.photo.license}, resized and cropped.</li>
      ))}</ul></section>
      {CITIES.map(([id, name]) => <section key={id}><h2>{name}</h2><ul>{PLACES.filter((p) => p.city === id).map((p) => (
        <li key={p.id}><Link className="link" href={`/p/${p.id}`}>{p.name}</Link>: <a className="link" href={p.credit.source} target="_blank" rel="noopener noreferrer">{p.credit.author}</a>, <a className="link" href={p.credit.licenseUrl} target="_blank" rel="noopener noreferrer license">{p.credit.license}</a></li>
      ))}</ul></section>)}
    </div>
  );
}
