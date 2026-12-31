// SPDX-License-Identifier: Apache-2.0
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { readCities } from "../sources/shared/city-files.mjs";
import { nameKinds, nameLoaderModule, nameLocales, namesSha256, readNameFiles } from "../sources/shared/country-name-files.mjs";
import { missingCurrencies, missingCurrencyNote, queriedCurrencies } from "../sources/bcb/ptax-coverage.mjs";
import { countryVersionHash } from "../sources/shared/country-version.mjs";
import { citiesVersionHash } from "../sources/shared/cities-version.mjs";
import {
  countryFactCountKeys, countryFactNameKinds, countryFactsSha256, divisionFactCountKeys, divisionFactsSha256, divisionNameKinds,
  factLocales, factSourceNames, fromSparse, readCountryFacts, readDivisionFacts,
} from "../sources/shared/fact-files.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const geography = "datasets/geography/global-countries";
const economics = "datasets/economics/world-bank-indicators";
const countries = JSON.parse(await readFile(resolve(root, geography, "countries.json"), "utf8"));
const countryManifest = JSON.parse(await readFile(resolve(root, geography, "manifest.json"), "utf8"));
// The World Bank snapshot is not distributed; validate it only where it exists (the manifest decides).
const hasIndicators = existsSync(resolve(root, economics, "manifest.json"));
const observations = hasIndicators ? JSON.parse(await readFile(resolve(root, economics, "observations.json"), "utf8")) : [];
const indicatorManifest = hasIndicators ? JSON.parse(await readFile(resolve(root, economics, "manifest.json"), "utf8")) : null;
const boundaries = JSON.parse(await readFile(resolve(root, "datasets/geography/global-countries/boundaries.json"), "utf8"));
const cities = await readCities(resolve(root, "datasets/geography/global-cities"));
const citiesManifest = JSON.parse(await readFile(resolve(root, "datasets/geography/global-cities/manifest.json"), "utf8"));
const divisions = JSON.parse(await readFile(resolve(root, "datasets/geography/global-cities/divisions.json"), "utf8"));
const quotes = JSON.parse(await readFile(resolve(root, "datasets/economics/bcb-ptax/observations.json"), "utf8"));
const quoteHistory = JSON.parse(await readFile(resolve(root, "datasets/economics/bcb-ptax/history.json"), "utf8"));
const quotesManifest = JSON.parse(await readFile(resolve(root, "datasets/economics/bcb-ptax/manifest.json"), "utf8"));
const fail = (message) => { throw new Error(`Global dataset validation failed: ${message}`); };

