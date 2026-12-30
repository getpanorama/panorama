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

/** A figure with the year it refers to (Wikidata's point in time, P585); `year` is null where Wikidata gives none. */
export interface DatedFigure {
  readonly value: number;
  readonly year: number | null;
}

/**
 * Facts about a country or area from Wikidata (CC0) and Natural Earth, from `@getpanorama/data/global/facts`.
 * Names in other languages (capitals, demonym, highest point) come from `global/names`.
 */
export interface CountryFacts {
  /** The Wikidata item, e.g. "Q155" for Brazil; null where none matches the ISO code. */
  readonly wikidataId: string | null;
  /** Wikidata items of the current capitals (P36); several for a few countries (South Africa has three), empty where Wikidata lists none. */
  readonly capitalIds: readonly string[];
  /** ISO 639-1 codes (or ISO 639-3 where there is no 639-1 code) of the official languages (P37), sorted; empty where Wikidata lists none. */
  readonly officialLanguages: readonly string[];
  /** Side of the road traffic keeps to (P1622); null where Wikidata gives none or disagrees. */
  readonly drivingSide: "left" | "right" | null;
  /** true where Wikidata classes the country as landlocked, false where Natural Earth shows a coast, null when neither says. */
  readonly landlocked: boolean | null;
  /** The highest point (P610) and its elevation in metres (P2044); null where Wikidata gives none. */
  readonly highestPoint: { readonly wikidataId: string; readonly elevationM: number | null } | null;
  /** Wikidata's latest population figure (P1082) and its year; null where there is none. Not an official series. */
  readonly population: DatedFigure | null;
}

/** A UN M49 region or subregion, with its CLDR English name. */
export interface UnRegion {
  /** The M49 code, e.g. "019" (Americas) or "005" (South America); CLDR's "QO" (Outlying Oceania) for Antarctica. */
  readonly code: string;
  /** The CLDR English name, e.g. "South America". */
  readonly name: string;
}

/** A country's conventions from Unicode CLDR, from `@getpanorama/data/global/conventions`: common usage, not law. */
export interface CountryConventions {
  /** CLDR's most likely locale for the country, e.g. "pt-BR", "zh-Hant-TW"; one locale, not the list of languages used. */
  readonly locale: string;
  /** The calendar week, numbered as `Intl.Locale.prototype.getWeekInfo()` does: 1 is Monday, 7 Sunday. */
  readonly week: {
    /** First day of the week (7 in Brazil and the United States, 1 in most of Europe). */
    readonly firstDay: number;
    /** Weekend days, ascending ([6, 7] in most countries, [5, 6] in Israel). */
    readonly weekend: readonly number[];
    /** Minimal days in the first week of the year (4 is the ISO 8601 rule). */
    readonly minimalDays: number;
  };
  /** The preferred clock, as an Intl `hourCycle`: "h12" (1:00 PM) or "h23" (13:00). */
  readonly hourCycle: "h11" | "h12" | "h23" | "h24";
  /** "metric" in most countries, "US" in the United States and Liberia, "UK" in the United Kingdom and Myanmar. */
  readonly measurementSystem: "metric" | "US" | "UK";
  /** The usual temperature unit. */
  readonly temperatureUnit: "celsius" | "fahrenheit";
  /** The usual paper size. */
  readonly paperSize: "A4" | "US-Letter";
  /** The UN M49 continental region (Africa, Americas, Asia, Europe, Oceania); null where CLDR places the code in none. */
  readonly region: UnRegion | null;
  /** The UN M49 subregion; null where CLDR places the code directly in a region or in none. */
  readonly subregion: UnRegion | null;
  /** Decimal digits of each currency the country uses, by ISO 4217 code ({ BRL: 2 }, { JPY: 0 }); {} where it lists none. */
  readonly currencyDigits: Readonly<Record<string, number>>;
}

/** Facts about a first-level division from Wikidata (CC0) and Natural Earth, from `@getpanorama/data/global/facts`. */
export interface DivisionFacts {
  /** The Wikidata item, e.g. "Q175" for São Paulo; null where none matches the GeoNames ID or ISO 3166-2 code. */
  readonly wikidataId: string | null;
  /** Wikidata item of the current capital or seat (P36); null where Wikidata lists none or several. */
  readonly capitalId: string | null;
  /** GeoNames codes of the divisions of the same country it borders, sorted; [] for none (an island), null when unknown. */
  readonly neighbours: readonly string[] | null;
  /** Where `neighbours` comes from: Wikidata's "shares border with" (P47) or Natural Earth admin-1 adjacency; null with `neighbours`. */
  readonly neighboursSource: "wikidata" | "natural-earth" | null;
  /** GeoNames codes of divisions of other countries it borders, from Natural Earth, sorted; null when unknown. */
  readonly crossBorderNeighbours: readonly string[] | null;
  /** Whether its Natural Earth outline has a coast (the sea or the Caspian Sea); null where Natural Earth has no matching polygon. */
  readonly coastal: boolean | null;
  /** Area in km² from Wikidata (P2046); null where there is none. */
  readonly areaKm2: number | null;
  /** Wikidata's latest population figure (P1082) and its year; null where there is none. Not an official series. */
  readonly population: DatedFigure | null;
}
