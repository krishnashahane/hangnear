/* Written out by hand so the server and every browser print exactly the same text. */
const SIGN: Record<string, string> = { INR: "₹", USD: "$", EUR: "€", GBP: "£", JPY: "¥", KRW: "₩", AUD: "A$", CAD: "C$", NZD: "NZ$", BRL: "R$", MXN: "MX$", ILS: "₪", VND: "₫", PHP: "₱", NGN: "₦", UAH: "₴", TRY: "₺" };

export function price(n: number, currency: string, t = (s: string) => s) {
  if (n === 0) return t("Free");
  const s = String(n);
  const digits = currency === "INR" && s.length > 3
    ? `${s.slice(0, -3).replace(/\B(?=(\d\d)+$)/g, ",")},${s.slice(-3)}`
    : s.replace(/\B(?=(\d{3})+$)/g, ",");
  return SIGN[currency] ? SIGN[currency] + digits : `${currency} ${digits}`;
}
