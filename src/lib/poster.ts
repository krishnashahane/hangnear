/** Turns the words on a poster into a first draft of an event. Everything it finds is shown to the person before anything is posted. */
export type PosterLine = { text: string; height: number };
export type PosterDraft = { title?: string; startsAt?: string; endsAt?: string; price?: string; venue?: string; address?: string; link?: string };

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const M = "(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)";
const two = (n: number) => String(n).padStart(2, "0");
const real = (y: number, m: number, d: number) => { const x = new Date(Date.UTC(y, m - 1, d)); return x.getUTCMonth() === m - 1 && x.getUTCDate() === d ? `${y}-${two(m)}-${two(d)}` : null; };

/** Days come before months, as in most of the world, unless `monthFirst` says it's from the United States. Without a year, it's the next time that day comes round. */
export function findDay(text: string, today: string, monthFirst = false): string | null {
  const s = text.toLowerCase(), year = Number(today.slice(0, 4));
  const settle = (d: number, m: number, y?: number) => {
    if (y) return real(y < 100 ? 2000 + y : y, m, d);
    const now = real(year, m, d);
    return now && now >= today ? now : real(year + 1, m, d);
  };
  const a = new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?[\\s,.-]*(?:of\\s+)?${M}\\b[\\s,.'’-]*(20\\d\\d)?`).exec(s);
  if (a) return settle(Number(a[1]), MONTHS.indexOf(a[2]!.slice(0, 3)) + 1, a[3] ? Number(a[3]) : undefined);
  const b = new RegExp(`\\b${M}[\\s,.-]*(\\d{1,2})(?:st|nd|rd|th)?\\b(?!\\s*(?:am|pm|:))[\\s,.'’-]*(20\\d\\d)?`).exec(s);
  if (b) return settle(Number(b[2]), MONTHS.indexOf(b[1]!.slice(0, 3)) + 1, b[3] ? Number(b[3]) : undefined);
  const c = /\b(\d{1,2})[/.-](\d{1,2})[/.-](20\d\d|\d\d)\b/.exec(s);
  return c ? settle(Number(c[monthFirst ? 2 : 1]), Number(c[monthFirst ? 1 : 2]), Number(c[3])) : null;
}

/** "7 pm", "7:30 PM - 10 PM", "19:00" and "7-9 pm". */
export function findTimes(text: string): [string, string | null] | null {
  const s = text.toLowerCase().replace(/\b([ap])\.\s?m\b\.?/g, "$1m"), CLOCK = "(\\d{1,2})(?:[:.](\\d\\d))?\\s*(am|pm)?";
  const at = (h: string, m = "00", half?: string) => { let n = Number(h); if (half ? n < 1 || n > 12 : n > 23) return null; if (Number(m) > 59) return null; if (half) n = (n % 12) + (half === "pm" ? 12 : 0); return `${two(n)}:${m}`; };
  for (const r of s.matchAll(new RegExp(`\\b${CLOCK}\\s*(?:-|–|—|to|till|until)\\s*${CLOCK}(?![\\d/])`, "g"))) {
    if (!r[6] && !(r[2] && r[5])) continue; // two bare numbers, such as an age range
    const a = at(r[1]!, r[2], r[3] ?? (r[6] && Number(r[1]) <= 12 ? (Number(r[1]) % 12 > Number(r[4]) % 12 && r[6] === "pm" ? "am" : r[6]) : undefined)), b = at(r[4]!, r[5], r[6]);
    if (a && b) return [a, b];
  }
  const one = /\b(\d{1,2})(?:[:.](\d\d))?\s*(am|pm)\b/.exec(s) ?? /\b(\d{1,2}):(\d\d)\b/.exec(s);
  const a = one && at(one[1]!, one[2], one[3]);
  return a ? [a, null] : null;
}

// "1,500", "1.500", "1,00,000" or "15", and then perhaps cents, which are dropped.
const SUM = "(\\d{1,3}(?:[.,]\\d{2,3})*[.,]\\d{3}|\\d{1,9})(?:[.,]\\d\\d)?(?![\\d])";
const FRONT = new RegExp(`(?:[₹$€£¥₩₺₫₱₦₴₪]|\\b(?:rs\\.?|inr|usd|eur|gbp|aud|cad|sgd|aed))\\s*${SUM}`, "i"), BACK = new RegExp(`(?<![\\d.,])${SUM}\\s*(?:\\/-|€|£|zł|(?:rupees|rs|kr)\\b)`, "i");
export function findPrice(text: string): string | null {
  const m = FRONT.exec(text) ?? BACK.exec(text);
  if (m) return String(Number(m[1]!.replace(/[.,]/g, "")));
  return /\b(?:free entry|entry free|free event|free admission|admission free)\b/i.test(text) ? "0" : null;
}

const LABEL = /^\W*(?:venue|location|place|where|at)\b\s*[:\-–@]\s*/i;
const letters = (s: string) => (s.match(/\p{L}/gu) ?? []).length;
const tidy = (s: string) => s.replace(/\s+/g, " ").replace(/^[^\p{L}\p{N}₹]+|[^\p{L}\p{N}!?)]+$/gu, "").trim();
const calm = (s: string) => (s === s.toUpperCase() && letters(s) > 4 ? s.toLowerCase().replace(/(^|[\s(-])\p{L}/gu, (x) => x.toUpperCase()) : s);

export function readPoster(lines: PosterLine[], today: string, monthFirst = false): PosterDraft {
  const rows = lines.map((l) => ({ ...l, text: l.text.replace(/\s+/g, " ").trim() })).filter((l) => letters(l.text) + (l.text.match(/\d/g) ?? []).length >= 2);
  const all = rows.map((r) => r.text).join("\n"), out: PosterDraft = {};
  const day = rows.map((r) => findDay(r.text, today, monthFirst)).find(Boolean) ?? null, times = rows.map((r) => findTimes(r.text)).find(Boolean) ?? null;
  if (day && day >= today) {
    const [from, to] = times ?? ["18:00", null], next = (d: string) => new Date(Date.parse(`${d}T12:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
    const end = to ?? `${two((Number(from.slice(0, 2)) + 2) % 24)}:${from.slice(3)}`;
    out.startsAt = `${day}T${from}`; out.endsAt = `${end > from ? day : next(day)}T${end}`;
  }
  const price = findPrice(all);
  if (price !== null) out.price = price;
  const link = /\b(?:https:\/\/)?((?:www\.)?[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:com|in|org|net|co|io|events)(?:\/[^\s]*)?)(?![\w@])/i.exec(all.replace(/\S+@\S+/g, " "));
  if (link) out.link = `https://${link[1]!.replace(/[.,)]+$/, "")}`;
  const v = rows.findIndex((r) => LABEL.test(r.text));
  if (v >= 0) {
    const parts = rows[v]!.text.replace(LABEL, "").split(",").map(tidy).filter(Boolean), after = rows[v + 1];
    if (parts[0]) out.venue = calm(parts[0]).slice(0, 80);
    const rest = parts.slice(1).join(", ") || (after && !findDay(after.text, today, monthFirst) && !findTimes(after.text) && findPrice(after.text) === null && !/www|http|@|\d{10}/i.test(after.text) ? tidy(after.text) : "");
    if (rest.length >= 4) out.address = calm(rest).slice(0, 160);
  }
  // The biggest words on a poster are its name. A second line of about the same size belongs to it.
  const names = rows.filter((r, i) => i !== v && letters(r.text) >= 4 && !findDay(r.text, today, monthFirst) && !findTimes(r.text) && findPrice(r.text) === null && !/www\.|https?:|@|\d{8,}/i.test(r.text));
  const top = names.reduce<PosterLine | null>((a, b) => (!a || b.height > a.height ? b : a), null);
  if (top) {
    const i = names.indexOf(top as (typeof names)[number]), near = names[i + 1], big = [top.text, ...(near && near.height > top.height * 0.8 ? [near.text] : [])];
    const title = calm(tidy(big.join(" "))).slice(0, 80);
    if (title.length >= 4) out.title = title;
  }
  return out;
}
