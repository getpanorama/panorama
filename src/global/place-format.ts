// SPDX-License-Identifier: Apache-2.0
// Place files are stored compactly ("panorama-places/1"): one row per place, with the field names, the country and each
// time zone written once. Expanding a file gives back the full GlobalCity records, key order included, so the
// manifest's contentSha256 still covers them. sources/shared/city-files.mjs writes and reads the same format.
import type { GlobalCity } from "./types.js";

type PlaceRow = [
  sourceId: string, name: string, asciiName: string | 0, level1: string | null, level2: string | null, level2Name: string | null,
  latitude: number, longitude: number, featureCode: string, population: number | null, timezone: number, sourceModifiedAt: string | null,
];

/** A compact place file as stored in the package. */
export interface PlaceFile {
  readonly format: "panorama-places/1";
  readonly countryCode: string;
  readonly countryId: string;
  readonly fields: readonly string[];
  readonly timezones: readonly string[];
  readonly rows: readonly PlaceRow[];
}

/** The full records of one compact file, in file order. */
export function expandPlaces(file: unknown): GlobalCity[] {
  const data = file as PlaceFile;
  if (data?.format !== "panorama-places/1" || !Array.isArray(data.rows)) throw new Error("Not a panorama-places/1 file");
  // Records come out frozen: freezing each one here is several times faster than a generic deep freeze afterwards.
  return data.rows.map(([sourceId, name, asciiName, level1, level2, level2Name, latitude, longitude, featureCode, population, timezone, sourceModifiedAt]) => Object.freeze({
    id: `panorama:global:place:geonames:${sourceId}`, sourceId, name, asciiName: asciiName === 0 ? name : asciiName,
    countryId: data.countryId, countryCode: data.countryCode,
    administrativeCodes: Object.freeze({ level1, level2 }), administrativeLevel2Name: level2Name, latitude, longitude, featureCode, population,
    timezone: data.timezones[timezone] as string, sourceModifiedAt,
  }));
}
