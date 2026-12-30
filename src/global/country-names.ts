// SPDX-License-Identifier: Apache-2.0
// Country, currency and language names in about a hundred languages, from Unicode CLDR. Importing this module loads no
// country records and no name file: each kind and language is its own chunk, loaded by the first call that asks for it.
import { countryNameLoaders, currencyNameLoaders, languageNameLoaders } from "./country-name-loaders.js";
import { freezeSnapshot } from "../shared/immutable.js";
import { requireText } from "../shared/input.js";

/** Country names of one language, by ISO alpha-2 code. Codes the language does not name are left out. */
export type CountryNames = Readonly<Record<string, string>>;
/** Currency names of one language, by ISO 4217 code (`"BRL"`). */
export type CurrencyNames = Readonly<Record<string, string>>;
/** Language names of one language, by base ISO 639 code (`"pt"`). */
export type LanguageNames = Readonly<Record<string, string>>;

/** The CLDR locales that have names, sorted: `"de"`, `"pt"` (Brazilian Portuguese), `"pt-PT"`, `"zh-Hant"`, … The same for every kind. */
export const countryNameLocales: readonly string[] = Object.freeze(Object.keys(countryNameLoaders));

const byLowerCase = new Map(countryNameLocales.map((locale) => [locale.toLowerCase(), locale]));
const traditionalChineseRegions = new Set(["TW", "HK", "MO"]);
const spainSpanishRegions = new Set(["ES", "EA", "IC", "GQ", "PH"]);

const legacyLanguages: Readonly<Record<string, string>> = { nb: "no", iw: "he", in: "id", ji: "yi", tl: "fil", mo: "ro" };

/**
 * The supported locale a language tag uses, following CLDR's fallbacks: the exact tag, then language and script,
 * then Portuguese outside Brazil to `pt-PT`, Spanish in the Americas to `es-419`, Chinese in Taiwan, Hong Kong and
 * Macao to `zh-Hant`, then the language alone.
 * @param locale A BCP 47 tag such as `"pt-BR"`, `"en_US"`, `"zh-TW"` or `"sr-Latn-RS"` (case-insensitive).
 * @returns One of `countryNameLocales`, or `undefined` when the language has no names.
 * @throws {TypeError} When `locale` is not a string.
 * @example resolveCountryNameLocale("pt-AO") // "pt-PT"
 */
export function resolveCountryNameLocale(locale: string): string | undefined {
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
  const candidates = [parts.join("-"), script ? `${language}-${script}` : "", region ? `${language}-${region}` : "", ...(language === "pt" && region && region !== "BR" ? ["pt-PT"] : []),
    ...(language === "es" && region && !spainSpanishRegions.has(region) ? ["es-419"] : []),
    ...(language === "zh" && !script && region && traditionalChineseRegions.has(region) ? ["zh-Hant"] : []),
    // Cantonese in mainland China and Singapore is written in Simplified script, as CLDR's likely subtags say.
    ...(language === "yue" && !script && (region === "CN" || region === "SG") ? ["yue-Hans"] : []), language];
  for (const candidate of candidates) {
    const found = candidate ? byLowerCase.get(candidate.toLowerCase()) : undefined;
    if (found) return found;
  }
  return undefined;
}

type Loaders = Readonly<Record<string, () => Promise<{ default: unknown }>>>;
const loaded = new Map<string, Promise<Readonly<Record<string, string>>>>();

function loadNames(kind: string, loaders: Loaders, locale: string): Promise<Readonly<Record<string, string>> | undefined> {
  // A bad argument rejects the promise, like every other failure here, instead of throwing before it exists.
  let resolved: string | undefined;
  try { resolved = resolveCountryNameLocale(locale); } catch (error) { return Promise.reject(error); }
  const load = resolved ? loaders[resolved] : undefined;
  if (!resolved || !load) return Promise.resolve(undefined);
  const key = `${kind}:${resolved}`;
  let pending = loaded.get(key);
  if (!pending) {
    pending = load().then((module) => freezeSnapshot(module.default as Record<string, string>) as Readonly<Record<string, string>>);
    pending.catch(() => loaded.delete(key));
    loaded.set(key, pending);
  }
  return pending;
}

