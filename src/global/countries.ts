// SPDX-License-Identifier: Apache-2.0
import { countries } from "./country-data.js";
import type { CountryOrArea } from "./types.js";
import { freezeSnapshot, type DeepReadonly } from "../shared/immutable.js";
import { requireText } from "../shared/input.js";

export type PanoramaLocale = "pt-BR" | "en";
export interface CountryQueryOptions { locale?: PanoramaLocale; }
function normalize(value: string): string {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLocaleLowerCase("en");
}
function localizedCountry(country: DeepReadonly<CountryOrArea>, locale?: PanoramaLocale): DeepReadonly<CountryOrArea> {
  if (!locale) return country;
  const name = locale === "pt-BR" ? country.names.naturalEarthPortuguese ?? country.names.cldrPortuguese ?? country.name : country.names.naturalEarthEnglish ?? country.name;
  return name === country.name ? country : freezeSnapshot({ ...country, name }) as DeepReadonly<CountryOrArea>;
}
/**
 * Finds a country or area by Panorama ID, ISO alpha-2 or ISO alpha-3 code (codes are case-insensitive).
 * @param identifier `"BR"`, `"bra"`, the numeric code `"076"` or a Panorama ID such as `"panorama:global:country:…"`.
 * @param options `locale: "pt-BR"` puts the Portuguese name in `name` where the sources have one.
 * @returns The frozen record, or `undefined` when nothing matches.
 * @throws {TypeError} When `identifier` is not a string.
 * @example getCountry("BR", { locale: "pt-BR" })?.name // "Brasil"
 */
export function getCountry(identifier: string, options: CountryQueryOptions = {}): DeepReadonly<CountryOrArea> | undefined {
  const value = requireText(identifier, "identifier");
  const code = value.toUpperCase();
  const country = countries.find((candidate) => candidate.id === value || candidate.codes.iso2 === code || candidate.codes.iso3 === code || (/^\d{3}$/.test(value) && candidate.codes.isoNumeric === value));
  return country ? localizedCountry(country, options.locale) : undefined;
}
/**
 * Searches country names by substring, ignoring case and accents, in English and Portuguese.
 * Best matches come first: an exact name, then a name that starts with the query, then a word that does, then any
 * substring; ties keep snapshot order.
 * @returns Frozen matches; `[]` for an empty query or no match.
 * @throws {TypeError} When `query` is not a string.
 * @example searchCountries("uni").map((country) => country.name) // ["United Arab Emirates", "United Kingdom", …, "Reunion", "Tunisia"]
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
    .map((country, index) => ({ country, index, score: Math.min(...[country.name, country.names.geoNames, country.names.naturalEarthPortuguese, country.names.cldrPortuguese]
      .filter((name): name is string => Boolean(name)).map(rank)) }))
    .filter(({ score }) => score < 4)
    .sort((a, b) => a.score - b.score || a.index - b.index)
    .map(({ country }) => localizedCountry(country, options.locale)));
}
export { countries, countriesManifest } from "./country-data.js";
export type { CountryOrArea, GlobalDatasetManifest } from "./types.js";
export type { DeepReadonly } from "../shared/immutable.js";
