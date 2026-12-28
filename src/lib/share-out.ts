/** Equal shares in paise that add up exactly. The odd paise go to whoever paid if they share too, or else one each to the first few. */
export function shareOut(total: number, others: number, withMe: boolean): number[] {
  const heads = others + (withMe ? 1 : 0), each = Math.floor(total / heads), odd = withMe ? 0 : total - each * heads;
  return Array.from({ length: others }, (_, i) => each + (i < odd ? 1 : 0));
}
/** Rupees as typed, in paise. Null if it isn't an amount. */
export function toPaise(s: string): number | null {
  const m = /^(\d{1,6})(?:\.(\d{1,2}))?$/.exec(s.trim().replace(/^₹\s*/, "").replaceAll(",", ""));
  return m ? Number(m[1]) * 100 + Number((m[2] ?? "").padEnd(2, "0")) : null;
}
export const rupees = (paise: number) => `₹${(paise / 100).toLocaleString("en-IN", { minimumFractionDigits: paise % 100 ? 2 : 0, maximumFractionDigits: 2 })}`;
/** Opens the payer's own UPI app with everything filled in. */
export const upiLink = (p: { upi: string; name: string; paise: number; what: string }) =>
  `upi://pay?${Object.entries({ pa: p.upi, pn: p.name, am: (p.paise / 100).toFixed(2), cu: "INR", tn: p.what.slice(0, 50) }).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join("&")}`;