if (!Array.isArray(countries) || countries.length < 200) fail("expected a substantial GeoNames country/area dataset");
if (hasIndicators && (!Array.isArray(observations) || observations.length === 0)) fail("World Bank observations are empty");
if (countryManifest.counts.countriesOrAreas !== countries.length) fail("country count does not match manifest");
// The public type promises these arrays on every record, even when empty.
for (const country of countries) {
  if (!Array.isArray(country.callingCodes) || country.callingCodes.some((code) => !/^\+\d[\d-]*$/.test(code))) fail(`${country.codes?.iso2}: invalid callingCodes`);
  if (country.topLevelDomain !== null && !/^\.[a-z]{2}$/.test(country.topLevelDomain)) fail(`${country.codes?.iso2}: invalid topLevelDomain`);
  if (country.postalCode !== null) {
    try { if (country.postalCode.pattern !== null && !/^\^\(\?:.*\)\$$/.test(country.postalCode.pattern)) throw new Error("not anchored"); new RegExp(country.postalCode.pattern ?? ""); }
    catch (error) { fail(`${country.codes?.iso2}: invalid postal code pattern (${error.message})`); }
  }
}
for (const country of countries) if (!Array.isArray(country.timeZones) || !Array.isArray(country.languageNamesPortuguese)) fail(`${country.codes?.iso2}: timeZones and languageNamesPortuguese must be arrays`);
if (countryManifest.counts.withBoundary !== boundaries.length) {
  fail("boundary count does not match manifest");
}
if (hasIndicators && indicatorManifest.counts.observations !== observations.length) fail("observation count does not match manifest");
if (countryManifest.contentSha256 !== createHash("sha256").update(JSON.stringify(countries)).digest("hex")) {
  fail("country content hash does not match manifest");
}
if (hasIndicators && indicatorManifest.contentSha256 !== createHash("sha256").update(JSON.stringify(observations)).digest("hex")) {
  fail("indicator content hash does not match manifest");
}
for (const [label, data, manifest] of [["cities", cities, citiesManifest], ["PTAX quotes", quotes, quotesManifest]]) {
  if (!Array.isArray(data) || data.length === 0) fail(`${label} are empty`);
  if (manifest.contentSha256 !== createHash("sha256").update(JSON.stringify(data)).digest("hex")) fail(`${label} content hash does not match manifest`);
}
if (citiesManifest.counts.places !== cities.length || citiesManifest.counts.countries !== new Set(cities.map((city) => city.countryCode)).size) fail("city counts do not match manifest");
const sha256 = (value) => createHash("sha256").update(JSON.stringify(value)).digest("hex");
if (quotesManifest.historySha256 !== sha256(quoteHistory)) fail("PTAX history hash does not match manifest");
if (citiesManifest.divisionsSha256 !== sha256(divisions)) fail("administrative division hash does not match manifest");
if (citiesManifest.versionHash !== citiesVersionHash({ contentSha256: citiesManifest.contentSha256, divisionsSha256: citiesManifest.divisionsSha256, factsSha256: citiesManifest.factsSha256 ?? null })) fail("city version hash does not cover its places, divisions and division facts");
if (citiesManifest.counts.administrativeDivisions !== divisions.length) fail("administrative division count does not match manifest");
if (new Set(divisions.map((division) => division.isoCode).filter(Boolean)).size !== divisions.filter((division) => division.isoCode).length) fail("two divisions share an ISO 3166-2 code");
const countryIdByCode = new Map(countries.map((country) => [country.codes.iso2, country.id]));
let previousDivisionCode = "";
for (const division of divisions) {
  const [countryCode, admin1Code, extra] = division.code.split(".");
  if (extra !== undefined || countryCode !== division.countryCode || admin1Code !== division.admin1Code || countryIdByCode.get(countryCode) !== division.countryId) fail(`division ${division.code}: code, country and admin1 code disagree`);
  if (!division.name?.trim() || !division.asciiName?.trim() || !/^\d+$/.test(division.geoNamesId)) fail(`division ${division.code}: name or GeoNames ID missing`);
  if (division.isoCode !== null && (typeof division.isoCode !== "string" || !division.isoCode.startsWith(`${division.countryCode}-`) || !/^[A-Z]{2}-[A-Z0-9]{1,3}$/.test(division.isoCode))) fail(`division ${division.code}: invalid ISO 3166-2 code`);
  if (division.code <= previousDivisionCode) fail(`divisions must be sorted and unique by code (${division.code})`);
  previousDivisionCode = division.code;
}
if (quotesManifest.versionHash !== sha256({ contentSha256: quotesManifest.contentSha256, historySha256: quotesManifest.historySha256 })) fail("PTAX version hash does not cover its quotes and history");
if (quotesManifest.counts.observations !== quotes.length || quotesManifest.counts.currencies !== quotes.length || quotesManifest.counts.history !== quoteHistory.length) fail("PTAX counts do not match manifest");
const ids = new Set();
const iso2Codes = new Set();
const iso3Codes = new Set();
const flagSource = countryManifest.sources?.find((source) => source.name === "Twemoji flag graphics");
const flagHashesInCountryOrder = {};
for (const country of countries) {
  if (!country.id || !country.name || !/^[A-Z]{2}$/.test(country.codes?.iso2 ?? "") || !/^[A-Z]{3}$/.test(country.codes?.iso3 ?? "")) {
    fail(`invalid country identity: ${JSON.stringify(country)}`);
  }
  if (ids.has(country.id)) fail(`duplicate Panorama country ID ${country.id}`);
  if (iso2Codes.has(country.codes.iso2)) fail(`duplicate ISO-2 code ${country.codes.iso2}`);
  if (iso3Codes.has(country.codes.iso3)) fail(`duplicate ISO-3 code ${country.codes.iso3}`);
  if ("boundary" in country) fail(`${country.codes.iso3}: boundaries belong in boundaries.json`);
  if (!Array.isArray(country.neighbourCodes) || !Array.isArray(country.neighbourIds)) {
    fail(`invalid neighbour collections for ${country.codes.iso3}`);
  }
  // The public types promise these fields on every country.
  if (typeof country.flagEmoji !== "string" || !country.flagEmoji) fail(`invalid flag emoji for ${country.codes.iso2}`);
  if (typeof country.flagImage !== "string") fail(`missing flag image for ${country.codes.iso2}`);
  if (!/^\d+$/.test(country.geoNamesId ?? "")) fail(`missing GeoNames ID for ${country.codes.iso2}`);
  if (!["AF", "AN", "AS", "EU", "NA", "OC", "SA"].includes(country.continent)) fail(`invalid continent for ${country.codes.iso2}`);
  if (!(typeof country.areaKm2 === "number" && country.areaKm2 >= 0)) fail(`invalid area for ${country.codes.iso2}`);
  if (country.flagImage !== null && country.flagImage !== undefined) {
    if (!/^flags\/[a-z]{2}\.svg$/.test(country.flagImage)) fail(`invalid flag image path for ${country.codes.iso2}`);
    const image = await readFile(resolve(root, geography, country.flagImage));
    const hash = createHash("sha256").update(image).digest("hex");
    if (flagSource?.assetSha256?.[country.codes.iso2] !== hash) fail(`flag image hash does not match manifest for ${country.codes.iso2}`);
    flagHashesInCountryOrder[country.codes.iso2] = hash;
  }
  ids.add(country.id);
  iso2Codes.add(country.codes.iso2);
  iso3Codes.add(country.codes.iso3);
}
if (Object.keys(flagHashesInCountryOrder).length) {
  if (!flagSource || countryManifest.counts.flagImages !== Object.keys(flagHashesInCountryOrder).length) fail("flag image count does not match manifest");
  if (countryManifest.flagImageAssetsSha256 !== createHash("sha256").update(JSON.stringify(flagHashesInCountryOrder)).digest("hex")) fail("flag image collection hash does not match manifest");
}
// Boundaries: one per country at most, linked by ID and ISO-3, valid polygons, covered by the hash and the version.
const boundaryCountry = new Map(countries.map((country) => [country.id, country]));
const seenBoundaries = new Set();
for (const boundary of boundaries) {
  const country = boundaryCountry.get(boundary.countryId);
  if (!country || country.codes.iso3 !== boundary.iso3 || seenBoundaries.has(boundary.countryId)) fail(`boundary ${boundary.iso3}: unknown or repeated country`);
  if (!["Polygon", "MultiPolygon"].includes(boundary.geometry?.type)) fail(`invalid geometry for ${boundary.iso3}`);
  seenBoundaries.add(boundary.countryId);
}
if (countryManifest.boundariesSha256 !== createHash("sha256").update(JSON.stringify(boundaries)).digest("hex")) fail("boundary hash does not match manifest");
// Names in other languages: one file per kind and listed locale, keyed by codes the records use, covered by the hash and the version.
const namesByKind = await readNameFiles(resolve(root, geography));
const geoNamesLanguageCodes = new Set(countries.flatMap((country) => country.languages.map((tag) => tag.split("-")[0].toLowerCase())));
// The official languages of facts.json (Wikidata) are named in the language files too.
const officialLanguageCodes = new Set(Object.values((await readCountryFacts(resolve(root, geography)))?.facts ?? {}).flatMap((facts) => facts.officialLanguages ?? []));
if (Object.keys(namesByKind).length) {
  const sortedLocales = JSON.stringify([...nameLocales].sort());
  const knownCodes = {
    country: new Set(countries.map((country) => country.codes.iso2)),
    currency: new Set(countries.flatMap((country) => country.currencies.map((currency) => currency.code))),
    language: new Set([...countries.flatMap((country) => country.languages.map((tag) => tag.split("-")[0].toLowerCase())), ...officialLanguageCodes]),
  };
  const minimumShare = { country: 0.98, currency: 0.98, language: 0.4 };
  for (const kind of Object.keys(nameKinds)) {
    const byLocale = namesByKind[kind];
    if (!byLocale || JSON.stringify(Object.keys(byLocale)) !== sortedLocales) fail(`${kind} name files do not match the locale list`);
    for (const [locale, names] of Object.entries(byLocale)) {
      for (const [code, name] of Object.entries(names)) if (!knownCodes[kind].has(code) || typeof name !== "string" || !name.trim()) fail(`${kind} names ${locale}: invalid name for ${code}`);
      // Language coverage counts GeoNames' codes only, as the importer does; the rarer official ones would lower it.
      const shareCodes = kind === "language" ? geoNamesLanguageCodes : knownCodes[kind];
      if ([...shareCodes].filter((code) => Object.hasOwn(names, code)).length < shareCodes.size * minimumShare[kind]) fail(`${kind} names ${locale}: too few names`);
    }
  }
  if (countryManifest.counts.nameLocales !== nameLocales.length) fail("name locale count does not match manifest");
  if (countryManifest.namesSha256 !== namesSha256(namesByKind)) fail("name files hash does not match manifest");
  const loaders = await readFile(resolve(root, "src/global/country-name-loaders.ts"), "utf8").catch(() => null);
  if (loaders !== nameLoaderModule(nameLocales)) fail("src/global/country-name-loaders.ts is out of date; run npm run data:update:names");
} else if (countryManifest.namesSha256) fail("manifest lists name files that are missing");
// CLDR conventions: one entry per country in record order, with the fields and values the importer writes.
const conventionsPath = resolve(root, geography, "conventions.json");
if (existsSync(conventionsPath)) {
  const text = (await readFile(conventionsPath, "utf8")).trimEnd();
  const conventions = JSON.parse(text);
  if (countryManifest.conventionsSha256 !== createHash("sha256").update(text).digest("hex")) fail("conventions hash does not match manifest");
  if (JSON.stringify(Object.keys(conventions)) !== JSON.stringify(countries.map((country) => country.codes.iso2))) fail("conventions.json must hold every country, in countries.json order; run npm run data:update:names");
  if (countryManifest.counts.countriesWithConventions !== Object.keys(conventions).length) fail("conventions count does not match manifest");
  const day = (value) => Number.isInteger(value) && value >= 1 && value <= 7;
  const region = (value, pattern) => value === null || (pattern.test(value.code) && typeof value.name === "string" && value.name.trim() !== "");
  for (const country of countries) {
    const entry = conventions[country.codes.iso2];
    if (JSON.stringify(Object.keys(entry)) !== JSON.stringify(["locale", "week", "hourCycle", "measurementSystem", "temperatureUnit", "paperSize", "region", "subregion", "currencyDigits"])
      || !/^[a-z]{2,3}(-[A-Z][a-z]{3})?-[A-Z]{2}$/.test(entry.locale) || !entry.locale.endsWith(`-${country.codes.iso2}`)
      || !day(entry.week.firstDay) || !Array.isArray(entry.week.weekend) || !entry.week.weekend.length || !entry.week.weekend.every(day) || !day(entry.week.minimalDays)
      || !["h11", "h12", "h23", "h24"].includes(entry.hourCycle) || !["metric", "US", "UK"].includes(entry.measurementSystem)
      || !["celsius", "fahrenheit"].includes(entry.temperatureUnit) || !["A4", "US-Letter"].includes(entry.paperSize)
      || !region(entry.region, /^(002|009|019|142|150)$/) || !region(entry.subregion, /^(\d{3}|QO)$/) || (entry.subregion && !entry.region)
      || JSON.stringify(Object.keys(entry.currencyDigits)) !== JSON.stringify([...new Set(country.currencies.map((currency) => currency.code))])
      || !Object.values(entry.currencyDigits).every((digits) => Number.isInteger(digits) && digits >= 0 && digits <= 4)) fail(`${country.codes.iso2}: malformed conventions`);
  }
} else if (countryManifest.conventionsSha256) fail("manifest lists conventions that are missing");
const countryVersion = countryVersionHash({ contentSha256: countryManifest.contentSha256, flagImageAssetsSha256: countryManifest.flagImageAssetsSha256 ?? null, boundariesSha256: countryManifest.boundariesSha256, namesSha256: countryManifest.namesSha256 ?? null, factsSha256: countryManifest.factsSha256 ?? null, conventionsSha256: countryManifest.conventionsSha256 ?? null });
if (countryManifest.versionHash !== countryVersion) fail("dataset version hash must cover the records, the flag images, the boundaries, the names, the facts and the conventions");

