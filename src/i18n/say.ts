import { createElement, Fragment } from "react";

/* Text is written in English where it's used. A language is a list from that English to its own words; anything missing stays English. */
export const LANGS = { en: "English", hi: "हिन्दी", mr: "मराठी", es: "Español" } as const;
export type Lang = keyof typeof LANGS;
export type Book = Record<string, string>;
export const isLang = (s: unknown): s is Lang => typeof s === "string" && Object.hasOwn(LANGS, s);

type Bit = string | number;
/** `t("{0} of {1} going", 3, 10)`. Names and other people's words go in as numbered parts, never as text to look up. */
export type T = { (text: string, ...bits: Bit[]): string; lang: Lang; /** For a finished message from the server, which may have a name or number in it already. */ known: (text: string) => string; rich: (text: string, ...bits: React.ReactNode[]) => React.ReactNode[] };

const split = (s: string) => s.split(/\{(\d)\}/); // text, number, text, number…
export function speaker(lang: Lang, book: Book): T {
  const find = (s: string) => (Object.hasOwn(book, s) ? book[s]! : s);
  const t = ((text: string, ...bits: Bit[]) => split(find(text)).map((x, i) => (i % 2 ? String(bits[+x] ?? "") : x)).join("")) as T;
  t.lang = lang;
  let made: { k: string; like: RegExp }[] | undefined; // only worked out if a message needs it
  const shapes = () => made ??= Object.keys(book).filter((k) => /\{\d\}/.test(k) && /[a-z]{3}/i.test(k.replace(/\{\d\}/g, ""))).map((k) => ({ k, like: new RegExp(`^${split(k).map((x, i) => (i % 2 ? "(.{1,200})" : x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))).join("")}$`) }));
  t.known = (text) => {
    if (lang === "en" || Object.hasOwn(book, text)) return find(text);
    for (const { k, like } of shapes()) { const m = like.exec(text); if (m) { const bits: string[] = []; split(k).forEach((x, i) => { if (i % 2) bits[+x] = m[(i + 1) / 2]!; }); return t(k, ...bits); } }
    return text;
  };
  t.rich = (text, ...bits) => split(find(text)).map((x, i) => (i % 2 ? createElement(Fragment, { key: i }, bits[+x]) : x));
  return t;
}
/** Picks the first language on the browser's list that we have. */
export function preferred(accept: string | null): Lang {
  for (const p of (accept ?? "").slice(0, 200).split(",")) { const l = p.trim().slice(0, 2).toLowerCase(); if (isLang(l)) return l; }
  return "en";
}
