import "server-only";
import { cookies, headers } from "next/headers";
import { cache } from "react";
import { type Book, isLang, type Lang, preferred, speaker } from "./say";

const BOOKS: Record<Lang, () => Promise<Book>> = {
  en: async () => ({}),
  hi: async () => (await import("./hi")).default,
  mr: async () => (await import("./mr")).default,
  es: async () => (await import("./es")).default,
};
/** The language someone chose, or else the one their browser asks for. */
export const currentLang = cache(async (): Promise<Lang> => { const c = (await cookies()).get("lang")?.value; return isLang(c) ? c : preferred((await headers()).get("accept-language")); });
/** Texts for someone who isn't here, such as in an email. */
export const tFor = async (lang: string) => { const l = isLang(lang) ? lang : "en"; return speaker(l, await BOOKS[l]()); };
export const currentBook = cache(async () => BOOKS[await currentLang()]());
export const getT = cache(async () => speaker(await currentLang(), await currentBook()));
