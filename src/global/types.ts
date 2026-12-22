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
    /** Brazilian Portuguese name from Unicode CLDR; null where CLDR has none. */
    readonly cldrPortuguese: string | null;
  };
  readonly codes: { readonly iso2: string; readonly iso3: string; readonly isoNumeric: string | null };
  readonly geoNamesId: string | null;
  readonly capital: string | null;
  readonly continent: string | null;
  readonly areaKm2: number | null;
  readonly currencies: readonly { readonly code: string; readonly name: string | null }[];
  readonly languages: readonly string[];
  /** Portuguese name of each entry in `languages` (same order) from Unicode CLDR; null where CLDR has none. Absent before the CLDR import. */
  readonly languageNamesPortuguese?: readonly (string | null)[];
  /** IANA time zone names for this country (tzdata zone.tab order), e.g. "America/Sao_Paulo"; empty when zone.tab lists none. Absent before the tzdata import. */
  readonly timeZones?: readonly string[];
  readonly neighbourCodes: readonly string[];
  /** Panorama IDs corresponding to neighbourCodes when the neighbour is in the snapshot. */
  readonly neighbourIds: readonly string[];
}

/** A Natural Earth admin-0 boundary, from `@getpanorama/data/global/boundaries`. */
export interface CountryBoundary {
  readonly countryId: string;
  readonly iso3: string;
  /** GeoJSON geometry: `{ type: "Polygon" | "MultiPolygon", coordinates }`. */
  readonly geometry: { readonly type: "Polygon" | "MultiPolygon"; readonly coordinates: readonly unknown[] };
  readonly naturalEarthName: string | null;
  readonly sovereignEntity: string | null;
  readonly notes: readonly string[];
  readonly convention: string;
}

/** A first-level administrative division (state, province, region) from GeoNames admin1CodesASCII. */
export interface AdministrativeDivision {
  /** GeoNames code "<ISO alpha-2>.<admin1 code>", e.g. "BR.27" (São Paulo). Not an ISO 3166-2 code. */
  readonly code: string;
  readonly countryId: string;
  readonly countryCode: string;
  /** The part after the dot; cities carry it as administrativeCodes.level1. */
  readonly admin1Code: string;
  readonly name: string;
  readonly asciiName: string;
  readonly geoNamesId: string;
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
