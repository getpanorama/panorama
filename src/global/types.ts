// SPDX-License-Identifier: Apache-2.0
export interface CountryOrArea {
  readonly id: string;
  readonly name: string;
  /** Unicode flag emoji derived from ISO alpha-2; not an official image asset. */
  readonly flagEmoji: string | null;
  /** Relative path in the global-countries dataset to an optional local Twemoji SVG. */
  readonly flagImage: string | null;
  readonly names: {
    readonly geoNames: string;
    readonly naturalEarthEnglish: string | null;
    readonly naturalEarthPortuguese: string | null;
  };
  readonly codes: { readonly iso2: string; readonly iso3: string; readonly isoNumeric: string | null };
  readonly geoNamesId: string | null;
  readonly capital: string | null;
  readonly continent: string | null;
  readonly areaKm2: number | null;
  readonly currencies: readonly { readonly code: string; readonly name: string | null }[];
  readonly languages: readonly string[];
  readonly neighbourCodes: readonly string[];
  /** Panorama IDs corresponding to neighbourCodes when the neighbour is in the snapshot. */
  readonly neighbourIds: readonly string[];
  readonly boundary: {
    readonly geometry: unknown;
    readonly naturalEarthName: string | null;
    readonly sovereignEntity: string | null;
    readonly notes: readonly string[];
    readonly convention: string;
  } | null;
}

export interface GlobalCity {
  readonly id: string; readonly sourceId: string; readonly name: string; readonly asciiName: string;
  readonly countryId: CountryOrArea["id"]; readonly countryCode: string;
  readonly administrativeCodes: { readonly level1: string | null; readonly level2: string | null };
  readonly latitude: number; readonly longitude: number; readonly featureCode: string;
  readonly population: number | null; readonly timezone: string | null; readonly sourceModifiedAt: string | null;
}

export interface CurrencyQuote {
  readonly baseCurrency: string; readonly quoteCurrency: string; readonly referenceDate: string;
  readonly rateBuy: number; readonly rateSell: number; readonly observationAt: string; readonly bulletinType: string;
}

export interface IndicatorObservation {
  countryId: CountryOrArea["id"];
  countryCode: CountryOrArea["codes"]["iso3"];
  indicatorCode: string;
  indicatorName: string;
  unit: string;
  referencePeriod: string;
  value: number;
}

export interface GlobalDatasetManifest {
  readonly id: string;
  readonly name: string;
  readonly datasetVersion: string;
  readonly createdAt: string;
  readonly importedAt: string;
  readonly sourceUpdatedAt: string | null | Readonly<Record<string, string | null>>;
  readonly referencePeriod: string | null | { readonly from: string; readonly to: string };
  readonly sources?: readonly Readonly<Record<string, unknown>>[];
  readonly source?: Readonly<Record<string, unknown>>;
  readonly transformations: readonly string[];
  readonly limitations: readonly string[];
  readonly counts: Readonly<Record<string, number>>;
  /** SHA-256 of the normalized dataset payload. */
  readonly contentSha256: string;
}
