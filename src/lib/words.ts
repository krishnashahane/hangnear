/* Words that can't be posted. Whole words only, so "Sussex", "Scunthorpe" and "classic" are fine. */
const ENDINGS = "(?:s|es|z|y|ed|er|ers|in|ing|ings)?";
/** Blocked with the usual endings too. */
const STEMS = `fuck motherfuck sex nude nudie porn porno cunt slut whore bitch shit bullshit wank blowjob handjob jizz boob titt tit dildo
  hooker milf bdsm fetish orgy orgie masturbat ejaculat hentai camgirl onlyfan fag faggot nigger nigga kike paki chink tranny retard
  rape rapist molest pedo pedophile paedophile incest bestiality asshole arsehole dickhead dickpic cocksuck bastard twat
  chutiya chutiye chutya madarchod maderchod behenchod bhenchod bhosdike bhosdi bhosadi gaandu gandu randi jhatu lauda lavda laude chinal`.split(/\s+/);
/** Blocked exactly as written. */
const EXACT = `sexual sexually sext sexting sexcam nudity pornhub pornography pornographic xvideos xnxx masturbate masturbation ejaculate
  pussy pussies penis vagina horny kys stfu wtf mc-bc चूतिया चूतिये मादरचोद बहनचोद भेनचोद भोसडीके रंडी गांडू लौड़ा झवाड्या`.split(/\s+/);
/** Blocked wherever they appear inside a word. */
const ANYWHERE = /f+u+c+k|m+a+d+a+r+c+h+o+d|b+h+e+n+c+h+o+d/;
const PHRASES = /\b(?:kill (?:yourself|urself|yourselves)|send (?:me )?(?:pics|nudes)|escort services?|happy ending massage)\b/;

const clean = (s: string) => s.normalize("NFKD").replace(/[\u0300-\u036f\u00ad\u200b-\u200f\u2060\ufeff]/g, "").normalize("NFC").toLowerCase();
const stretch = (w: string) => [...w].map((c) => `${c}+`).join(""); // also matches "fuuuck"
const BAD = new RegExp(`^(?:(?:${STEMS.map(stretch).join("|")})${ENDINGS}|${EXACT.map((w) => (/^[a-z]+$/.test(w) ? stretch(w) : clean(w))).join("|")})$`);
const LOOKALIKE: Record<string, string> = { "@": "a", "4": "a", "0": "o", "1": "i", "!": "i", "3": "e", "$": "s", "5": "s", "7": "t" };
const plain = (t: string) => t.replace(/[@401!3$57]/g, (c) => LOOKALIKE[c]!);
const LIST = [...STEMS.flatMap((w) => ["", "s", "es", "z", "y", "ed", "er", "ers", "in", "ing", "ings"].map((e) => w + e)), ...EXACT];

function bad(token: string) {
  const t = token.replace(/^[*!@$]+(?=\p{L})|[*!]+$/gu, (m) => (m.startsWith("$") || m.startsWith("@") ? m : ""));
  if (!/\p{L}/u.test(t)) return false; // prices and times
  if (t.includes("*")) { // "f**k"
    if (!/^[a-z0-9@$!*]{3,}$/.test(t)) return false;
    const shape = new RegExp(`^${plain(t).replace(/\*/g, "[a-z]")}$`);
    return LIST.some((w) => w.length === t.length && shape.test(w));
  }
  return [t, plain(t)].some((x) => BAD.test(x) || ANYWHERE.test(x));
}

/** The first word in the text that isn't allowed, as it was typed, or null. */
export function badWord(text: string): string | null {
  const s = clean(text);
  const phrase = PHRASES.exec(s.replace(/\s+/g, " "));
  if (phrase) return phrase[0];
  const tokens = s.match(/[\p{L}\p{M}\p{N}@$!*]+/gu) ?? [];
  const hit = tokens.find(bad);
  if (hit) return hit;
  // Letters spelled out one at a time: "f u c k", "s.e.x"
  for (const run of s.match(/(?<![\p{L}\p{N}])[\p{L}\d@$!*](?:[\s._\-/|,]+[\p{L}\d@$!*](?![\p{L}\p{N}])){2,}/gu) ?? []) {
    const joined = run.replace(/[\s._\-/|,]+/g, "");
    if (bad(joined)) return joined;
  }
  return null;
}
