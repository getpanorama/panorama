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
 * Finds a country or area by Panorama ID, ISO alpha-2 or ISO alpha-3 code (codes are case-insensitive).
 * @param identifier `"BR"`, `"bra"`, the numeric code `"076"` (or `"76"`) or a Panorama ID such as `"panorama:global:country:…"`.
 * @param options `locale: "pt-BR"` puts the Portuguese name in `name` where the sources have one.
 * @returns The frozen record, or `undefined` when nothing matches.
 * @throws {TypeError} When `identifier` is not a string.
 * @example getCountry("BR", { locale: "pt-BR" })?.name // "Brasil"
 */
export function getCountry(identifier: string, options: CountryQueryOptions = {}): DeepReadonly<CountryOrArea> | undefined {
  const value = requireText(identifier, "identifier");
  const code = value.toUpperCase();
  const country = countries.find((candidate) => candidate.id === value || candidate.codes.iso2 === code || candidate.codes.iso3 === code || (/^\d{1,3}$/.test(value) && candidate.codes.isoNumeric === value.padStart(3, "0")));
  return country ? localizedCountry(country, (options ?? {}).locale) : undefined;
}
/**
 * Searches country names by substring, ignoring case and accents, in English and Portuguese.
 * Best matches come first: an exact name or ISO alpha-2/alpha-3 code, then a name that starts with the query, then a word that does, then any
 * substring; ties keep snapshot order.
 * @returns Frozen matches; `[]` for an empty query or no match.
 * @throws {TypeError} When `query` is not a string.
 * @example searchCountries("uni").map((country) => country.name) // ["U.S. Outlying Islands", "United Arab Emirates", "United Kingdom", "United States", "Réunion", "Tunisia"]
 */
export function searchCountries(query: string, options: CountryQueryOptions = {}): DeepReadonly<CountryOrArea[]> {
  const normalizedQuery = normalize(requireText(query, "query"));
  if (!normalizedQuery) return freezeSnapshot([]) as DeepReadonly<CountryOrArea[]>;
  const rank = (name: string): number => {
    const value = normalize(name);
    if (value === normalizedQuery) return 0;
    if (value.startsWith(normalizedQuery)) return 1;
    if (value.split(/[\s\-'(),.]+/).some((word) => word.startsWith(normalizedQuery))) return 2;
    return value.includes(normalizedQuery) ? 3 : 4;
  };
  return freezeSnapshot(countries
    // An exact ISO alpha-2 or alpha-3 code ranks with an exact name: "US" and "USA" find the United States first.
    .map((country, index) => ({ country, index, score: [country.codes.iso2, country.codes.iso3].some((code) => code.toLowerCase() === normalizedQuery) ? 0 : Math.min(...[country.name, country.names.geoNames, country.names.naturalEarthEnglish, country.names.cldrEnglish, country.names.naturalEarthPortuguese, country.names.cldrPortuguese]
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
export { countries, countriesManifest } from "./country-data.js";
export type { ContinentCode, CountryOrArea, GlobalDatasetManifest } from "./types.js";
export type { DeepReadonly } from "../shared/immutable.js";
