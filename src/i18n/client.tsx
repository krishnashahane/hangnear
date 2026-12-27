"use client";

import { createContext, use, useMemo, useTransition } from "react";
import { setLang } from "./actions";
import { type Book, type Lang, LANGS, speaker } from "./say";

const Ctx = createContext(speaker("en", {}));
/** Only the chosen language is sent to the browser. */
export function Words({ lang, book, children }: { lang: Lang; book: Book; children: React.ReactNode }) {
  return <Ctx value={useMemo(() => speaker(lang, book), [lang, book])}>{children}</Ctx>;
}
export const useT = () => use(Ctx);

/** Each language is written in its own words, so anyone can find theirs. */
export function LangPicker() {
  const t = useT(), [busy, start] = useTransition();
  return (
    <label className="lang"><span>{t("Language")}</span>
      <select value={t.lang} disabled={busy} onChange={(e) => { const to = e.target.value; start(async () => { await setLang(to).catch(() => {}); }); }}>
        {Object.entries(LANGS).map(([id, name]) => <option key={id} value={id} lang={id}>{name}</option>)}
      </select>
    </label>
  );
}