/**
 * Loads the country names of one language, without loading the other languages.
 * @param locale A BCP 47 tag, resolved with `resolveCountryNameLocale`.
 * @returns A promise of frozen names by ISO alpha-2 code, or of `undefined` when the language has no names.
 * @throws {TypeError} When `locale` is not a string.
 * @example (await loadCountryNames("de"))?.BR // "Brasilien"
 */
export function loadCountryNames(locale: string): Promise<CountryNames | undefined> {
  return loadNames("country", countryNameLoaders, locale);
}

/**
 * Loads the currency names of one language: the ISO 4217 codes the countries use.
 * @param locale A BCP 47 tag, resolved with `resolveCountryNameLocale`.
 * @returns A promise of frozen names by currency code, or of `undefined` when the language has no names.
 * @throws {TypeError} When `locale` is not a string.
 * @example (await loadCurrencyNames("ja"))?.BRL // "ブラジル レアル"
 */
export function loadCurrencyNames(locale: string): Promise<CurrencyNames | undefined> {
  return loadNames("currency", currencyNameLoaders, locale);
}

/**
 * Loads the language names of one language: the base ISO 639 codes the countries list. Rare languages CLDR does not
 * name in that language are left out.
 * @param locale A BCP 47 tag, resolved with `resolveCountryNameLocale`.
 * @returns A promise of frozen names by language code, or of `undefined` when the language has no names.
 * @throws {TypeError} When `locale` is not a string.
 * @example (await loadLanguageNames("es"))?.pt // "portugués"
 */
export function loadLanguageNames(locale: string): Promise<LanguageNames | undefined> {
  return loadNames("language", languageNameLoaders, locale);
}

/**
 * The name of a currency in one language.
 * @param code ISO 4217 code, case-insensitive: `"BRL"`.
 * @param locale A BCP 47 tag, resolved with `resolveCountryNameLocale`.
 * @returns A promise of the name, or of `undefined` for a code no country uses or a language without names.
 * @throws {TypeError} When an argument is not a string.
 * @example await getCurrencyName("EUR", "pt-BR") // "Euro"
 */
export async function getCurrencyName(code: string, locale: string): Promise<string | undefined> {
  const wanted = requireText(code, "code").toUpperCase();
  const names = await loadCurrencyNames(locale);
  return names && Object.hasOwn(names, wanted) ? names[wanted] : undefined;
}

/**
 * The name of a language in another language. A tag with a region or script uses its base language: `"pt-BR"` is `"pt"`.
 * @param code ISO 639 code or BCP 47 tag, case-insensitive: `"pt"`, `"pt-BR"`, `"zh-Hant"`.
 * @param locale A BCP 47 tag for the language of the answer, resolved with `resolveCountryNameLocale`.
 * @returns A promise of the name, or of `undefined` for a language no country lists, a rare one CLDR does not name, or a locale without names.
 * @throws {TypeError} When an argument is not a string.
 * @example await getLanguageName("ja", "pt-BR") // "japonês"
 */
export async function getLanguageName(code: string, locale: string): Promise<string | undefined> {
  const wanted = requireText(code, "code").replace(/_/g, "-").split("-")[0]!.toLowerCase();
  const names = await loadLanguageNames(locale);
  if (!names) return undefined;
  if (Object.hasOwn(names, wanted)) return names[wanted];
  // Legacy codes ("iw" for Hebrew, "in" for Indonesian) name the same language as their current code.
  const current = Object.hasOwn(legacyLanguages, wanted) ? legacyLanguages[wanted]! : undefined;
  return current && Object.hasOwn(names, current) ? names[current] : undefined;
}

