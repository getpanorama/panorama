// SPDX-License-Identifier: Apache-2.0
// Every place at once (about 19 MB, 172,000 records). In a browser, use global/cities/load for one country at a time
// and global/divisions for states and provinces.
import { cityFiles } from "./city-files.js";
import { expandPlaces } from "./place-format.js";
import citiesManifestJson from "../../datasets/geography/global-cities/manifest.json" with { type: "json" };
import { countries } from "./country-data.js";
import type { AdministrativeDivision, GlobalCity, GlobalDatasetManifest } from "./types.js";
import { freezeSnapshot, type DeepReadonly } from "../shared/immutable.js";
import { requireText } from "../shared/input.js";

export const cities: DeepReadonly<GlobalCity[]> = freezeSnapshot(cityFiles.flatMap(expandPlaces));
export const citiesManifest: DeepReadonly<GlobalDatasetManifest> = freezeSnapshot(citiesManifestJson as GlobalDatasetManifest);
import { getAdministrativeDivision } from "./divisions.js";
// The divisions live in global/divisions, which loads no places; they are re-exported here as before.
export { administrativeDivisions, getAdministrativeDivision, getAdministrativeDivisions } from "./divisions.js";
export type { AdministrativeDivision, GlobalCity } from "./types.js";
export type { GlobalDatasetManifest } from "./types.js";
export type { DeepReadonly } from "../shared/immutable.js";

let countryIndex: Map<string, readonly DeepReadonly<GlobalCity>[]> | undefined;

function getCountryIndex(): Map<string, readonly DeepReadonly<GlobalCity>[]> {
  if (countryIndex) return countryIndex;
  const grouped = new Map<string, DeepReadonly<GlobalCity>[]>();
  for (const city of cities) {
    const rows = grouped.get(city.countryId);
    if (rows) rows.push(city);
    else grouped.set(city.countryId, [city]);
  }
  countryIndex = new Map([...grouped].map(([countryId, rows]) => [countryId, freezeSnapshot(rows)]));
  return countryIndex;
}

/**
 * Returns the GeoNames cities1000 places of a country: places over 1,000 inhabitants and division seats, not every place.
 * @param identifier Panorama ID, ISO alpha-2, alpha-3 or numeric code of the country.
 * @returns Frozen places sorted by name; `[]` for an unknown country.
 * @throws {TypeError} When `identifier` is not a string.
 * @example getCitiesByCountry("PT").find((city) => city.name === "Porto")?.population
 */
export function getCitiesByCountry(identifier: string): DeepReadonly<GlobalCity[]> {
  const country = findCountry(identifier);
  if (!country) return freezeSnapshot([]) as DeepReadonly<GlobalCity[]>;
  return freezeSnapshot([...(getCountryIndex().get(country.id) ?? [])]);
}

function findCountry(identifier: string) {
  const value = requireText(identifier, "identifier");
  const code = value.toUpperCase();
  return countries.find((candidate) => candidate.id === value || candidate.codes.iso2 === code || candidate.codes.iso3 === code || (/^\d{3}$/.test(value) && candidate.codes.isoNumeric === value));
}

/** Returns the first-level division a city belongs to, or undefined when GeoNames gives the city no matching division. */
export function getCityAdministrativeDivision(city: DeepReadonly<GlobalCity>): DeepReadonly<AdministrativeDivision> | undefined {
  const level1 = city.administrativeCodes.level1;
  return level1 ? getAdministrativeDivision(`${city.countryCode}.${level1}`) : undefined;
}
