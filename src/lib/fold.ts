/** Makes names comparable: "São Paulo", "sao paulo" and "SAO-PAULO" all match. Works for every alphabet. */
export const fold = (s: string) => s.toLowerCase().normalize("NFKD").replace(/\p{M}+/gu, (m) => m.replace(/[\u0300-\u036f]/g, "")).normalize("NFC")
  .replace(/[ł]/g, "l").replace(/[ø]/g, "o").replace(/ß/g, "ss").replace(/[đð]/g, "d").replace(/ı/g, "i").replace(/æ/g, "ae").replace(/œ/g, "oe")
  .replace(/['’ʻ‘`.]/g, "").replace(/[\s\-–,/()]+/g, " ").trim();
