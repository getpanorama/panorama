// SPDX-License-Identifier: Apache-2.0
// Loads one country's places on demand. Importing this module loads no place file: each country's file is its own chunk.
// An ISO alpha-2 code needs nothing else; the country table (about 270 KB) loads only for other identifiers.
import { cityLoaders } from "./city-loaders.js";
import { aliasedCode, findCountryRecord } from "./country-aliases.js";
import { expandPlaces } from "./place-format.js";
import type { GlobalCity } from "./types.js";
import { freezeSnapshot, type DeepReadonly } from "../shared/immutable.js";
import { nameMatchRank, normalizeName, requireText } from "../shared/input.js";

export type { GlobalCity } from "./types.js";
export type { DeepReadonly } from "../shared/immutable.js";

const loaded = new Map<string, Promise<DeepReadonly<GlobalCity[]>>>();

/**
 * Loads the GeoNames cities1000 places of one country, without loading the other countries' places.
 * The places are the same, in the same order, as `getCitiesByCountry` from `@getpanorama/data/global/cities` returns.
 * @param identifier Panorama ID, ISO alpha-2, alpha-3 or numeric code of the country (codes are case-insensitive).
 * @returns A promise of frozen places sorted by name; `[]` for an unknown country or one without places.
 * @throws {TypeError} When `identifier` is not a string.
 * @example (await loadCities("PT")).find((city) => city.name === "Porto")?.population
 */
export function loadCities(identifier: string): Promise<DeepReadonly<GlobalCity[]>> {
  let value: string;
  // A bad argument rejects the promise instead of throwing before it exists, so loadCities(x).catch(...) sees it.
  try { value = requireText(identifier, "identifier"); } catch (error) { return Promise.reject(error); }
  const code = aliasedCode(value) ?? value.toUpperCase();
  if (/^[A-Z]{2}$/.test(code)) return loadIso2(code);
  return import("./country-data.js").then(({ countries }) => {
    const country = findCountryRecord(countries, value);
    return country ? loadIso2(country.codes.iso2) : freezeSnapshot([]) as DeepReadonly<GlobalCity[]>;
  });
}

function loadIso2(code: string): Promise<DeepReadonly<GlobalCity[]>> {
  const load = Object.hasOwn(cityLoaders, code) ? cityLoaders[code] : undefined;
  if (!load) return Promise.resolve(freezeSnapshot([]) as DeepReadonly<GlobalCity[]>);
  let pending = loaded.get(code);
  if (!pending) {
    pending = load().then((module) => freezeSnapshot(expandPlaces(module.default)));
    pending.catch(() => loaded.delete(code));
    loaded.set(code, pending);
  }
  return pending;
}

/** ISO alpha-2 codes of the countries and areas that have places, sorted. */
export const cityCountryCodes: readonly string[] = Object.freeze(Object.keys(cityLoaders).sort());

function cityMatchRank(name: string, query: string): number {
  const rank = nameMatchRank(normalizeName(name), query);
  return rank === 2 ? 1 : rank;
}

/** Options of `searchCities`. */
export interface CitySearchOptions {
  /** Only places in this first-level division: its GeoNames code (`"BR.27"`, or `"27"`), its ISO 3166-2 code (`"BR-SP"`, or `"SP"`) or its name as the data writes it (`"São Paulo"`, `"Île-de-France"`; accents and case ignored). */
  division?: string | undefined;
}

/**
 * Finds a country's places by name, ignoring case, accents, apostrophes and hyphens, and loads only that country. The exact name comes
 * first, then names with a word that starts with the query ("paulo" finds São Paulo), then any that contain it;
 * within each, neighborhoods (`featureCode` `PPLX`) go last and larger places first. Names are GeoNames' (English
 * where there is one): "Munich" finds München, "munchen" does not.
 * @param identifier Panorama ID, ISO alpha-2, alpha-3 or numeric code of the country.
 * @param query What the user typed: `"campinas"`, `"sao jose"`. Empty with a `division`, every place of that division.
 * @param options `division` limits the search to one state or province: its GeoNames code (`"BR.27"`), ISO 3166-2
 *   code (`"BR-SP"`), ISO code without the country (`"SP"`) or name (`"São Paulo"`).
 * @returns A promise of frozen matches; `[]` when none match, the query is empty without a division, or the country is unknown.
 * @throws {TypeError} When an argument has the wrong type (the promise is rejected).
 * @throws {RangeError} When `division` is not a division of the country (another country's code such as "AR.01"),
 *   or a short code that is GeoNames' for one division and ISO's for another ("13" in Japan): pass the full code.
 * @example (await searchCities("BR", "campinas"))[0]?.name // "Campinas"
 * @example (await searchCities("BR", "", { division: "SP" })).slice(0, 3) // São Paulo state's largest places
 */