const cityIds = new Set();
for (const city of cities) {
  if (!city.id || !city.sourceId || !ids.has(city.countryId) || !(Math.abs(city.latitude) <= 90) || !(Math.abs(city.longitude) <= 180)
    || (city.population !== null && !(Number.isInteger(city.population) && city.population > 0))) fail(`invalid city record ${JSON.stringify(city)}`);
  if (city.population !== null && (!Number.isInteger(city.population) || city.population < 0)) fail(`invalid city population for ${city.id}`);
  if (city.administrativeLevel2Name !== null && (typeof city.administrativeLevel2Name !== "string" || !city.administrativeLevel2Name)) fail(`${city.id}: invalid administrativeLevel2Name`);
  // The public type promises a time zone for every place.
  if (typeof city.timezone !== "string" || !/^[A-Za-z_]+(\/[A-Za-z0-9_+-]+)+$/.test(city.timezone)) fail(`${city.id}: missing or invalid time zone`);
  if (cityIds.has(city.id)) fail(`duplicate city ID ${city.id}`);
  cityIds.add(city.id);
}
// Record shape: the public types promise exactly these fields. A new or missing field must be a deliberate change here,
// in the types and in the changelog, never a side effect of a data update.
const recordShapes = [
  ["country", countries, "areaKm2,callingCodes,capital,codes,continent,currencies,flagEmoji,flagImage,geoNamesId,id,languageNamesPortuguese,languages,name,names,neighbourCodes,neighbourIds,postalCode,timeZones,topLevelDomain"],
  ["place", cities, "administrativeCodes,administrativeLevel2Name,asciiName,countryCode,countryId,featureCode,id,latitude,longitude,name,population,sourceId,sourceModifiedAt,timezone"],
  ["division", divisions, "admin1Code,asciiName,code,countryCode,countryId,geoNamesId,isoCode,name"],
];
for (const [label, records, expected] of recordShapes) {
  for (const record of records) {
    const keys = Object.keys(record).sort().join(",");
    if (keys !== expected) fail(`${label} ${record.id ?? record.code}: fields changed (${keys})`);
  }
}
// Our joins and transformations: what Panorama derives must agree with itself.
const countryByCode = new Map(countries.map((country) => [country.codes.iso2, country]));
for (const country of countries) {
  const { iso2 } = country.codes;
  if (country.codes.isoNumeric !== null && !/^\d{3}$/.test(country.codes.isoNumeric)) fail(`${iso2}: isoNumeric must be three digits or null`);
  if (country.currencies.some((currency) => !/^[A-Z]{3}$/.test(currency.code))) fail(`${iso2}: invalid currency code`);
  if (country.languages.some((tag) => !/^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/.test(tag))) fail(`${iso2}: invalid language tag`);
  if (country.neighbourCodes.length !== country.neighbourIds.length) fail(`${iso2}: neighbourCodes and neighbourIds differ in length`);
  country.neighbourCodes.forEach((code, index) => {
    if (code === iso2 || countryByCode.get(code)?.id !== country.neighbourIds[index]) fail(`${iso2}: neighbour ${code} is unknown or does not match its ID`);
  });
}
for (const city of cities) {
  if (countryByCode.get(city.countryCode)?.id !== city.countryId) fail(`${city.id}: countryCode and countryId point to different countries`);
  const { level1, level2 } = city.administrativeCodes ?? {};
  if ((level1 !== null && typeof level1 !== "string") || (level2 !== null && typeof level2 !== "string")) fail(`${city.id}: administrative codes must be strings or null`);
}
const quoteCurrencies = new Set();
for (const quote of quotes) {
  if (!/^[A-Z]{3}$/.test(quote.baseCurrency) || quote.quoteCurrency !== "BRL" || !/^\d{4}-\d{2}-\d{2}$/.test(quote.referenceDate)) fail(`invalid PTAX identity/date ${JSON.stringify(quote)}`);
  if (!(quote.rateBuy > 0) || !(quote.rateSell > 0) || quote.rateBuy > quote.rateSell) fail(`invalid PTAX rates for ${quote.baseCurrency}`);
  if (quoteCurrencies.has(quote.baseCurrency)) fail(`duplicate PTAX currency ${quote.baseCurrency}`);
  quoteCurrencies.add(quote.baseCurrency);
}
const queried = queriedCurrencies(quotesManifest);
const requestedQuoteCurrencies = Object.keys(quotesManifest.sources?.[0]?.responses ?? {}).sort();
if (requestedQuoteCurrencies.join(",") !== [...queried].sort().join(",")) fail("PTAX source response hashes must account for every configured currency");
const unrequested = [...quoteCurrencies].filter((currency) => !queried.includes(currency));
if (unrequested.length) fail(`PTAX quotes for currencies that were not requested: ${unrequested.join(",")}`);
const gapNotes = quotesManifest.limitations.filter((item) => /no observations/.test(item));
const expectedGapNote = missingCurrencyNote(quotes, queried);
if (expectedGapNote ? !gapNotes.length || gapNotes.some((item) => !item.includes(`. ${expectedGapNote}`)) : gapNotes.length) {
  fail(`PTAX manifest must explain exactly the currencies queried without a closing bulletin: ${missingCurrencies(quotes, queried).join(",") || "none"}`);
}
let previousQuote;
const latestByCurrency = new Map();
for (const quote of quoteHistory) {
  if (!/^[A-Z]{3}$/.test(quote.baseCurrency) || quote.quoteCurrency !== "BRL" || !/^\d{4}-\d{2}-\d{2}$/.test(quote.referenceDate) || quote.bulletinType !== "Fechamento") fail(`invalid PTAX history row ${JSON.stringify(quote)}`);
  if (!(quote.rateBuy > 0) || !(quote.rateSell > 0) || quote.rateBuy > quote.rateSell) fail(`invalid PTAX history rates for ${quote.baseCurrency} on ${quote.referenceDate}`);
  if (previousQuote && (previousQuote.baseCurrency.localeCompare(quote.baseCurrency) || previousQuote.referenceDate.localeCompare(quote.referenceDate)) >= 0) fail(`PTAX history is not sorted by currency and date, or repeats a day, at ${quote.baseCurrency} ${quote.referenceDate}`);
  previousQuote = quote;
  latestByCurrency.set(quote.baseCurrency, quote);
}
if (JSON.stringify([...latestByCurrency.values()]) !== JSON.stringify(quotes)) fail("PTAX latest quotes are not the last closing of each currency in the history");
const quoteDates = quoteHistory.map((quote) => quote.referenceDate).sort();
if (quotesManifest.referencePeriod?.from !== quoteDates[0] || quotesManifest.referencePeriod?.to !== quoteDates.at(-1)) fail("PTAX reference period does not match its quotes");

