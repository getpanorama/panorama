// SPDX-License-Identifier: Apache-2.0
import { cityFiles } from "./city-files.js";
import { expandPlaces } from "./place-format.js";
import citiesManifestJson from "../../datasets/geography/global-cities/manifest.json" with { type: "json" };
import divisionsJson from "../../datasets/geography/global-cities/divisions.json" with { type: "json" };
import { countries } from "./country-data.js";
import type { AdministrativeDivision, GlobalCity, GlobalDatasetManifest } from "./types.js";
import { freezeSnapshot, type DeepReadonly } from "../shared/immutable.js";
import { requireText } from "../shared/input.js";

export const cities: DeepReadonly<GlobalCity[]> = freezeSnapshot(cityFiles.flatMap(expandPlaces));
export const citiesManifest: DeepReadonly<GlobalDatasetManifest> = freezeSnapshot(citiesManifestJson as GlobalDatasetManifest);
/** GeoNames first-level administrative divisions (states, provinces, regions), sorted by code. */
export const administrativeDivisions: DeepReadonly<AdministrativeDivision[]> = freezeSnapshot(divisionsJson as AdministrativeDivision[]);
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

let divisionIndex: Map<string, DeepReadonly<AdministrativeDivision>> | undefined;

/** Returns a first-level division by its GeoNames code ("BR.27") or its ISO 3166-2 code ("BR-SP"), case-insensitive. */
export function getAdministrativeDivision(code: string): DeepReadonly<AdministrativeDivision> | undefined {
  divisionIndex ??= new Map(administrativeDivisions.flatMap((division) => [[division.code, division], ...(division.isoCode ? [[division.isoCode, division] as const] : [])]));
  return divisionIndex.get(requireText(code, "code").toUpperCase());
}

/** Returns the first-level divisions of a country (Panorama ID, ISO-2 or ISO-3), sorted by code. */
export function getAdministrativeDivisions(identifier: string): DeepReadonly<AdministrativeDivision[]> {
  const country = findCountry(identifier);
  return freezeSnapshot(country ? administrativeDivisions.filter((division) => division.countryId === country.id) : []) as DeepReadonly<AdministrativeDivision[]>;
}

/** Returns the first-level division a city belongs to, or undefined when GeoNames gives the city no matching division. */
export function getCityAdministrativeDivision(city: DeepReadonly<GlobalCity>): DeepReadonly<AdministrativeDivision> | undefined {
  const level1 = city.administrativeCodes.level1;
  return level1 ? getAdministrativeDivision(`${city.countryCode}.${level1}`) : undefined;
}
