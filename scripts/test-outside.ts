/** Stand-ins for Wikipedia and the address service, so tests never depend on, or bother, the real ones. */
import { createServer } from "node:http";

const PLACES = [
  { pageid: 9232, title: "Eiffel Tower", description: "Tower in Paris, France", at: [48.8584, 2.2945], file: "Tour_Eiffel.jpg" },
  { pageid: 19004, title: "Louvre", description: "Art museum in Paris, France", at: [48.8611, 2.3364], file: "Louvre.jpg" },
  { pageid: 77777, title: "Example Bank", description: "French multinational bank", at: [48.87, 2.33], file: "Bank.jpg" },
  { pageid: 88888, title: "Old attack", description: "2015 terrorist attack at a theatre in Paris", at: [48.863, 2.37], file: "No.jpg" },
  { pageid: 55555, title: "Tuileries Garden", description: "Public garden in Paris, France", at: [48.8635, 2.327], file: "Tuileries.jpg" },
];
export const outside = (port: number) => createServer((q, r) => {
  const u = new URL(q.url!, "http://x"), p = u.searchParams;
  const send = (x: unknown) => { r.setHeader("content-type", "application/json"); r.end(JSON.stringify(x)); };
  if (u.pathname === "/api/") {
    const f = (name: string, lat: number, lng: number, more: object) => ({ geometry: { coordinates: [lng, lat] }, properties: { name, ...more } });
    if (/busy/.test(p.get("q")!)) { r.statusCode = 429; return void r.end(); }
    return send({ features: /rivoli/i.test(p.get("q")!) ? [f("Rue de Rivoli", 48.8606, 2.3376, { city: "Paris", country: "France", postcode: "75001" }), f("Bad", NaN, 1, {})] : [] });
  }
  const near = /nearcoord:15km,(-?[\d.]+),(-?[\d.]+)/.exec(p.get("gsrsearch") ?? "");
  if (near) return send({ query: { pages: PLACES.filter((x) => Math.abs(x.at[0]! - Number(near[1])) < 0.3 && Math.abs(x.at[1]! - Number(near[2])) < 0.3).map((x, i) => ({ index: i + 1, pageid: x.pageid, title: x.title, description: x.description, pageimage: x.file, thumbnail: { source: `https://upload.wikimedia.org/thumb/${x.file}` }, coordinates: [{ lat: x.at[0], lon: x.at[1] }] })) } });
  if (p.get("pageids")) return send({ query: { pages: [{ extract: "A famous <b>place</b> in Paris.", thumbnail: { source: "https://upload.wikimedia.org/big.jpg" } }] } });
  return send({ query: { pages: [{ imageinfo: [{ extmetadata: { Artist: { value: "<a href='x'>A. Photographer</a>" }, LicenseShortName: { value: "CC BY-SA 4.0" }, LicenseUrl: { value: "https://creativecommons.org/licenses/by-sa/4.0" } } }] }] } });
}).listen(port, "127.0.0.1");
