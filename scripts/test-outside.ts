/** Stand-ins for Wikipedia, the address service and a mail server, so tests never depend on, or bother, the real ones. */
import { createServer } from "node:http";
import { PbfWriter } from "pbf";
import { createServer as listen } from "node:net";

const post: { to: string; text: string }[] = [];
/** Accepts mail and keeps it in memory. Read it at /mail?to= on the other port. */
export const mailbox = (port: number) => listen((s) => {
  let to = "", body = "", reading = false, rest = "";
  const say = (x: string) => s.write(`${x}\r\n`);
  say("220 test");
  s.on("error", () => {});
  s.on("data", (d) => {
    rest += d.toString();
    for (let i; (i = rest.indexOf("\r\n")) >= 0;) {
      const l = rest.slice(0, i); rest = rest.slice(i + 2);
      if (reading) {
        if (l !== ".") { body += `${l}\n`; continue; }
        const text = body.replace(/=\n/g, "").replace(/=([0-9A-F]{2})/g, (_, h: string) => String.fromCharCode(parseInt(h, 16)));
        post.push({ to, text }); reading = false; body = ""; say("250 ok");
      } else if (/^DATA/i.test(l)) { reading = true; say("354 go"); }
      else if (/^RCPT/i.test(l)) { to = /<(.*?)>/.exec(l)?.[1] ?? ""; say("250 ok"); }
      else if (/^QUIT/i.test(l)) { say("221 bye"); s.end(); }
      else say("250 ok");
    }
  });
}).listen(port, "127.0.0.1");

