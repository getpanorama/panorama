// SPDX-License-Identifier: Apache-2.0
/**
 * Compatibility entry point containing the complete public API.
 * Prefer domain subpaths when an application only needs one dataset.
 */
export { getCountry, searchCountries, countries, countriesManifest } from "./global/countries.js";
export type { CountryQueryOptions, PanoramaLocale, CountryOrArea } from "./global/countries.js";
export { getCitiesByCountry, cities, citiesManifest } from "./global/cities.js";
export type { GlobalCity } from "./global/types.js";
export { getCurrencyQuotes, currencyQuotes, currencyQuotesManifest } from "./economics/ptax.js";
export type { CurrencyQuote } from "./global/types.js";
export { getEuropeanRegionalPopulation, europeanRegionalPopulation, europeanRegionalPopulationManifest } from "./europe/index.js";
export type { EuropeanRegionalPopulationManifest, EuropeanRegionalPopulationObservation } from "./europe/index.js";
export { getDataset, getSchemaCatalog, listDatasets } from "./public-catalog.js";
export type { PublicDataset, PublicSchemaCatalog, PublicSchemaField, PublicForeignKey, PublicSchemaResource } from "./public-catalog.js";
