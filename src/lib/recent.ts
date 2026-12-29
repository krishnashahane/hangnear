/* What someone searched for lately. It stays in their own browser and is never sent to us. */
const KEY = "searches", NONE: string[] = [];
let last = "", now = NONE;
const heard = new Set<() => void>();
const read = () => { try { return localStorage.getItem(KEY) ?? ""; } catch { return ""; } };
const write = (all: string[]) => {
  try { if (all.length) localStorage.setItem(KEY, JSON.stringify(all)); else localStorage.removeItem(KEY); } catch { /* storage is off, so nothing is remembered */ }
  heard.forEach((f) => f());
};

/** Newest first. The same list object until it really changes, as React needs. */
export function recentSearches(): string[] {
  const raw = read();
  if (raw === last) return now;
  last = raw;
  try { const j: unknown = JSON.parse(raw || "[]"); now = Array.isArray(j) ? j.filter((x): x is string => typeof x === "string" && x.length <= 80).slice(0, 6) : NONE; } catch { now = NONE; }
  return now;
}
export const noSearches = () => NONE;
export const onSearches = (f: () => void) => { heard.add(f); addEventListener("storage", f); return () => { heard.delete(f); removeEventListener("storage", f); }; };
export function rememberSearch(text: string) {
  const q = text.trim().replace(/\s+/g, " ").slice(0, 80);
  if (q.length > 1) write([q, ...recentSearches().filter((x) => x.toLowerCase() !== q.toLowerCase())].slice(0, 6));
}
export const forgetSearches = () => write([]);
