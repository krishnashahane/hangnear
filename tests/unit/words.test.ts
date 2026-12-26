import { expect, test } from "vitest";
import { badWord } from "@/lib/words";

test("blocks the words, and common ways to disguise them", () => {
  for (const s of ["fuck", "FUCKING great", "motherfucker", "fuuuuck", "f*ck", "f**k this", "n*des", "f***ing", "b*tches", "s*xy", "f u c k", "f.u.c.k", "s-e-x", "sex", "s3x party", "Sexy night", "nudes", "NUDE", "send me nudes", "p0rn", "$ex", "b!tch", "sh1t", "ｆｕｃｋ", "fu\u200bck", "fúck", "chutiya", "madarchod", "चूतिया", "kill yourself", "what a bitch!", "(sluts)", "#sex"])
    expect(badWord(s), s).not.toBeNull();
});
test("leaves ordinary words, places, names and numbers alone", () => {
  for (const s of ["Sussex and Essex walk", "Scunthorpe", "Classic bass class", "assemble at the assembly", "cocktail night", "Dick Smith", "Lund, Sweden", "shiitake mushrooms", "Titanic", "grape picking", "drapery", "therapist", "snigger", "Pakistan", "A55 road", "₹455 at 7:30!", "4x4 rally", "6 x 6", "Pornic, France", "Randy", "Nudge", "sextet", "A B C D", "5 * 5", "2*3*4", "a*b", "*free* entry", "Meet @ gate 4", "Shitake", "Hello! Yoga in the park, 6-8 AM.", "पुणे मध्ये चित्रकला"])
    expect(badWord(s), s).toBeNull();
});
test("stays quick on long, awkward text", () => {
  const t = performance.now();
  for (const s of ["f ".repeat(1000), "f".repeat(2000), "*".repeat(2000), "f*".repeat(1000), "a.".repeat(1000), "fuc".repeat(660)]) badWord(s);
  expect(performance.now() - t).toBeLessThan(300);
});
