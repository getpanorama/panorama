// SPDX-License-Identifier: Apache-2.0
import { countries } from "./country-data.js";
import type { CountryOrArea } from "./types.js";
import { freezeSnapshot, type DeepReadonly } from "../shared/immutable.js";
import { requireText } from "../shared/input.js";

export type PanoramaLocale = "pt-BR" | "en";
export interface CountryQueryOptions { locale?: PanoramaLocale | undefined; }
function normalize(value: string): string {
  // Straight and curly apostrophes are the same letter to a reader: "Côte d'Ivoire" finds "Côte d’Ivoire". NFKD folds
  // fullwidth letters ("Ｂｒａｚｉｌ"), and the Turkish dotless "ı" folds to "i", as in global/names.
  return value.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[\u2018\u2019\u02bc`´]/g, "'").trim().toLocaleLowerCase("en").replace(/ı/g, "i");
}
// Common names and abbreviations that are not ISO codes or snapshot names, in English and Portuguese, keyed as
// `aliasKey` writes them. Constituent countries of the United Kingdom resolve to it.
const countryAliases: Readonly<Record<string, string>> = { uae: "AE", drc: "CD", ksa: "SA", scotland: "GB", wales: "GB", "northern ireland": "GB", "holy see": "VA", "the gambia": "GM", "the bahamas": "BS", "czech republic": "CZ", palestine: "PS", holanda: "NL", inglaterra: "GB", escocia: "GB", "pais de gales": "GB", "irlanda do norte": "GB", "gra-bretanha": "GB", "gra bretanha": "GB", eua: "US", "estados unidos da america": "US", "coreia do sul": "KR", "coreia do norte": "KP", birmania: "MM", suazilandia: "SZ", "costa do marfim": "CI", "republica tcheca": "CZ", "republica checa": "CZ", tchequia: "CZ", russia: "RU", uk: "GB", "great britain": "GB", britain: "GB", england: "GB", holland: "NL", usa: "US", burma: "MM", swaziland: "SZ", "cape verde": "CV", "east timor": "TL", "ivory coast": "CI", "cote divoire": "CI", "cote d ivoire": "CI" };
const aliasKey = (value: string): string => normalize(value).replace(/'/g, "");
function aliasedCode(value: string): string | undefined {
  const key = aliasKey(value);
  return Object.hasOwn(countryAliases, key) ? countryAliases[key] : undefined;
}
/**
 * The CLDR "pt" (Brazilian Portuguese) name first; Natural Earth's where CLDR has none or uses a disambiguation form
 * ("Congo - Kinshasa", "Mianmar (Birmânia)", "Hong Kong, RAE da China"); then the English name.
 */
function brazilianPortugueseName(country: DeepReadonly<CountryOrArea>): string {
  const cldr = country.names.cldrPortuguese?.replace(/, RAE da China$/, ""); // "Hong Kong, RAE da China" is plain "Hong Kong"
  const naturalEarth = country.names.naturalEarthPortuguese;
  if (cldr && !(naturalEarth && /\s-\s|\(|, RAE /.test(cldr))) return cldr;
  return naturalEarth ?? cldr ?? country.name;
}
function localizedCountry(country: DeepReadonly<CountryOrArea>, locale?: PanoramaLocale): DeepReadonly<CountryOrArea> {
  if (!locale) return country;
  // JavaScript callers often pass "pt-br", "pt_BR" or "pt"; anything else gets the English name.
  const name = /^pt(?:[-_]br)?$/i.test(String(locale)) ? brazilianPortugueseName(country) : country.name;
  return name === country.name ? country : freezeSnapshot({ ...country, name }) as DeepReadonly<CountryOrArea>;
}
/**
 * Finds a country or area by Panorama ID, ISO alpha-2 or ISO alpha-3 code (codes are case-insensitive), or by one of a
 * short list of common abbreviations and alternative names that are not ISO codes: `"UK"`, `"EUA"`, `"UAE"`, `"England"`
 * (constituent countries give the United Kingdom), `"Holland"`, `"Burma"`, `"Ivory Coast"`. Codes always win.
 * @param identifier `"BR"`, `"bra"`, the numeric code `"076"` (or `"76"`) or a Panorama ID such as `"panorama:global:country:…"`.
 * @param options `locale: "pt-BR"` (also `"pt-br"`, `"pt_BR"`, `"pt"`) puts the Portuguese name in `name` where the
 * sources have one. Any other value, such as `"fr"`, gives the English name without an error: for other languages,
 * use `getCountryName` from `@getpanorama/data/global/names`.
 * @returns The frozen record, or `undefined` when nothing matches.
 * @throws {TypeError} When `identifier` is not a string.
 * @example getCountry("BR", { locale: "pt-BR" })?.name // "Brasil"
 */
export function getCountry(identifier: string, options: CountryQueryOptions = {}): DeepReadonly<CountryOrArea> | undefined {
  const value = requireText(identifier, "identifier");
  const code = value.toUpperCase();
  const alias = () => { const iso2 = aliasedCode(value); return iso2 ? countries.find((candidate) => candidate.codes.iso2 === iso2) : undefined; };
  const country = countries.find((candidate) => candidate.id === value || candidate.codes.iso2 === code || candidate.codes.iso3 === code || (/^\d{1,3}$/.test(value) && candidate.codes.isoNumeric === value.padStart(3, "0"))) ?? alias();
  return country ? localizedCountry(country, (options ?? {}).locale) : undefined;
}
/**
 * Searches country names by substring, ignoring case and accents, in English and Portuguese.
 * Best matches come first: an exact name, ISO alpha-2/alpha-3 code or alias that `getCountry` accepts (`"EUA"`, `"UK"`), then a name that starts with the query, then a word that does, then any
 * substring; ties keep snapshot order.
 * @returns Frozen matches; `[]` for an empty query or no match.
 * @throws {TypeError} When `query` is not a string.
 * @example searchCountries("uni").map((country) => country.name) // ["U.S. Outlying Islands", "United Arab Emirates", "United Kingdom", "United States", "Réunion", "Tunisia"]
 */
export function searchCountries(query: string, options: CountryQueryOptions = {}): DeepReadonly<CountryOrArea[]> {
  const normalizedQuery = normalize(requireText(query, "query"));
  if (!normalizedQuery) return freezeSnapshot([]) as DeepReadonly<CountryOrArea[]>;
  const aliased = aliasedCode(query);
  const rank = (name: string): number => {
    const value = normalize(name);
    if (value === normalizedQuery) return 0;
    if (value.startsWith(normalizedQuery)) return 1;
    if (value.split(/[\s\-'(),.]+/).some((word) => word.startsWith(normalizedQuery))) return 2;
    return value.includes(normalizedQuery) ? 3 : 4;
  };
  return freezeSnapshot(countries
    // An exact ISO alpha-2 or alpha-3 code ranks with an exact name: "US" and "USA" find the United States first.
    .map((country, index) => ({ country, index, score: country.codes.iso2 === aliased || [country.codes.iso2, country.codes.iso3].some((code) => code.toLowerCase() === normalizedQuery) ? 0 : Math.min(...[country.name, country.names.geoNames, country.names.naturalEarthEnglish, country.names.cldrEnglish, country.names.naturalEarthPortuguese, country.names.cldrPortuguese]
      .filter((name): name is string => Boolean(name)).map(rank)) }))
    .filter(({ score }) => score < 4)
    .sort((a, b) => a.score - b.score || a.index - b.index)
    .map(({ country }) => localizedCountry(country, (options ?? {}).locale)));
}
/**
 * Countries and areas that use a calling code. `"+1"` returns every member of the North American plan, the United
 * States and Canada as well as `+1-876` Jamaica and the other `+1-xxx` codes; a longer code such as `"+1 684"` or
 * `"1-684"` returns only the country with that area code (American Samoa). A leading `00` counts as `+`.
 * @param code The calling code, with or without `+`, spaces or hyphens: `"+55"`, `"55"`, `"+1-684"`.
 * @returns Frozen matches in snapshot order; `[]` when no country uses the code.
 * @throws {TypeError} When `code` is not a string.
 * @example getCountriesByCallingCode("+351").map((country) => country.codes.iso2) // ["PT"]
 */
export function getCountriesByCallingCode(code: string, options: CountryQueryOptions = {}): DeepReadonly<CountryOrArea[]> {
  // "00" is the international prefix ("00351"); "+1" also matches area-specific codes such as "+1-876" (Jamaica).
  const digits = requireText(code, "code").replace(/\D/g, "").replace(/^00(?=\d)/, "");
  if (!digits) return freezeSnapshot([]) as DeepReadonly<CountryOrArea[]>;
  return freezeSnapshot(countries
    .filter((country) => country.callingCodes.some((callingCode) => callingCode.replace(/\D/g, "") === digits || callingCode.split("-")[0].replace(/\D/g, "") === digits))
    .map((country) => localizedCountry(country, (options ?? {}).locale)));
}
/**
 * Countries and areas that use a currency.
 * @param code ISO 4217 code, case-insensitive: `"EUR"`.
 * @returns Frozen matches in snapshot order; `[]` when no country uses the currency.
 * @throws {TypeError} When `code` is not a string.
 * @example getCountriesByCurrency("XOF").length // the eight countries of the West African CFA franc
 */
export function getCountriesByCurrency(code: string, options: CountryQueryOptions = {}): DeepReadonly<CountryOrArea[]> {
  const wanted = requireText(code, "code").trim().toUpperCase();
  return freezeSnapshot(countries
    .filter((country) => country.currencies.some((currency) => currency.code === wanted))
    .map((country) => localizedCountry(country, (options ?? {}).locale)));
}
export { countries } from "./country-data.js";
export { countriesManifest } from "./country-manifest.js";
export type { ContinentCode, CountryOrArea, GlobalDatasetManifest } from "./types.js";
export type { DeepReadonly } from "../shared/immutable.js";
