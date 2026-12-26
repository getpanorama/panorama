// SPDX-License-Identifier: Apache-2.0
// Loads one country's places on demand. Importing this module loads no place file: each country's file is its own chunk.
import { countries } from "./country-data.js";
import { cityLoaders } from "./city-loaders.js";
import { expandPlaces } from "./place-format.js";
import type { GlobalCity } from "./types.js";
import { freezeSnapshot, type DeepReadonly } from "../shared/immutable.js";
import { requireText } from "../shared/input.js";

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