const PLACES = [
  { pageid: 9232, title: "Eiffel Tower", description: "Tower in Paris, France", at: [48.8584, 2.2945], file: "Tour_Eiffel.jpg" },
  { pageid: 19004, title: "Louvre", description: "Art museum in Paris, France", at: [48.8611, 2.3364], file: "Louvre.jpg" },
  { pageid: 77777, title: "Example Bank", description: "French multinational bank", at: [48.87, 2.33], file: "Bank.jpg" },
  { pageid: 88888, title: "Old attack", description: "2015 terrorist attack at a theatre in Paris", at: [48.863, 2.37], file: "No.jpg" },
  { pageid: 55555, title: "Tuileries Garden", description: "Public garden in Paris, France", at: [48.8635, 2.327], file: "Tuileries.jpg" },
];
/** One square of pretend map data: the same few places, spread around its middle. Numbers differ by square, as real ones do. */
const POIS = [["Test Arms", "pub", "beer"], ["Sample Bar", "bar", "bar"], ["Stand-in Monument", "monument", "monument"], ["", "bar", "bar"], ["Not a place we list", "bank", "bank"]];
function square(x: number, y: number) {
  const text = (v: string) => (_: unknown, w: PbfWriter) => w.writeStringField(1, v), keys = ["name", "subclass", "class", "rank"], values = [...new Set(POIS.flat())], w = new PbfWriter();
  w.writeMessage(3, (_, l) => {
    l.writeVarintField(15, 2); l.writeStringField(1, "poi");
    POIS.forEach((p, i) => l.writeMessage(2, (_, f) => {
      f.writeVarintField(1, ((x % 5000) * 50000 + (y % 5000) * 10 + i) * 10 + 1);
      f.writePackedVarint(2, p.flatMap((v, k) => [k, values.indexOf(v)]));
      f.writeVarintField(3, 1); f.writePackedVarint(4, [9, (1000 + i * 500) * 2, 2000 * 2]);
    }, null));
    for (const k of keys) l.writeStringField(3, k);
    for (const v of values) l.writeMessage(4, text(v), null);
    l.writeVarintField(5, 4096);
  }, null);
  return Buffer.from(w.finish());
}
/** A pretend Razorpay. A test "pays" a link by visiting /pretend/pay?link=, and can see what was sent at /pretend/seen?ref=. */
type Pretend = { id: string; status: string; reference_id: string; amount: number; amount_paid: number; currency: string; payments: { payment_id: string; status: string }[] | null; sent: unknown; refunds: { amount: number; reverse_all: boolean }[] };
const sales = new Map<string, Pretend>();
export const outside = (port: number) => createServer(async (q, r) => {
  const u = new URL(q.url!, "http://x"), p = u.searchParams;
  if (/^\/(v1|pretend)\//.test(u.pathname)) {
    const json = (x: unknown, status = 200) => { r.statusCode = status; r.setHeader("content-type", "application/json"); r.end(JSON.stringify(x)); }, n = String(sales.size + 1).padStart(8, "0");
    if (u.pathname === "/pretend/pay") { const l = sales.get(p.get("link")!)!; l.status = "paid"; l.amount_paid = Number(p.get("amount") ?? l.amount); l.payments = [{ payment_id: l.id.replace("plink", "pay"), status: "captured" }]; return json({}); }
    if (u.pathname === "/pretend/seen") return json([...sales.values()].find((l) => l.reference_id === p.get("ref")) ?? null);
    if (q.headers.authorization !== `Basic ${Buffer.from("rzp_test_madeup:made-up-for-tests").toString("base64")}`) return json({}, 401);
    let body = ""; for await (const c of q) body += c;
    const sent = body ? JSON.parse(body) : {}, [, , kind, id, what] = u.pathname.split("/");
    if (kind === "payment_links" && !id) { const l: Pretend = { id: `plink_${n}`, status: "created", reference_id: sent.reference_id, amount: sent.amount, amount_paid: 0, currency: "INR", payments: null, sent, refunds: [] }; sales.set(l.id, l); return json({ ...l, short_url: `https://rzp.io/i/${l.id}` }); }
    const l = sales.get(id!.replace("pay_", "plink_"));
    if (!l) return json({}, 400);
    if (what === "refund") { l.refunds.push(sent); return json({}); }
    return json(kind === "payments" ? { amount: l.amount_paid, amount_refunded: l.refunds.reduce((a, x) => a + x.amount, 0) } : l);
  }
  if (u.pathname === "/mail") { r.setHeader("content-type", "application/json"); r.end(JSON.stringify(post.filter((m) => m.to === p.get("to")).map((m) => m.text))); return; }
  const send = (x: unknown) => { r.setHeader("content-type", "application/json"); r.end(JSON.stringify(x)); };
  if (u.pathname === "/api/") {
    const f = (name: string, lat: number, lng: number, more: object) => ({ geometry: { coordinates: [lng, lat] }, properties: { name, ...more } });
    if (/busy/.test(p.get("q")!)) { r.statusCode = 429; return void r.end(); }
    // A pocket-sized Pune: the neighbourhood is known, the café in it isn't, and a shop elsewhere has a similar name.
    const q = p.get("q")!.toLowerCase(), pune = { city: "Pune", country: "India" };
    if (/^swargate/.test(q)) return send({ features: [f("Swargate", 18.4997, 73.8575, { ...pune, type: "house" }), f("Swargate", 18.501, 73.8585, { ...pune, type: "district" })] });
    if (/^tilak smarak/.test(q)) return send({ features: [f("Tilak Smarak Mobiles", 18.5, 73.8, { ...pune, type: "house" }), f("Tilak Smarak Ranga Mandir", 18.5089, 73.8492, { ...pune, type: "house", street: "Tilak Road" })] });
    if (/^tilak road/.test(q)) return send({ features: [f("Tilak Road", 18.5078, 73.8507, { ...pune, type: "street" })] });
    return send({ features: /rivoli/i.test(q) ? [f("Rue de Rivoli", 48.8606, 2.3376, { city: "Paris", country: "France", postcode: "75001" }), f("Bad", NaN, 1, {})] : [] });
  }
  if (u.pathname === "/planet") return send({ tiles: [`http://127.0.0.1:${port}/squares/{z}/{x}/{y}.pbf`] });
  const at = /^\/squares\/14\/(\d+)\/(\d+)\.pbf$/.exec(u.pathname);
  // Central Paris has pubs in it, and Pune and Mumbai do. Elsewhere the squares are empty, as at sea.
  if (at) { const [x, y] = [Number(at[1]), Number(at[2])], busy = [[8299, 5636], [11554, 7333], [11506, 7308]].some(([a, b]) => Math.abs(a! - x) < 6 && Math.abs(b! - y) < 6); r.statusCode = busy ? 200 : 204; return void r.end(busy ? square(x, y) : undefined); }
  const card = (x: (typeof PLACES)[number], i: number) => ({ index: i + 1, pageid: x.pageid, title: x.title, description: x.description, pageimage: x.file, thumbnail: { source: `https://upload.wikimedia.org/thumb/${x.file}` }, coordinates: [{ lat: x.at[0], lon: x.at[1] }] });
  if (p.get("titles")?.includes("|")) { const names = p.get("titles")!.split("|"); return send({ query: { pages: PLACES.filter((x) => names.includes(x.title)).map(card) } }); }
  const near = /nearcoord:15km,(-?[\d.]+),(-?[\d.]+)/.exec(p.get("gsrsearch") ?? "");
  if (near) return send({ query: { pages: PLACES.filter((x) => Math.abs(x.at[0]! - Number(near[1])) < 0.3 && Math.abs(x.at[1]! - Number(near[2])) < 0.3).map(card) } });
  // A search by name. "busy" is refused, as Wikipedia sometimes does.
  const name = p.get("gsrsearch");
  if (name === "busybusy") { r.statusCode = 429; return void r.end(); }
  if (name) return send({ query: { pages: PLACES.filter((x) => x.title.toLowerCase().includes(name)).map(card) } });
  if (p.get("pageids")) return send({ query: { pages: [{ extract: "A famous <b>place</b> in Paris.", thumbnail: { source: "https://upload.wikimedia.org/big.jpg" } }] } });
  return send({ query: { pages: [{ imageinfo: [{ extmetadata: { Artist: { value: "<a href='x'>A. Photographer</a>" }, LicenseShortName: { value: "CC BY-SA 4.0" }, LicenseUrl: { value: "https://creativecommons.org/licenses/by-sa/4.0" } } }] }] } });
}).listen(port, "127.0.0.1");
