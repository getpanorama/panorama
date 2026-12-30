// SPDX-License-Identifier: Apache-2.0
// The CLDR fallback chain of a language tag, shared by every module that names things in many languages. It holds no
// locale list, so a small module can use it without pulling in a name table.
import { requireText } from "./input.js";

const traditionalChineseRegions = new Set(["TW", "HK", "MO"]);
const spainSpanishRegions = new Set(["ES", "EA", "IC", "GQ", "PH"]);
/** Legacy or macrolanguage codes and the code CLDR uses for them. */
export const legacyLanguages: Readonly<Record<string, string>> = { nb: "no", iw: "he", in: "id", ji: "yi", tl: "fil", mo: "ro" };

/**
 * The locales to try for a language tag, best first, following CLDR's fallbacks: the exact tag, then language and
 * script, then language and region, then Portuguese outside Brazil to `pt-PT`, Spanish in the Americas to `es-419`,
 * Chinese in Taiwan, Hong Kong and Macao to `zh-Hant`, then the language alone (always last). Not deduplicated.
 * @throws {TypeError} When `locale` is not a string.
 */
export function localeCandidates(locale: string): string[] {
  const all = requireText(locale, "locale").replace(/_/g, "-").split("-").filter(Boolean);
  // Extensions and private use ("fr-CA-u-nu-latn", "en-x-test") start at a one-letter subtag and do not name a locale.
  const singleton = all.findIndex((part, index) => index > 0 && part.length === 1);
  const parts = singleton === -1 ? all : all.slice(0, singleton);
  // Browsers still send legacy or macrolanguage tags: Norwegian Bokmål "nb", old Hebrew "iw", Indonesian "in", Tagalog "tl".
  const lower = (parts[0] ?? "").toLowerCase();
  // Object.hasOwn: "constructor" or "__proto__" must not reach Object.prototype.
  const language = Object.hasOwn(legacyLanguages, lower) ? legacyLanguages[lower]! : lower;
  if (parts.length) parts[0] = language;
  const script = parts.slice(1).find((part) => /^[a-z]{4}$/i.test(part));
  const region = parts.slice(1).find((part) => /^([a-z]{2}|\d{3})$/i.test(part))?.toUpperCase();
  // "en-Latn-GB" and "en-GB-oxendict" are British English: try the language with the region alone too.
  return [parts.join("-"), script ? `${language}-${script}` : "", region ? `${language}-${region}` : "", ...(language === "pt" && region && region !== "BR" ? ["pt-PT"] : []),
    ...(language === "es" && region && !spainSpanishRegions.has(region) ? ["es-419"] : []),
    ...(language === "zh" && !script && region && traditionalChineseRegions.has(region) ? ["zh-Hant"] : []),
    // Cantonese in mainland China and Singapore is written in Simplified script, as CLDR's likely subtags say.
    ...(language === "yue" && !script && (region === "CN" || region === "SG") ? ["yue-Hans"] : []), language];
}

/**
 * The first of `localeCandidates(locale)` that is one of `locales`, matching case-insensitively, as written in `locales`.
 * @throws {TypeError} When `locale` is not a string.
 */
export function resolveLocale(locales: Iterable<string>, locale: string): string | undefined {
  const candidates = localeCandidates(locale);
  const byLowerCase = new Map([...locales].map((key) => [key.toLowerCase(), key]));
  for (const candidate of candidates) {
    const found = candidate ? byLowerCase.get(candidate.toLowerCase()) : undefined;
    if (found) return found;
  }
  return undefined;
}

// Locales whose CLDR parent is the root, not the language: their text is in another script, so a missing
// "zh-Hant" name must not fall back to the Simplified "zh" one.
const scriptRoots = new Set(["zh-hant", "yue-hans", "sr-latn", "az-cyrl", "bs-cyrl", "uz-arab", "uz-cyrl", "pa-arab", "ms-arab", "ha-arab", "sd-deva", "ks-deva", "mn-mong", "shi-latn", "vai-latn", "ff-adlm"]);

/**
 * The key of `names` a language tag uses, by `localeCandidates`, matching keys case-insensitively. A tag in another
 * script (`"zh-TW"`, `"sr-Latn"`) does not fall back to the language alone, which is in the default script.
 * @returns A key of `names`, or `undefined` when none fits.
 * @throws {TypeError} When `locale` is not a string.
 */
export function pickLocale(names: Readonly<Record<string, unknown>>, locale: string): string | undefined {
  const keys = new Map(Object.keys(names).map((key) => [key.toLowerCase(), key]));
  const candidates = localeCandidates(locale);
  let otherScript = false;
  for (const [index, candidate] of candidates.entries()) {
    if (!candidate) continue;
    const lower = candidate.toLowerCase();
    if (index === candidates.length - 1 && otherScript) return undefined;
    const found = keys.get(lower);
    if (found) return found;
    if (scriptRoots.has(lower)) otherScript = true;
  }
  return undefined;
}
