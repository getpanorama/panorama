// SPDX-License-Identifier: Apache-2.0
import citiesJson from "../../datasets/geography/global-cities/cities.json" with { type: "json" };
import citiesManifestJson from "../../datasets/geography/global-cities/manifest.json" with { type: "json" };
import { countries } from "./country-data.js";
import type { GlobalCity, GlobalDatasetManifest } from "./types.js";
import { freezeSnapshot, type DeepReadonly } from "../shared/immutable.js";
import { requireText } from "../shared/input.js";

export const cities = freezeSnapshot(citiesJson as GlobalCity[]);
export const citiesManifest = freezeSnapshot(citiesManifestJson as GlobalDatasetManifest);
export type { GlobalCity } from "./types.js";
export type { GlobalDatasetManifest } from "./types.js";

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

/** Returns GeoNames cities15000 places for a country; the extract is not exhaustive. */
export function getCitiesByCountry(identifier: string): DeepReadonly<GlobalCity[]> {
  const value = requireText(identifier, "identifier");
  const code = value.toUpperCase();
  const country = countries.find((candidate) => candidate.id === value || candidate.codes.iso2 === code || candidate.codes.iso3 === code);
  if (!country) return freezeSnapshot([]) as DeepReadonly<GlobalCity[]>;
  return freezeSnapshot([...(getCountryIndex().get(country.id) ?? [])]);
}