// CLDR names: present only together with their source, counted in the manifest, never blank.
const cldrSource = countryManifest.sources?.find((source) => source.name === "Unicode CLDR");
const cldrNamed = countries.filter((country) => country.names.cldrPortuguese !== undefined && country.names.cldrPortuguese !== null);
if (countries.some((country) => country.names.cldrPortuguese !== undefined && country.names.cldrPortuguese !== null && (typeof country.names.cldrPortuguese !== "string" || !country.names.cldrPortuguese.trim()))) fail("CLDR Portuguese names must be non-empty text or null");
if (cldrNamed.length && (!cldrSource?.responses?.territories?.sha256 || !cldrSource?.responses?.license?.sha256)) fail("CLDR names need the Unicode CLDR source with response hashes in the manifest");
if (cldrSource && countryManifest.counts.cldrPortugueseNames !== cldrNamed.length) fail("CLDR Portuguese name count does not match manifest");
for (const country of countries.filter((item) => item.languageNamesPortuguese !== undefined)) {
  if (!cldrSource) fail(`${country.codes.iso2}: language names need the Unicode CLDR source in the manifest`);
  if (!Array.isArray(country.languageNamesPortuguese) || country.languageNamesPortuguese.length !== country.languages.length
    || country.languageNamesPortuguese.some((name) => name !== null && (typeof name !== "string" || !name.trim()))) fail(`${country.codes.iso2}: languageNamesPortuguese must line up with languages`);
}
// IANA time zones: only with their source, counted, and well-formed (tests check them against Intl).
const timeZoneSource = countryManifest.sources?.find((source) => source.name === "IANA Time Zone Database");
const withTimeZones = countries.filter((country) => country.timeZones !== undefined);
if (withTimeZones.length && !timeZoneSource?.sourceArchiveSha256) fail("time zones need the IANA Time Zone Database source with its archive hash in the manifest");
for (const country of withTimeZones) {
  if (!Array.isArray(country.timeZones) || new Set(country.timeZones).size !== country.timeZones.length
    || country.timeZones.some((zone) => typeof zone !== "string" || !/^[A-Za-z_]+(\/[A-Za-z0-9_+-]+)+$/.test(zone))) fail(`${country.codes.iso2}: timeZones must be distinct IANA zone names`);
}
if (timeZoneSource && countryManifest.counts.countriesWithTimeZones !== countries.filter((country) => country.timeZones?.length).length) fail("time zone country count does not match manifest");
const countryIdByIso2 = new Map(countries.map((country) => [country.codes.iso2, country.id]));
for (const country of countries) {
  const expectedNeighbourIds = country.neighbourCodes.map((code) => countryIdByIso2.get(code)).filter(Boolean);
  if (JSON.stringify(country.neighbourIds) !== JSON.stringify(expectedNeighbourIds)) {
    fail(`neighbour IDs do not match neighbour codes for ${country.codes.iso3}`);
  }
}