export async function searchCities(identifier: string, query: string, options: CitySearchOptions = {}): Promise<DeepReadonly<GlobalCity[]>> {
  requireText(identifier, "identifier");
  // searchCities("Campinas") is the usual first try: say which argument is which.
  if (query === undefined) throw new TypeError(`searchCities(country, query): query is missing. The first argument is the country ("BR"), the second the place name ("${identifier}").`);
  const wanted = normalizeName(requireText(query, "query"));
  if (options === null || typeof options !== "object") throw new TypeError(`options must be an object; received ${options === null ? "null" : typeof options}.`);
  const division = options.division === undefined ? undefined : requireText(options.division, "options.division").trim().toUpperCase();
  const places = await loadCities(identifier);
  if (!wanted && division === undefined) return freezeSnapshot([]) as DeepReadonly<GlobalCity[]>;
  let level1: string | undefined;
  if (division !== undefined && places.length) {
    // The division may be GeoNames' code ("BR.27", or "27"), ISO 3166-2 ("BR-SP") or the ISO code without the country
    // ("SP"). A bare code that is GeoNames' for one division and ISO's for another ("13" in Japan is GeoNames' Hyōgo
    // and ISO's Tokyo) is refused rather than guessed. Only this country's divisions, and only here: the division
    // loader is its own chunk, so `global/cities/load` stays small.
    const country = places[0].countryCode;
    // A code has a two-letter country before its separator ("BR-SP", "FR.11"); "Île-de-France" is a name.
    const separator = /^[A-Z]{2}[.-]/.test(division) || /^[A-Z0-9]{1,3}$/.test(division) ? /[.-]/.exec(division)?.[0] : undefined;
    const prefix = separator ? division.slice(0, division.indexOf(separator)) : undefined;
    if (prefix && prefix !== country) {
      throw new RangeError(`options.division "${division}" is a division of ${prefix}, not of ${country}.`);
    }
    const { loadAdministrativeDivisions } = await import("./division-loader.js");
    const divisions = await loadAdministrativeDivisions(country);
    const bare = prefix === undefined ? division : division.slice(prefix.length + 1);
    const geoNames = separator === "-" ? undefined : divisions.find((item) => item.admin1Code.toUpperCase() === bare);
    const iso = separator === "." ? undefined : divisions.find((item) => item.isoCode?.toUpperCase() === `${country}-${bare}`);
    if (geoNames && iso && geoNames !== iso) {
      throw new RangeError(`options.division "${division}" is ambiguous: GeoNames' ${geoNames.name} ("${geoNames.code}") or ISO's ${iso.name} ("${iso.isoCode}"). Pass the full code.`);
    }
    // Or its name, as the data writes it ("Île-de-France", "Bavaria", "São Paulo"), accents and case ignored.
    const named = geoNames ?? iso ? undefined : divisions.find((item) => normalizeName(item.name) === normalizeName(options.division!) || normalizeName(item.asciiName) === normalizeName(options.division!));
    const match = geoNames ?? iso ?? named;
    if (!match && divisions.length) throw new RangeError(`options.division "${options.division}" is not a division of ${country}: pass a code ("${divisions[0].isoCode ?? divisions[0].code}") or a name ("${divisions[0].name}").`);
    level1 = match?.admin1Code ?? bare;
  }
  return freezeSnapshot(places
    .filter((place) => level1 === undefined || place.administrativeCodes.level1 === level1)
    // Starting the name and starting a word rank the same, so the larger place decides: "paulo" puts São Paulo first.
    .map((place) => ({ place, score: wanted ? Math.min(cityMatchRank(place.name, wanted), cityMatchRank(place.asciiName, wanted)) : 0 }))
    .filter(({ score }) => score < 4)
    .sort((a, b) => a.score - b.score || Number(a.place.featureCode === "PPLX") - Number(b.place.featureCode === "PPLX") || (b.place.population ?? 0) - (a.place.population ?? 0))
    .map(({ place }) => place)) as DeepReadonly<GlobalCity[]>;
}
