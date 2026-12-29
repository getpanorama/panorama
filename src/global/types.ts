// SPDX-License-Identifier: Apache-2.0
/** GeoNames continent code: Africa, Antarctica, Asia, Europe, North America, Oceania, South America. */
export type ContinentCode = "AF" | "AN" | "AS" | "EU" | "NA" | "OC" | "SA";

export interface CountryOrArea {
  readonly id: string;
  readonly name: string;
  /** Unicode flag emoji derived from ISO alpha-2; not an official image asset. */
  readonly flagEmoji: string;
  /** Relative path in the global-countries dataset to the local Twemoji SVG (`"flags/br.svg"`). */
  readonly flagImage: string;
  readonly names: {
    readonly geoNames: string;
    readonly naturalEarthEnglish: string | null;
    readonly naturalEarthPortuguese: string | null;
    /** Modern English name from Unicode CLDR ("Türkiye", "Czechia"); null where CLDR has none. `name` uses it unless it is a disambiguation form. */
    readonly cldrEnglish: string | null;
    /** Brazilian Portuguese name from Unicode CLDR; null where CLDR has none. */
    readonly cldrPortuguese: string | null;
  };
  readonly codes: { readonly iso2: string; readonly iso3: string; readonly isoNumeric: string | null };
  readonly geoNamesId: string;
  readonly capital: string | null;
  readonly continent: ContinentCode;
  readonly areaKm2: number;
  readonly currencies: readonly { readonly code: string; readonly name: string | null }[];
  readonly languages: readonly string[];
  /** International calling codes from GeoNames, e.g. ["+55"]; a few countries have more than one (["+1-809", "+1-829"]). */
  readonly callingCodes: readonly string[];
  /** Country code top-level domain, e.g. ".br"; null where GeoNames lists none. */
  readonly topLevelDomain: string | null;
  /**
   * Postal code shape from GeoNames: `format` uses # for a digit and @ for a letter ("#####-###"), and `pattern` is a
   * regular expression for a whole code. It checks the shape, not that a code exists. null where there is no postal system.
   */
  readonly postalCode: { readonly format: string | null; readonly pattern: string | null } | null;
  /** Portuguese name of each entry in `languages` (same order) from Unicode CLDR; null where CLDR has none. */
  readonly languageNamesPortuguese: readonly (string | null)[];
  /** IANA time zone names for this country (tzdata zone.tab order), e.g. "America/Sao_Paulo"; empty when zone.tab lists none. */
  readonly timeZones: readonly string[];
  readonly neighbourCodes: readonly string[];
  /** Panorama IDs corresponding to neighbourCodes when the neighbor is in the snapshot. */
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
  /** GeoNames code "<ISO alpha-2>.<admin1 code>", e.g. "BR.27" (São Paulo). The ISO 3166-2 code is in `isoCode`. */
  readonly code: string;
  readonly countryId: string;
  readonly countryCode: string;
  /** The part after the dot; cities carry it as administrativeCodes.level1. */
  readonly admin1Code: string;
  readonly name: string;
  readonly asciiName: string;
  readonly geoNamesId: string;
  /** ISO 3166-2 code from Wikidata, e.g. "BR-SP"; null where Wikidata links none (often territories without ISO subdivisions). */
  readonly isoCode: string | null;
}

export interface GlobalCity {
  readonly id: string; readonly sourceId: string; readonly name: string; readonly asciiName: string;
  readonly countryId: CountryOrArea["id"]; readonly countryCode: string;
  readonly administrativeCodes: { readonly level1: string | null; readonly level2: string | null };
  /** Name of the second-level division from GeoNames: the municipality in Brazil, the county in the United States; null when unknown. */
  readonly administrativeLevel2Name: string | null;
  readonly latitude: number; readonly longitude: number; readonly featureCode: string;
  readonly population: number | null; /** IANA time zone from GeoNames, e.g. "America/Sao_Paulo"; always present (the validator requires it). */
  readonly timezone: string; readonly sourceModifiedAt: string | null;
}

export interface CurrencyQuote {
  readonly baseCurrency: string; readonly quoteCurrency: string; readonly referenceDate: string;
  readonly rateBuy: number; readonly rateSell: number; readonly observationAt: string; readonly bulletinType: string;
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
