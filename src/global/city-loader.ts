// SPDX-License-Identifier: Apache-2.0
// Loads one country's places on demand. Importing this module loads no place file: each country's file is its own chunk.
import { countries } from "./country-data.js";
import { cityLoaders } from "./city-loaders.js";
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
  const code = value.toUpperCase();
  const country = countries.find((candidate) => candidate.id === value || candidate.codes.iso2 === code || candidate.codes.iso3 === code || (/^\d{3}$/.test(value) && candidate.codes.isoNumeric === value));
  const load = country ? cityLoaders[country.codes.iso2] : undefined;
  if (!country || !load) return Promise.resolve(freezeSnapshot([]) as DeepReadonly<GlobalCity[]>);
  let pending = loaded.get(country.codes.iso2);
  if (!pending) {
    pending = load().then((module) => freezeSnapshot(expandPlaces(module.default)));
    pending.catch(() => loaded.delete(country.codes.iso2));
    loaded.set(country.codes.iso2, pending);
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
  /** Only places in this first-level division: its GeoNames code, as in `AdministrativeDivision.code` (`"BR.27"`), or the part after the dot (`"27"`). */
  division?: string | undefined;
}

/**
 * Finds a country's places by name, ignoring case and accents, and loads only that country. The exact name comes
 * first, then names with a word that starts with the query ("paulo" finds São Paulo), then any that contain it;
 * within each, neighborhoods (`featureCode` `PPLX`) go last and larger places first. Names are GeoNames' (English
 * where there is one): "Munich" finds München, "munchen" does not.
 * @param identifier Panorama ID, ISO alpha-2, alpha-3 or numeric code of the country.
 * @param query What the user typed: `"campinas"`, `"sao jose"`.
 * @param options `division` limits the search to one state or province, by its GeoNames code (`"BR.27"`).
 * @returns A promise of frozen matches; `[]` when none match, the query is empty or the country is unknown.
 * @throws {TypeError} When an argument has the wrong type (the promise is rejected).
 * @throws {RangeError} When `division` is an ISO 3166-2 code: pass `getAdministrativeDivision("BR-SP")?.code` instead.
 * @example (await searchCities("BR", "campinas"))[0]?.name // "Campinas"
 */
export async function searchCities(identifier: string, query: string, options: CitySearchOptions = {}): Promise<DeepReadonly<GlobalCity[]>> {
  requireText(identifier, "identifier");
  const wanted = normalizeName(requireText(query, "query"));
  if (options === null || typeof options !== "object") throw new TypeError(`options must be an object; received ${options === null ? "null" : typeof options}.`);
  const division = options.division === undefined ? undefined : requireText(options.division, "options.division").toUpperCase();
  if (division?.includes("-")) {
    throw new RangeError(`options.division takes the GeoNames code of a division, such as "BR.27"; received the ISO 3166-2 code "${division}". Use getAdministrativeDivision("${division}")?.code.`);
  }
  const places = await loadCities(identifier);
  if (!wanted) return freezeSnapshot([]) as DeepReadonly<GlobalCity[]>;
  const level1 = division?.includes(".") ? division.slice(division.indexOf(".") + 1) : division;
  const countryPrefix = division?.includes(".") ? division.slice(0, division.indexOf(".")) : undefined;
  return freezeSnapshot(places
    .filter((place) => level1 === undefined || (place.administrativeCodes.level1 === level1 && (countryPrefix === undefined || place.countryCode === countryPrefix)))
    // Starting the name and starting a word rank the same, so the larger place decides: "paulo" puts São Paulo first.
    .map((place) => ({ place, score: Math.min(cityMatchRank(place.name, wanted), cityMatchRank(place.asciiName, wanted)) }))
    .filter(({ score }) => score < 4)
    .sort((a, b) => a.score - b.score || Number(a.place.featureCode === "PPLX") - Number(b.place.featureCode === "PPLX") || (b.place.population ?? 0) - (a.place.population ?? 0))
    .map(({ place }) => place)) as DeepReadonly<GlobalCity[]>;
}
