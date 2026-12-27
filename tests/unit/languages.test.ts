import { expect, test } from "vitest";
import es from "@/i18n/es";
import hi from "@/i18n/hi";
import mr from "@/i18n/mr";
import { isLang, preferred, speaker } from "@/i18n/say";
import { longDay, relativeDay } from "@/lib/time";

const parts = (s: string) => (s.match(/\{\d\}/g) ?? []).sort().join();
test("every language has the same texts, each with the same parts to fill in", () => {
  for (const book of [hi, mr, es]) {
    expect(Object.keys(book).sort()).toEqual(Object.keys(hi).sort());
    for (const [en, text] of Object.entries(book)) { expect(text.trim(), en).not.toBe(""); expect(parts(text), en).toBe(parts(en)); }
  }
});
test("parts are filled in, never looked up or filled twice", () => {
  const t = speaker("hi", hi);
  expect(t("Today")).toBe("आज");
  expect(t("Posted by {0}", "Today {1}")).toBe("Today {1} ने पोस्ट किया");
  expect(t("Not in the book {0}", 3)).toBe("Not in the book 3");
  expect(t("constructor")).toBe("constructor");
});
test("a finished message from the server is recognised", () => {
  const t = speaker("es", es);
  expect(t.known("Please sign in first.")).toBe("Inicia sesión primero.");
  expect(t.known("Your account is locked for using a word that isn't allowed. Try again in 97 seconds.")).toBe("Tu cuenta está bloqueada por usar una palabra no permitida. Inténtalo en 97 segundos.");
  expect(t.known("Something nobody wrote down")).toBe("Something nobody wrote down");
  expect(speaker("en", {}).known("Anything")).toBe("Anything");
});
test("dates and the browser's own choice", () => {
  expect(longDay("2026-12-27")).toBe("Sunday, 27 December");
  expect(longDay("2026-12-27", speaker("es", es))).toBe("domingo, 27 de diciembre");
  expect(relativeDay("2026-12-28", "2026-12-27", speaker("mr", mr))).toBe("उद्या");
  expect(preferred("mr-IN,hi;q=0.8,en;q=0.5")).toBe("mr");
  expect(preferred("fr-FR,de")).toBe("en");
  expect(preferred(null)).toBe("en");
  for (const bad of ["__proto__", "constructor", "xx", 3, null]) expect(isLang(bad)).toBe(false);
});