// Wikidata and Natural Earth facts: present only with their sources and hash, one record per country and division in
// snapshot order, name lists no longer than the records, counts that match.
const qid = (value) => value === null || (typeof value === "string" && /^Q\d+$/.test(value));
const figure = (value) => value === null || (Number.isSafeInteger(value?.value) && value.value > 0 && (value.year === null || Number.isInteger(value.year)) && Object.keys(value).length === 2);
const nameValue = (value) => value === undefined || (typeof value === "string" && value.trim() === value && value !== "") || (Array.isArray(value) && value.length > 1 && value.every((item) => item === null || typeof item === "string"));
function checkNames(label, files, kinds, length) {
  if (JSON.stringify(Object.keys(files).sort()) !== JSON.stringify([...factLocales].sort())) fail(`${label}: name files must cover exactly the ${factLocales.length} locales`);
  for (const [locale, file] of Object.entries(files)) {
    if (JSON.stringify(Object.keys(file)) !== JSON.stringify(kinds)) fail(`${label} ${locale}: kinds must be ${kinds.join(", ")}`);
    for (const kind of kinds) {
      let values;
      try { values = fromSparse(file[kind], length); } catch (error) { fail(`${label} ${locale} ${kind}: ${error.message}; run npm run data:update:facts`); }
      if (file[kind].some((value, index) => typeof value === "number" && (!Number.isInteger(value) || value < 1 || typeof file[kind][index + 1] === "number")) || !values.every(nameValue)) fail(`${label} ${locale} ${kind}: malformed list`);
    }
  }
}
const factSourcesPresent = (manifest) => factSourceNames.every((name) => manifest.sources?.some((source) => source.name === name));
const countryFactFiles = await readCountryFacts(resolve(root, geography));
if (countryFactFiles) {
  if (!countryManifest.factsSha256 || countryFactsSha256(countryFactFiles) !== countryManifest.factsSha256) fail("country facts hash does not match manifest");
  if (!factSourcesPresent(countryManifest)) fail("country facts need the Wikidata and Natural Earth sources in the manifest");
  if (JSON.stringify(Object.keys(countryFactFiles.facts)) !== JSON.stringify(countries.map((country) => country.codes.iso2))) fail("facts.json must hold every country, in countries.json order; run npm run data:update:facts");
  for (const [code, facts] of Object.entries(countryFactFiles.facts)) {
    if (JSON.stringify(Object.keys(facts)) !== JSON.stringify(["wikidataId", "capitalIds", "officialLanguages", "drivingSide", "landlocked", "highestPoint", "population"])
      || !qid(facts.wikidataId) || !Array.isArray(facts.capitalIds) || !facts.capitalIds.every((value) => value !== null && qid(value))
      || !Array.isArray(facts.officialLanguages) || facts.officialLanguages.some((language) => !/^[a-z]{2,3}$/.test(language))
      || ![null, "left", "right"].includes(facts.drivingSide) || ![null, true, false].includes(facts.landlocked)
      || !(facts.highestPoint === null || (qid(facts.highestPoint.wikidataId) && facts.highestPoint.wikidataId && (facts.highestPoint.elevationM === null || Number.isFinite(facts.highestPoint.elevationM))))
      || !figure(facts.population)) fail(`${code}: malformed country facts`);
  }
  checkNames("country fact names", countryFactFiles.names, countryFactNameKinds, countries.length);
  const counted = Object.values(countryFactFiles.facts);
  const expected = { countriesWithWikidataId: counted.filter((facts) => facts.wikidataId).length, countriesWithCapitalIds: counted.filter((facts) => facts.capitalIds.length).length,
    countriesWithOfficialLanguages: counted.filter((facts) => facts.officialLanguages.length).length, countriesWithDrivingSide: counted.filter((facts) => facts.drivingSide).length,
    countriesWithLandlocked: counted.filter((facts) => facts.landlocked !== null).length, countriesWithHighestPoint: counted.filter((facts) => facts.highestPoint).length,
    countriesWithPopulation: counted.filter((facts) => facts.population).length, factNameLocales: factLocales.length };
  for (const key of countryFactCountKeys) if (countryManifest.counts[key] !== expected[key]) fail(`country fact count ${key} does not match manifest`);
} else if (countryManifest.factsSha256) fail("manifest lists country facts that are missing");
const divisionFactFiles = await readDivisionFacts(resolve(root, "datasets/geography/global-cities"));
if (divisionFactFiles) {
  if (!citiesManifest.factsSha256 || divisionFactsSha256(divisionFactFiles) !== citiesManifest.factsSha256) fail("division facts hash does not match manifest");
  if (!factSourcesPresent(citiesManifest)) fail("division facts need the Wikidata and Natural Earth sources in the manifest");
  const codes = new Set(divisions.map((division) => division.code));
  const inFiles = Object.entries(divisionFactFiles.facts).flatMap(([country, byCode]) => Object.keys(byCode).map((code) => (code.startsWith(`${country}.`) ? code : `!${code}`)));
  if (JSON.stringify(inFiles) !== JSON.stringify(divisions.map((division) => division.code))) fail("division-facts must hold every division, by country, in divisions.json order; run npm run data:update:facts");
  const counted = [];
  for (const byCode of Object.values(divisionFactFiles.facts)) for (const [code, facts] of Object.entries(byCode)) {
    counted.push(facts);
    const list = (value, sameCountry) => value === null || (Array.isArray(value) && value.every((other) => codes.has(other) && other !== code && (other.slice(0, 2) === code.slice(0, 2)) === sameCountry));
    if (JSON.stringify(Object.keys(facts)) !== JSON.stringify(["wikidataId", "capitalId", "neighbours", "neighboursSource", "crossBorderNeighbours", "coastal", "areaKm2", "population"])
      || !qid(facts.wikidataId) || !qid(facts.capitalId) || !list(facts.neighbours, true) || !list(facts.crossBorderNeighbours, false)
      || (facts.neighbours === null ? facts.neighboursSource !== null : !["wikidata", "natural-earth"].includes(facts.neighboursSource))
      || ![null, true, false].includes(facts.coastal) || !(facts.areaKm2 === null || (Number.isFinite(facts.areaKm2) && facts.areaKm2 > 0)) || !figure(facts.population)) fail(`${code}: malformed division facts`);
  }
  checkNames("division names", divisionFactFiles.names, divisionNameKinds, divisions.length);
  const expected = { divisionsWithWikidataId: counted.filter((facts) => facts.wikidataId).length, divisionsWithCapitalId: counted.filter((facts) => facts.capitalId).length,
    divisionsWithNeighbours: counted.filter((facts) => facts.neighbours).length, divisionsWithCrossBorderNeighbours: counted.filter((facts) => facts.crossBorderNeighbours).length,
    divisionsWithCoastal: counted.filter((facts) => facts.coastal !== null).length, divisionsWithArea: counted.filter((facts) => facts.areaKm2 !== null).length,
    divisionsWithPopulation: counted.filter((facts) => facts.population).length, divisionNameLocales: factLocales.length };
  for (const key of divisionFactCountKeys) if (citiesManifest.counts[key] !== expected[key]) fail(`division fact count ${key} does not match manifest`);
} else if (citiesManifest.factsSha256) fail("manifest lists division facts that are missing");

const indicatorCodes = new Set((indicatorManifest?.indicators ?? []).map((indicator) => indicator.code));
const countryById = new Map(countries.map((country) => [country.id, country]));
for (const observation of observations) {
  if (!ids.has(observation.countryId)) fail(`orphan observation for ${observation.countryId}`);
  const country = countryById.get(observation.countryId);
  if (country.codes.iso3 !== observation.countryCode) fail(`country code does not match ${observation.countryId}`);
  if (!indicatorCodes.has(observation.indicatorCode)) fail(`unknown indicator ${observation.indicatorCode}`);
  if (!/^20(?:2[0-5])$/.test(observation.referencePeriod)) fail(`unexpected period ${observation.referencePeriod}`);
  if (!Number.isFinite(observation.value)) fail(`non-finite indicator value for ${observation.countryCode}`);
}

console.log(`Global data valid: ${countries.length} countries/areas, ${cities.length} GeoNames places, ${quotes.length} BCB PTAX quotes, ${countryManifest.counts.withBoundary} boundaries, ${hasIndicators ? `${observations.length} indicator observations` : "no World Bank snapshot"}.`);
