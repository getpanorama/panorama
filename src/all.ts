// SPDX-License-Identifier: Apache-2.0
/**
 * Compatibility entry point containing the complete public API.
 * Prefer domain subpaths when an application only needs one dataset.
 */
export { getCountry, searchCountries, getCountriesByCallingCode, getCountriesByCurrency, countries, countriesManifest } from "./global/countries.js";
export type { CountryQueryOptions, PanoramaLocale, ContinentCode, CountryOrArea, GlobalDatasetManifest } from "./global/countries.js";
export type { DeepReadonly } from "./shared/immutable.js";
export { getCountryBoundary, countryBoundaries } from "./global/boundaries.js";
export { loadCities, searchCities, cityCountryCodes } from "./global/city-loader.js";
export { loadAdministrativeDivisions } from "./global/division-loader.js";
export { countryNameLocales, resolveCountryNameLocale, loadCountryNames, getCountryName, findCountryCodeByName, loadCurrencyNames, getCurrencyName, loadLanguageNames, getLanguageName, getCountryCapitalNames, getDemonym, getHighestPointName, getDivisionName, getDivisionCapitalName } from "./global/country-names.js";
export type { CountryNames, CurrencyNames, LanguageNames } from "./global/country-names.js";
export type { CountryBoundary } from "./global/types.js";
export { getCitiesByCountry, cities, citiesManifest, administrativeDivisions, getAdministrativeDivision, getAdministrativeDivisions, getCityAdministrativeDivision, searchAdministrativeDivisions } from "./global/cities.js";
export type { AdministrativeDivision, GlobalCity } from "./global/types.js";
export { getCurrencyQuote, getCurrencyQuotes, getCurrencyQuoteHistory, currencyQuotes, currencyQuoteHistory, currencyQuotesManifest } from "./economics/ptax.js";
export type { CurrencyQuote } from "./global/types.js";
export type { CurrencyQuoteHistoryOptions } from "./economics/ptax.js";
export { getEuropeanRegionalPopulation, europeanRegionalPopulation, europeanRegionalPopulationManifest } from "./europe/index.js";
export type { EuropeanRegionalPopulationManifest, EuropeanRegionalPopulationObservation } from "./europe/index.js";
export { getWikipediaTrends, getCountryWikipediaTrends, getNewsAttention, wikipediaTrendLanguages, wikipediaTrends, newsAttention, weeklyTrendsManifest } from "./trends/index.js";
export type { NewsAttention, WeeklyTrendsManifest, WikipediaTrend } from "./trends/index.js";
export { getAreaCode, getStatesByAreaCode, getAreaCodesByState, areaCodes, areaCodesManifest } from "./brazil/area-codes.js";
export type { AreaCode, AreaCodeState, AreaCodesManifest } from "./brazil/area-codes.js";
export { getCountryFacts, loadCountryDivisionFacts, loadDivisionFacts } from "./global/facts.js";
export type { CountryFacts, DatedFigure, DivisionFacts } from "./global/facts.js";
export { getCountryCodesInRegion, getCountryConventions } from "./global/conventions.js";
export type { CountryConventions, UnRegion } from "./global/conventions.js";
export { getBiome, getBiomesByState, getStateBiomes, getBiomeName, biomes, stateBiomes, biomesManifest } from "./brazil/biomes.js";
export type { Biome, BiomeId, StateBiomes, BiomesManifest } from "./brazil/biomes.js";
export { getDataset, getSchemaCatalog, listDatasets } from "./public-catalog.js";
export type { PublicDatasetId, PublicDataset, PublicSchemaCatalog, PublicSchemaField, PublicForeignKey, PublicSchemaResource } from "./public-catalog.js";