/**
 * The name of a country or area in one language. Takes the ISO alpha-2 code only, so this module loads no country
 * records; for another code, pass `getCountry(code)?.codes.iso2` from `@getpanorama/data/global/countries`.
 * @param code ISO alpha-2 code, case-insensitive: `"DE"` or `"de"`.
 * @param locale A BCP 47 tag, resolved with `resolveCountryNameLocale`.
 * @returns A promise of the name, or of `undefined` for an unknown country, a language without names or a code it does not name.
 * @throws {TypeError} When an argument is not a string.
 * @example await getCountryName("DE", "ja") // "ドイツ"
 */
export async function getCountryName(code: string, locale: string): Promise<string | undefined> {
  const wanted = requireText(code, "code").toUpperCase();
  const names = await loadCountryNames(locale);
  return names && Object.hasOwn(names, wanted) ? names[wanted] : undefined;
}

// The Turkish dotless "ı" folds to "i", so "ırak" finds Irak like "IRAK" does; straight and curly apostrophes match
// ("Côte d'Ivoire" finds CLDR's "Côte d’Ivoire"), and NFKD folds fullwidth letters.
const normalize = (value: string) => value.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[\u2018\u2019\u02bc`´]/g, "'").trim().toLocaleLowerCase("en").replace(/ı/g, "i");

/**
 * Finds the ISO alpha-2 code of a country by its exact name in one language, ignoring case and accents.
 * @param name The name as people write it in that language: `"Alemanha"`, `"Deutschland"`, `"ドイツ"`.
 * @param locale A BCP 47 tag, resolved with `resolveCountryNameLocale`.
 * @returns A promise of the ISO alpha-2 code, or of `undefined` when no name matches.
 * @throws {TypeError} When an argument is not a string.
 * In English it also takes the older names GeoNames and Natural Earth use (`"Turkey"`, `"Ivory Coast"`,
 * `"Czech Republic"`) and the ISO alpha-3 code (`"USA"`); those load the country catalog on the first miss.
 * @example await findCountryCodeByName("alemanha", "pt-BR") // "DE"
 */
export async function findCountryCodeByName(name: string, locale: string): Promise<string | undefined> {
  const wanted = normalize(requireText(name, "name"));
  const names = await loadCountryNames(locale);
  if (!names || !wanted) return undefined;
  const exact = Object.keys(names).find((code) => normalize(names[code]!) === wanted);
  if (exact || resolveCountryNameLocale(locale)?.split("-")[0] !== "en") return exact;
  // CLDR's English short forms ("St. Lucia", "Bosnia & Herzegovina", "Myanmar (Burma)") also answer to the spelled-out
  // names people and `getCountry` use: "Saint Lucia", "Bosnia and Herzegovina", "Myanmar" or "Burma".
  const english = (value: string) => normalize(value).replace(/\s*&\s*/g, " and ").replace(/\bst(?:\.\s*|\s+)/g, "saint ");
  const spelled = english(name);
  // A regional English ("en-GB") also answers to the base English names that `getCountry` returns.
  const base = await loadCountryNames("en");
  const candidates = base && base !== names ? [names, base] : [names];
  const short = candidates.flatMap((table) => Object.keys(table).map((code) => [code, table[code]!] as const)).find(([, label]) => {
    const full = english(label);
    const parenthesis = /^(.*?)\s*\((.*)\)$/.exec(full);
    return [full, ...(parenthesis ? [parenthesis[1]!, parenthesis[2]!] : [])].includes(spelled);
  });
  if (short) return short[0];
  // Older or longer English names from GeoNames and Natural Earth ("Turkey", "Ivory Coast", "Czech Republic"), and the
  // ISO alpha-3 code ("USA"). The country catalog is its own chunk, loaded only when CLDR's names did not match.
  const { countries } = await import("./country-data.js");
  const match = countries.find((country) => country.codes.iso3.toLowerCase() === wanted
    || [country.names.geoNames, country.names.naturalEarthEnglish].some((alternative) => alternative && english(alternative) === spelled));
  return match?.codes.iso2;
}

export { getCountryCapitalNames, getDemonym, getDivisionCapitalName, getDivisionName, getHighestPointName } from "./fact-names.js";
