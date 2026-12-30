// SPDX-License-Identifier: Apache-2.0
// Country boundaries live apart from the country records: they are most of the bytes, and most uses do not draw maps.
import boundariesJson from "../../datasets/geography/global-countries/boundaries.json" with { type: "json" };
import { aliasedCode } from "./country-aliases.js";
import { countries } from "./country-data.js";
import type { CountryBoundary } from "./types.js";
import { freezeSnapshot, type DeepReadonly } from "../shared/immutable.js";
import { requireText } from "../shared/input.js";

/** Natural Earth 1:110m admin-0 boundaries, one per country that has one, in country order. */
export const countryBoundaries: DeepReadonly<CountryBoundary[]> = /* @__PURE__ */ freezeSnapshot(boundariesJson as CountryBoundary[]);
export type { CountryBoundary } from "./types.js";
export type { DeepReadonly } from "../shared/immutable.js";

let boundaryIndex: Map<string, DeepReadonly<CountryBoundary>> | undefined;

/**
 * Returns the boundary of a country or area: a GeoJSON Polygon or MultiPolygon in `geometry`, with the Natural Earth name,
 * sovereign entity and notes. Boundaries follow Natural Earth's cartographic conventions, not a legal position.
 * @param identifier Panorama ID, ISO alpha-2, alpha-3 or numeric code (codes are case-insensitive).
 * @returns The frozen boundary, or `undefined` for an unknown country or one without a boundary (75 of 250 have none).
 * @throws {TypeError} When `identifier` is not a string.
 * @example getCountryBoundary("BR")?.geometry.type // "Polygon"
 */
export function getCountryBoundary(identifier: string): DeepReadonly<CountryBoundary> | undefined {
  const value = requireText(identifier, "identifier");
  const code = aliasedCode(value) ?? value.toUpperCase();
  const country = countries.find((candidate) => candidate.id === value || candidate.codes.iso2 === code || candidate.codes.iso3 === code || (/^\d{1,3}$/.test(value) && candidate.codes.isoNumeric === value.padStart(3, "0")));
  if (!country) return undefined;
  boundaryIndex ??= new Map(countryBoundaries.map((boundary) => [boundary.countryId, boundary]));
  return boundaryIndex.get(country.id);
}
