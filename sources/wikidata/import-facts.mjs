// SPDX-License-Identifier: Apache-2.0
// Facts about countries and first-level divisions from Wikidata (CC0) and Natural Earth admin-1 (public domain):
// capitals, demonyms, official languages, driving side, landlocked, highest point, population, area and bordering
// divisions, with names in the CLDR locales of the country name files. Writes the fact files of
// sources/shared/fact-files.mjs into global-countries and global-cities and records the queries, response hashes,
// transformations and limitations in both manifests. Run scripts/generate-city-modules.mjs afterwards.
import { createHash } from "node:crypto";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { nextDatasetVersion } from "../shared/dataset-version.mjs";
import { countryVersionHash, snapshotSha256 } from "../shared/country-version.mjs";
import { citiesVersionHash } from "../shared/cities-version.mjs";
import {
  countryFactNameKinds, countryFactNamesDirectory, countryFactsFile, countryFactsSha256, divisionFactsDirectory, divisionFactsSha256,
  divisionNameKinds, divisionNamesDirectory, factLocaleParents, factNoteMarker, factSourceNames, factLocales, languagesOf, toSparse, allWikidataLanguages,
} from "../shared/fact-files.mjs";
import { admin1Topology } from "../natural-earth/admin1-topology.mjs";
import { bestRanked, csvRecords, demonymsByLanguage, latestFigure, quantity, singleValue } from "./facts.mjs";
import { acquireTransactionalResourceLocks, createStagingDirectory, promoteDirectorySet, recoverDirectoryFor } from "../shared/transactional-directory.mjs";
import { assertNotShrunk, fetchSource } from "../shared/fetch.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const countriesDirectory = resolve(root, "datasets/geography/global-countries");
const citiesDirectory = resolve(root, "datasets/geography/global-cities");
const releaseLocks = await acquireTransactionalResourceLocks([countriesDirectory, citiesDirectory]);
void releaseLocks;
await recoverDirectoryFor(countriesDirectory);
await recoverDirectoryFor(citiesDirectory);
const sha256 = (value) => createHash("sha256").update(value).digest("hex");
const readJson = async (path) => JSON.parse(await readFile(path, "utf8"));
const countries = await readJson(resolve(countriesDirectory, "countries.json"));
const divisions = await readJson(resolve(citiesDirectory, "divisions.json"));
const countryManifest = await readJson(resolve(countriesDirectory, "manifest.json"));
const citiesManifest = await readJson(resolve(citiesDirectory, "manifest.json"));

// A division counts as coastal from this much outline (km) near no other admin-1 polygon; shorter runs are slivers.
const coastMinimumKm = 1;

// Natural Earth 1:10m admin-1, pinned to a release tag of the repository Natural Earth publishes its GeoJSON in.
const naturalEarthVersion = "v5.1.2";
const naturalEarthUrl = `https://raw.githubusercontent.com/nvkelso/natural-earth-vector/${naturalEarthVersion}/geojson/ne_10m_admin_1_states_provinces.geojson`;
const naturalEarthResponse = await fetchSource(naturalEarthUrl, { timeoutMs: 300_000, maxBytes: 256 * 1024 * 1024 });
const naturalEarth = JSON.parse(naturalEarthResponse.bytes.toString("utf8"));
if (!Array.isArray(naturalEarth?.features) || naturalEarth.features.length < 4000) throw new Error("Natural Earth admin-1 has fewer polygons than expected.");

// The queries, as recorded in the manifest. {{...}} stands for a VALUES list the importer fills from the snapshot.
const endpoint = "https://query.wikidata.org/sparql";
// Statements of one property: current (no end time, P582), not deprecated, with their rank. Without the optimizer hint
// the query service plans some of these as scans of every statement of the property and times out.
const statement = (property, value = `ps:${property} ?value`, { select = "", where = "" } = {}) => `SELECT ?item ?value ?rank${select} WHERE { hint:Query hint:optimizer "None" . VALUES ?item { {{items}} } ?item p:${property} ?statement . ?statement ${value} ; wikibase:rank ?rank . FILTER(?rank != wikibase:DeprecatedRank) FILTER NOT EXISTS { ?statement pq:P582 ?end }${where} }`;
const queries = {
  countries: "SELECT ?item ?iso2 ?iso3 WHERE { ?item p:P297 ?statement . ?statement ps:P297 ?iso2 ; wikibase:rank ?rank . FILTER(?rank != wikibase:DeprecatedRank) FILTER NOT EXISTS { ?statement pq:P582 ?end } OPTIONAL { ?item wdt:P298 ?iso3 } }",
  divisionsByGeoNamesId: "SELECT ?item ?gn WHERE { VALUES ?gn { {{geoNamesIds}} } ?item wdt:P1566 ?gn . }",
  divisionsByIsoCode: "SELECT ?item ?iso WHERE { VALUES ?iso { {{isoCodes}} } ?item wdt:P300 ?iso . }",
  capital: statement("P36"),
  demonym: statement("P1549", "ps:P1549 ?value", { select: " (LANG(?value) AS ?lang) ?feature", where: " OPTIONAL { ?statement pq:P5713|pq:P518 ?feature }" }),
  officialLanguage: statement("P37", "ps:P37 ?value", { select: " ?code1 ?code3", where: " OPTIONAL { ?value wdt:P218 ?code1 } OPTIONAL { ?value wdt:P220 ?code3 }" }),
  drivingSide: statement("P1622"),
  landlocked: "SELECT ?item WHERE { hint:Query hint:optimizer \"None\" . VALUES ?item { {{items}} } ?item wdt:P31 wd:Q123480 . }",
  highestPoint: statement("P610"),
  elevation: statement("P2044", "psn:P2044/wikibase:quantityAmount ?value"),
  population: statement("P1082", "ps:P1082 ?value", { select: " ?time", where: " OPTIONAL { ?statement pq:P585 ?time }" }),
  area: statement("P2046", "psn:P2046/wikibase:quantityAmount ?value"),
  border: statement("P47"),
  labels: "SELECT ?item ?label (LANG(?label) AS ?lang) WHERE { hint:Query hint:optimizer \"None\" . VALUES ?item { {{items}} } ?item rdfs:label ?label . FILTER(LANG(?label) IN ({{languages}})) }",
};
const responses = [];
async function query(name, values = {}, batch = undefined) {
  const text = Object.entries(values).reduce((current, [key, list]) => current.replace(`{{${key}}}`, list.join(key === "languages" ? ", " : " ")), queries[name]);
  if (/\{\{\w+\}\}/.test(text)) throw new Error(`query ${name} has an unfilled list`);
  const response = await fetchSource(endpoint, { headers: { accept: "text/csv", "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ query: text }).toString(), timeoutMs: 180_000, attempts: 4, retryDelayMs: 5_000 });
  const csv = response.bytes.toString("utf8");
  responses.push({ query: name, ...(batch === undefined ? {} : { batch }), querySha256: sha256(text), sha256: sha256(response.bytes) });
  return csvRecords(csv);
}
const items = (list) => list.map((qid) => `wd:${qid}`);
const literals = (list) => list.map((value) => JSON.stringify(value));
const isQid = (value) => typeof value === "string" && /^Q\d+$/.test(value);
const groupBy = (rows, key = "item") => {
  const groups = new Map();
  for (const row of rows) if (isQid(row[key])) groups.set(row[key], [...(groups.get(row[key]) ?? []), row]);
  return groups;
};

// Countries: the item with the record's ISO alpha-2 code (P297) and, among several, the one whose alpha-3 (P298) matches.
const countryRows = await query("countries");
const countryItem = new Map();
for (const country of countries) {
  const candidates = [...new Set(countryRows.filter((row) => row.iso2 === country.codes.iso2 && isQid(row.item)).map((row) => row.item))];
  const confirmed = candidates.filter((qid) => countryRows.some((row) => row.item === qid && row.iso3 === country.codes.iso3));
  const chosen = candidates.length === 1 ? candidates[0] : confirmed.length === 1 ? confirmed[0] : null;
  if (chosen) countryItem.set(country.codes.iso2, chosen);
}
assertNotShrunk("Wikidata country items", countryManifest.counts.countriesWithWikidataId, countryItem.size, 0.98);

// Divisions: the one item with the division's GeoNames ID (P1566); otherwise the one with its ISO 3166-2 code (P300);
// among several GeoNames matches, the one that also has the ISO code.
const geoNamesRows = await query("divisionsByGeoNamesId", { geoNamesIds: literals(divisions.map((division) => division.geoNamesId)) });
const byGeoNamesId = new Map();
for (const row of geoNamesRows) if (isQid(row.item)) byGeoNamesId.set(row.gn, [...new Set([...(byGeoNamesId.get(row.gn) ?? []), row.item])]);
const isoRows = await query("divisionsByIsoCode", { isoCodes: literals(divisions.filter((division) => division.isoCode).map((division) => division.isoCode)) });
const byIsoCode = new Map();
for (const row of isoRows) if (isQid(row.item)) byIsoCode.set(row.iso, [...new Set([...(byIsoCode.get(row.iso) ?? []), row.item])]);
const divisionItem = new Map();
for (const division of divisions) {
  const geo = byGeoNamesId.get(division.geoNamesId) ?? [];
  const iso = division.isoCode ? byIsoCode.get(division.isoCode) ?? [] : [];
  const chosen = geo.length === 1 ? geo[0] : geo.length > 1 ? (geo.filter((qid) => iso.includes(qid)).length === 1 ? geo.find((qid) => iso.includes(qid)) : null) : iso.length === 1 ? iso[0] : null;
  if (chosen) divisionItem.set(division.code, chosen);
}
// One item for two divisions identifies neither.
const claims = new Map();
for (const qid of divisionItem.values()) claims.set(qid, (claims.get(qid) ?? 0) + 1);
for (const [code, qid] of divisionItem) if (claims.get(qid) > 1) divisionItem.delete(code);
assertNotShrunk("Wikidata division items", citiesManifest.counts.divisionsWithWikidataId, divisionItem.size, 0.98);

const countryQids = [...new Set(countryItem.values())].sort();
const divisionQids = [...new Set(divisionItem.values())].sort();
const capitals = groupBy(await query("capital", { items: items([...countryQids, ...divisionQids]) }));
const demonymRows = groupBy(await query("demonym", { items: items([...countryQids, ...divisionQids]) }));
const languageRows = groupBy(await query("officialLanguage", { items: items(countryQids) }));
const drivingRows = groupBy(await query("drivingSide", { items: items(countryQids) }));
const landlockedItems = new Set((await query("landlocked", { items: items(countryQids) })).map((row) => row.item));
const highestRows = groupBy(await query("highestPoint", { items: items(countryQids) }));
const populationRows = groupBy(await query("population", { items: items([...countryQids, ...divisionQids]) }));
const areaRows = groupBy(await query("area", { items: items(divisionQids) }));
const borderRows = groupBy(await query("border", { items: items(divisionQids) }));
const highestPointOf = new Map(countryQids.map((qid) => [qid, singleValue((highestRows.get(qid) ?? []).filter((row) => isQid(row.value)))]));
const peakQids = [...new Set([...highestPointOf.values()].filter(Boolean))].sort();
const elevationRows = groupBy(await query("elevation", { items: items(peakQids) }));

// Current capitals (no end time), best rank first; a country may have several (South Africa has three).
const capitalsOf = (qid) => [...new Set(bestRanked((capitals.get(qid) ?? []).filter((row) => isQid(row.value))).map((row) => row.value))]
  .sort((a, b) => Number(a.slice(1)) - Number(b.slice(1)));
const drivingSides = { Q14565199: "right", Q11920728: "left" };
const elevationOf = (qid) => {
  const value = qid ? singleValue((elevationRows.get(qid) ?? []).map((row) => ({ ...row, value: quantity(row.value, 1, 0) }))) : null;
  return typeof value === "number" ? value : null;
};

// Natural Earth: each polygon matched to a division by GeoNames ID, then ISO 3166-2 code, then Wikidata item.
const divisionByGeoNamesId = new Map(divisions.map((division) => [division.geoNamesId, division.code]));
const divisionByIso = new Map(divisions.filter((division) => division.isoCode).map((division) => [division.isoCode, division.code]));
const divisionByQid = new Map([...divisionItem].map(([code, qid]) => [qid, code]));
const features = naturalEarth.features;
const featureDivision = features.map(({ properties: p }) => divisionByGeoNamesId.get(String(p.gn_id)) ?? divisionByIso.get(p.iso_3166_2) ?? divisionByQid.get(p.wikidataid) ?? null);
const topology = admin1Topology(features);
const featuresOf = new Map();
featureDivision.forEach((code, index) => { if (code) featuresOf.set(code, [...(featuresOf.get(code) ?? []), index]); });
const featureCountry = features.map(({ properties: p }) => p.iso_a2);
const countryOfDivision = new Map(divisions.map((division) => [division.code, division.countryCode]));
// Natural Earth covers a country when each of its polygons is a division and each division has a polygon.
const divisionsOfCountry = new Map();
for (const division of divisions) divisionsOfCountry.set(division.countryCode, [...(divisionsOfCountry.get(division.countryCode) ?? []), division.code]);
const naturalEarthCovers = (countryCode) => (divisionsOfCountry.get(countryCode) ?? []).every((code) => featuresOf.has(code))
  && features.every((_, index) => featureCountry[index] !== countryCode || featureDivision[index] && countryOfDivision.get(featureDivision[index]) === countryCode);
const touchingFeatures = (code) => [...new Set((featuresOf.get(code) ?? []).flatMap((index) => topology[index].neighbours))];
const naturalEarthNeighbours = (code) => [...new Set(touchingFeatures(code).map((index) => featureDivision[index]).filter((other) => other && other !== code))];
const coastalOf = (code) => (featuresOf.has(code) ? featuresOf.get(code).some((index) => topology[index].unsharedKm >= coastMinimumKm) : null);

// Same-country neighbours: Wikidata's "shares border with" (P47, both directions) where it holds every pair Natural
// Earth finds, or where Natural Earth does not cover the country; otherwise Natural Earth's.
const wikidataNeighbours = new Map();
for (const [qid, rows] of borderRows) {
  const code = divisionByQid.get(qid);
  for (const row of rows) {
    const other = divisionByQid.get(row.value);
    if (!code || !other || other === code || countryOfDivision.get(other) !== countryOfDivision.get(code)) continue;
    wikidataNeighbours.set(code, new Set([...(wikidataNeighbours.get(code) ?? []), other]));
    wikidataNeighbours.set(other, new Set([...(wikidataNeighbours.get(other) ?? []), code]));
  }
}
const neighbourSourceByCountry = new Map();
for (const [countryCode, codes] of divisionsOfCountry) {
  const covered = naturalEarthCovers(countryCode);
  const naturalEarthPairs = covered ? codes.flatMap((code) => naturalEarthNeighbours(code).filter((other) => countryOfDivision.get(other) === countryCode).map((other) => [code, other])) : [];
  const wikidataPairs = codes.flatMap((code) => [...(wikidataNeighbours.get(code) ?? [])].map((other) => [code, other]));
  const wikidataComplete = naturalEarthPairs.every(([a, b]) => wikidataNeighbours.get(a)?.has(b));
  neighbourSourceByCountry.set(countryCode, wikidataPairs.length && (wikidataComplete || !covered) ? "wikidata" : covered ? "natural-earth" : null);
}
const sortCodes = (codes) => [...codes].sort();

// Division facts, by country, in divisions.json order.
const divisionFacts = {};
for (const division of divisions) {
  const qid = divisionItem.get(division.code) ?? null;
  const source = neighbourSourceByCountry.get(division.countryCode);
  const neighbours = source === "wikidata" ? (qid ? sortCodes(wikidataNeighbours.get(division.code) ?? []) : null)
    : source === "natural-earth" ? sortCodes(naturalEarthNeighbours(division.code).filter((other) => countryOfDivision.get(other) === division.countryCode)) : null;
  // Across a border, only Natural Earth; null when a touching polygon matches no division, as the list would be short.
  const touching = touchingFeatures(division.code).filter((index) => featureCountry[index] !== division.countryCode);
  const crossBorder = featuresOf.has(division.code) && touching.every((index) => featureDivision[index])
    ? sortCodes(new Set(touching.map((index) => featureDivision[index]).filter((other) => countryOfDivision.get(other) !== division.countryCode))) : null;
  const capitalQids = qid ? capitalsOf(qid) : [];
  (divisionFacts[division.countryCode] ??= {})[division.code] = {
    wikidataId: qid,
    capitalId: capitalQids.length === 1 ? capitalQids[0] : null,
    neighbours,
    neighboursSource: neighbours ? source : null,
    crossBorderNeighbours: crossBorder,
    coastal: coastalOf(division.code),
    areaKm2: qid ? (() => { const value = singleValue((areaRows.get(qid) ?? []).map((row) => ({ ...row, value: quantity(row.value, 1e6, 2) }))); return typeof value === "number" && value > 0 ? value : null; })() : null,
    population: qid ? latestFigure(populationRows.get(qid) ?? []) : null,
  };
}

// Country facts, in countries.json order.
const coastalCountries = new Set(divisions.filter((division) => coastalOf(division.code)).map((division) => division.countryCode));
// A polygon also counts for the territory it lies in (its geounit, gu_a3): Natural Earth files Guyane under France.
const iso2ByIso3 = new Map(countries.map((country) => [country.codes.iso3, country.codes.iso2]));
features.forEach(({ properties: p }, index) => {
  if (topology[index].unsharedKm < coastMinimumKm) return;
  for (const code of [p.iso_a2, iso2ByIso3.get(p.gu_a3)]) if (code) coastalCountries.add(code);
});
const countryFacts = {};
for (const country of countries) {
  const qid = countryItem.get(country.codes.iso2) ?? null;
  const languageCodes = qid ? [...new Set(bestRanked(languageRows.get(qid) ?? []).map((row) => row.code1 || row.code3).filter((code) => /^[a-z]{2,3}$/.test(code ?? "")))].sort() : [];
  const driving = qid ? singleValue(drivingRows.get(qid) ?? []) : null;
  const peak = qid ? highestPointOf.get(qid) : null;
  countryFacts[country.codes.iso2] = {
    wikidataId: qid,
    capitalIds: qid ? capitalsOf(qid) : [],
    officialLanguages: languageCodes,
    drivingSide: drivingSides[driving] ?? null,
    // Wikidata's class "landlocked country" (Q123480) says true; a Natural Earth coast says false; neither, unknown.
    landlocked: qid && landlockedItems.has(qid) ? true : coastalCountries.has(country.codes.iso2) ? false : null,
    highestPoint: peak ? { wikidataId: peak, elevationM: elevationOf(peak) } : null,
    population: qid ? latestFigure(populationRows.get(qid) ?? []) : null,
  };
}

// Names: labels of divisions, capitals and highest points, and demonyms, in each locale's Wikidata languages.
const labelQids = [...new Set([...divisionQids, ...Object.values(countryFacts).flatMap((facts) => [...facts.capitalIds, facts.highestPoint?.wikidataId]),
  ...Object.values(divisionFacts).flatMap((byCode) => Object.values(byCode).map((facts) => facts.capitalId))].filter(isQid))].sort();
const languages = allWikidataLanguages();
const labels = new Map();
for (let start = 0, batch = 0; start < labelQids.length; start += 2000, batch += 1) {
  for (const row of await query("labels", { items: items(labelQids.slice(start, start + 2000)), languages: literals(languages) }, batch)) {
    if (isQid(row.item) && row.label?.trim()) labels.set(`${row.item}\u0000${row.lang}`, row.label.trim());
  }
}
const demonyms = new Map([...demonymRows].map(([qid, rows]) => [qid, demonymsByLanguage(rows)]));
const inLocale = (locale, lookup) => { for (const language of languagesOf(locale)) { const value = lookup(language); if (value) return value; } return undefined; };
const label = (locale, qid) => (qid ? inLocale(locale, (language) => labels.get(`${qid}\u0000${language}`)) : undefined);
const demonym = (locale, qid) => (qid ? inLocale(locale, (language) => demonyms.get(qid)?.get(language)) : undefined);
const fullNames = (locale) => ({
  countries: {
    capital: countries.map((country) => {
      const names = countryFacts[country.codes.iso2].capitalIds.map((qid) => label(locale, qid) ?? null);
      return names.every((name) => name === null) ? undefined : names.length === 1 ? names[0] : names;
    }),
    demonym: countries.map((country) => demonym(locale, countryFacts[country.codes.iso2].wikidataId)),
    highestPoint: countries.map((country) => label(locale, countryFacts[country.codes.iso2].highestPoint?.wikidataId)),
  },
  divisions: {
    name: divisions.map((division) => label(locale, divisionItem.get(division.code))),
    capital: divisions.map((division) => label(locale, divisionFacts[division.countryCode][division.code].capitalId)),
    demonym: divisions.map((division) => demonym(locale, divisionItem.get(division.code))),
  },
});
const full = Object.fromEntries(factLocales.map((locale) => [locale, fullNames(locale)]));
const sameValue = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const stored = (locale, group, kinds) => Object.fromEntries(kinds.map((kind) => {
  const parent = factLocaleParents[locale];
  return [kind, toSparse(full[locale][group][kind].map((value, index) => (parent && sameValue(value, full[parent][group][kind][index]) ? undefined : value)))];
}));
// A regional locale holds only what differs from its parent: names from the parent are filled in first.
for (const [locale, parent] of Object.entries(factLocaleParents)) {
  for (const group of ["countries", "divisions"]) for (const kind of Object.keys(full[locale][group])) full[locale][group][kind] = full[locale][group][kind].map((value, index) => value ?? full[parent][group][kind][index]);
}
const countryNameFiles = Object.fromEntries(factLocales.map((locale) => [locale, stored(locale, "countries", countryFactNameKinds)]));
const divisionNameFiles = Object.fromEntries(factLocales.map((locale) => [locale, stored(locale, "divisions", divisionNameKinds)]));

// Counts and coverage, stated from the data in the manifests rather than written by hand.
const count = (list, test) => list.filter(test).length;
const countryList = Object.values(countryFacts);
const divisionList = Object.values(divisionFacts).flatMap((byCode) => Object.values(byCode));
const filled = (locale, group, kind) => count(full[locale][group][kind], (value) => value !== undefined);
// Locales without labels of their own on Wikidata (and no parent to inherit from) are named apart.
const unlabelled = factLocales.filter((locale) => !languagesOf(locale).length && !factLocaleParents[locale]);
const coverage = (group, kind) => { const values = factLocales.filter((locale) => !unlabelled.includes(locale)).map((locale) => filled(locale, group, kind)); return `${Math.min(...values)} to ${Math.max(...values)}`; };
const caspian = sortCodes(divisions.filter((division) => countryFacts[division.countryCode]?.landlocked === true && coastalOf(division.code)).map((division) => division.code));
const landlockedUnknown = countries.filter((country) => countryFacts[country.codes.iso2].landlocked === null).map((country) => country.codes.iso2);
const countryCounts = {
  countriesWithWikidataId: count(countryList, (facts) => facts.wikidataId),
  countriesWithCapitalIds: count(countryList, (facts) => facts.capitalIds.length),
  countriesWithOfficialLanguages: count(countryList, (facts) => facts.officialLanguages.length),
  countriesWithDrivingSide: count(countryList, (facts) => facts.drivingSide),
  countriesWithLandlocked: count(countryList, (facts) => facts.landlocked !== null),
  countriesWithHighestPoint: count(countryList, (facts) => facts.highestPoint),
  countriesWithPopulation: count(countryList, (facts) => facts.population),
  factNameLocales: factLocales.length,
};
const divisionCounts = {
  divisionsWithWikidataId: count(divisionList, (facts) => facts.wikidataId),
  divisionsWithCapitalId: count(divisionList, (facts) => facts.capitalId),
  divisionsWithNeighbours: count(divisionList, (facts) => facts.neighbours),
  divisionsWithCrossBorderNeighbours: count(divisionList, (facts) => facts.crossBorderNeighbours),
  divisionsWithCoastal: count(divisionList, (facts) => facts.coastal !== null),
  divisionsWithArea: count(divisionList, (facts) => facts.areaKm2 !== null),
  divisionsWithPopulation: count(divisionList, (facts) => facts.population),
  divisionNameLocales: factLocales.length,
};
const wikidataSource = {
  name: factSourceNames[0], url: "https://www.wikidata.org/", datasetUrl: endpoint,
  license: "Creative Commons CC0 1.0 Universal (public domain dedication)", licenseUrl: "https://creativecommons.org/publicdomain/zero/1.0/",
  termsUrl: "https://www.wikidata.org/wiki/Wikidata:Licensing", attribution: "Wikidata, https://www.wikidata.org/",
  queries, responses,
};
const naturalEarthSource = {
  name: factSourceNames[1], version: naturalEarthVersion, url: "https://www.naturalearthdata.com/", datasetUrl: naturalEarthUrl,
  license: "Public domain", licenseUrl: "https://www.naturalearthdata.com/about/terms-of-use/",
  attribution: "Made with Natural Earth (recommended attribution).", sha256: sha256(naturalEarthResponse.bytes),
  etag: naturalEarthResponse.headers.get("etag"),
};
// Replace this importer's sources where they are, so a re-import does not reorder them.
const withSources = (manifest) => {
  const kept = (manifest.sources ?? []).map((source) => (source.name === wikidataSource.name ? wikidataSource : source.name === naturalEarthSource.name ? naturalEarthSource : source));
  return [...kept, ...[wikidataSource, naturalEarthSource].filter((source) => !kept.some((existing) => existing.name === source.name))];
};
// The notes this importer writes start with these words, so a re-import replaces them.
const marker = factNoteMarker;
const notes = (lines) => lines.map((line) => `${marker}${line}`);
const withNotes = (list, lines) => [...(list ?? []).filter((line) => !line.startsWith(marker)), ...notes(lines)];
const neighbourCountries = (source) => [...neighbourSourceByCountry].filter(([, value]) => value === source).length;

const countryTransformations = [
  `facts.json holds one record per country, by ISO alpha-2 code in countries.json order; fact-names/<locale>.json holds capital, demonym and highest-point names for the ${factLocales.length} locales of names/.`,
  "wikidataId is the item with the country's ISO alpha-2 code (P297); where two items have it, the one whose ISO alpha-3 code (P298) also matches.",
  "capitalIds are the current capitals (P36 without an end time, P582), the preferred-rank ones where there are any, in item-number order.",
  "officialLanguages are the ISO 639-1 codes (P218), or ISO 639-3 (P220) where there is no 639-1 code, of the current official languages (P37), sorted.",
  "drivingSide is P1622 (Q14565199 right-hand traffic, Q11920728 left-hand traffic), current and best-ranked; null where the statements disagree.",
  "landlocked is true for items in Wikidata's class landlocked country (P31 Q123480), false where a Natural Earth admin-1 polygon of the country (by ISO alpha-2 code, or by geounit for territories Natural Earth files under another country) has a coast (outline of at least 1 km near no other polygon), and null otherwise.",
  "highestPoint is the best-ranked current P610 item, with its elevation (P2044) in metres, normalized by Wikidata and rounded to the metre; elevationM is null where the best-ranked values disagree.",
  "population is the best-ranked P1082 figure with the latest point in time (P585), and year is that point in time's year.",
  "Names come from Wikidata labels and demonyms (P1549) in each locale's Wikidata languages: \"pt\" (Brazilian Portuguese) takes pt-br, then pt; \"pt-PT\" takes pt; \"no\" takes nb; \"fil\" takes tl; \"zh\" zh-hans, zh-cn, zh; \"zh-Hant\" zh-hant, zh-tw, zh-hk; \"sr\" sr-ec, sr; \"sr-Latn\" sr-el. The default label (mul) is not used.",
  "A demonym is one form per language, the dictionary form: of the best-ranked forms without a feminine or plural qualifier (P5713 or P518), the masculine singular, then masculine, then singular, then an unqualified one; none where several remain.",
  `Each name file is a list per kind aligned with countries.json, where a number skips that many countries without a name; ${Object.keys(factLocaleParents).join(", ")} hold only the names that differ from ${[...new Set(Object.values(factLocaleParents))].join(", ")}, and readers fill in the rest from those.`,
];
const countryLimitations = [
  `Wikidata coverage: ${countryCounts.countriesWithWikidataId} of ${countries.length} countries and areas have an item, ${countryCounts.countriesWithCapitalIds} a capital, ${countryCounts.countriesWithOfficialLanguages} official languages, ${countryCounts.countriesWithDrivingSide} a driving side, ${countryCounts.countriesWithHighestPoint} a highest point and ${countryCounts.countriesWithPopulation} a population.`,
  "Wikidata is edited by volunteers: a fact can be missing, out of date or contested, and capitals follow Wikidata's statements, which are not a position on disputed status.",
  `landlocked is null where Wikidata does not class the country as landlocked and Natural Earth shows no coast (${landlockedUnknown.join(", ") || "none"}): Wikidata's class is incomplete, so null is not false. Natural Earth counts the Caspian Sea as coast, while Wikidata classes Kazakhstan and Turkmenistan as landlocked; Wikidata's answer is kept.`,
  "population is Wikidata's latest figure; its year and method vary by country (census, estimate), so figures are not comparable as one series.",
  "officialLanguages are codes only; names come from global/names (getLanguageName). Countries without an official language on Wikidata have an empty list.",
  `Name coverage varies by locale: capitals named in ${coverage("countries", "capital")} countries, demonyms in ${coverage("countries", "demonym")}, highest points in ${coverage("countries", "highestPoint")} per locale. ${unlabelled.join(", ")} ${unlabelled.length === 1 ? "has" : "have"} no labels on Wikidata, so no names; "ca-ES-valencia" has none of its own and uses Catalan's.`,
];
const divisionTransformations = [
  "division-facts/<ISO alpha-2>.json holds one record per division of that country, by GeoNames code in divisions.json order; division-names/<locale>.json holds division, capital and demonym names in the same locales as the country fact names, aligned with divisions.json.",
  "wikidataId is the one item with the division's GeoNames ID (P1566); otherwise the one with its ISO 3166-2 code (P300); among several GeoNames matches, the one that also has the ISO code. An item that two divisions would share is used for neither.",
  "capitalId is the current capital (P36 without an end time), best-ranked; null where there are several.",
  `neighbours lists the same-country divisions that share a border, by GeoNames code. They come from Wikidata's "shares border with" (P47, read in both directions) where Wikidata has every pair Natural Earth finds, or where Natural Earth's polygons do not match the country's divisions (${neighbourCountries("wikidata")} countries); otherwise from Natural Earth admin-1 adjacency (${neighbourCountries("natural-earth")} countries). neighboursSource says which.`,
  `Natural Earth adjacency: polygons are matched to divisions by GeoNames ID, then ISO 3166-2 code, then Wikidata item, and two polygons touch when at least two vertices of either lie within 0.001 degrees of the other's outline (so polygons that meet at one vertex touch, as Distrito Federal and Minas Gerais do in Natural Earth 1:10m).`,
  "crossBorderNeighbours lists divisions of other countries whose Natural Earth polygons touch the division's; null where the division has no polygon or a touching polygon matches no division.",
  `coastal is true where the division's Natural Earth outline has at least ${coastMinimumKm} km near no other admin-1 polygon, false where it has less, and null where the division has no polygon.`,
  "areaKm2 is the best-ranked current area (P2046) normalized to square kilometres, rounded to 0.01; population is the best-ranked P1082 figure with the latest point in time (P585), with that year.",
  "Names follow the same language rules as the country fact names.",
];
const divisionLimitations = [
  `Wikidata coverage: ${divisionCounts.divisionsWithWikidataId} of ${divisions.length} divisions have an item, ${divisionCounts.divisionsWithCapitalId} a capital, ${divisionCounts.divisionsWithArea} an area and ${divisionCounts.divisionsWithPopulation} a population; ${divisionCounts.divisionsWithNeighbours} have a neighbour list, ${divisionCounts.divisionsWithCrossBorderNeighbours} a cross-border list and ${divisionCounts.divisionsWithCoastal} a coastal flag.`,
  "The areas and populations of Brazilian states on Wikidata mostly cite the figures of Brazil's official statistics office, which Wikidata republishes under CC0; Panorama takes them from Wikidata only.",
  "Wikidata's P47 can include borders across water and can miss some; it is used unchecked where Natural Earth cannot verify it. Natural Earth's adjacency follows its 1:10m polygons and boundary conventions, not a legal determination.",
  `coastal counts any outline near no other admin-1 polygon: the sea, and the Caspian Sea, which Natural Earth leaves outside every polygon (so ${caspian.join(", ") || "no division"} of countries Wikidata classes as landlocked are coastal). Small coasts under ${coastMinimumKm} km at 1:10m read as false.`,
  "Division populations and areas are Wikidata's latest figures, with mixed years and methods; they are not comparable as one series.",
  `Name coverage varies by locale: divisions named in ${coverage("divisions", "name")} of ${divisions.length} per locale, capitals in ${coverage("divisions", "capital")}, demonyms in ${coverage("divisions", "demonym")}; ${unlabelled.join(", ")} none.`,
];

const countryFiles = { facts: countryFacts, names: countryNameFiles };
const divisionFiles = { facts: divisionFacts, names: divisionNameFiles };
const countryFactsHash = countryFactsSha256(countryFiles);
const divisionFactsHash = divisionFactsSha256(divisionFiles);
const importedAt = new Date().toISOString();
const newCountryVersion = countryVersionHash({ contentSha256: countryManifest.contentSha256, flagImageAssetsSha256: countryManifest.flagImageAssetsSha256 ?? null, boundariesSha256: countryManifest.boundariesSha256 ?? null, namesSha256: countryManifest.namesSha256 ?? null, factsSha256: countryFactsHash });
const newCitiesVersion = citiesVersionHash({ contentSha256: citiesManifest.contentSha256, divisionsSha256: citiesManifest.divisionsSha256, factsSha256: divisionFactsHash });
const packageFiles = (manifest, files) => (manifest.packageFiles ? [...new Set([...manifest.packageFiles, ...files])] : manifest.packageFiles);
const nextCountryManifest = {
  ...countryManifest,
  datasetVersion: nextDatasetVersion({ ...countryManifest, contentSha256: countryManifest.versionHash ?? countryManifest.contentSha256 }, newCountryVersion),
  // The records were not imported again: importedAt stays theirs, and the facts carry their own import time.
  factsImportedAt: importedAt,
  sources: withSources(countryManifest),
  transformations: withNotes(countryManifest.transformations, countryTransformations),
  limitations: withNotes(countryManifest.limitations, countryLimitations),
  counts: { ...countryManifest.counts, ...countryCounts },
  factsSha256: countryFactsHash,
  packageFiles: packageFiles(countryManifest, [countryFactsFile, `${countryFactNamesDirectory}/*.json`]),
  versionHash: newCountryVersion,
};
const nextCitiesManifest = {
  ...citiesManifest,
  datasetVersion: nextDatasetVersion({ ...citiesManifest, contentSha256: citiesManifest.versionHash ?? citiesManifest.contentSha256 }, newCitiesVersion),
  // The records were not imported again: importedAt stays theirs, and the facts carry their own import time.
  factsImportedAt: importedAt,
  sources: withSources(citiesManifest),
  transformations: withNotes(citiesManifest.transformations, divisionTransformations),
  limitations: withNotes(citiesManifest.limitations, divisionLimitations),
  counts: { ...citiesManifest.counts, ...divisionCounts },
  factsSha256: divisionFactsHash,
  packageFiles: packageFiles(citiesManifest, [`${divisionFactsDirectory}/*.json`, `${divisionNamesDirectory}/*.json`]),
  versionHash: newCitiesVersion,
};
// Keep the key order of the manifests: hashes and distribution metadata stay last.
const ordered = (manifest, after) => {
  const keys = Object.keys(manifest).filter((key) => !["factsImportedAt", "factsSha256", "versionHash", "redistribution", "rightsReview", "packageFiles"].includes(key));
  return Object.fromEntries([...keys, ...after].filter((key) => key in manifest).map((key) => [key, manifest[key]]));
};

const stages = [];
try {
  const countryStage = await createStagingDirectory(countriesDirectory, { copyExisting: true });
  stages.push(countryStage);
  const citiesStage = await createStagingDirectory(citiesDirectory, { copyExisting: true });
  stages.push(citiesStage);
  await writeFile(resolve(countryStage.stage, countryFactsFile), `${JSON.stringify(countryFacts)}\n`);
  await rm(resolve(countryStage.stage, countryFactNamesDirectory), { recursive: true, force: true });
  await mkdir(resolve(countryStage.stage, countryFactNamesDirectory), { recursive: true });
  for (const [locale, file] of Object.entries(countryNameFiles)) await writeFile(resolve(countryStage.stage, countryFactNamesDirectory, `${locale}.json`), `${JSON.stringify(file)}\n`);
  await writeFile(resolve(countryStage.stage, "manifest.json"), `${JSON.stringify(ordered(nextCountryManifest, ["factsImportedAt", "factsSha256", "versionHash", "redistribution", "rightsReview", "packageFiles"]), null, 2)}\n`);
  for (const folder of [divisionFactsDirectory, divisionNamesDirectory]) {
    await rm(resolve(citiesStage.stage, folder), { recursive: true, force: true });
    await mkdir(resolve(citiesStage.stage, folder), { recursive: true });
  }
  for (const [code, file] of Object.entries(divisionFacts)) await writeFile(resolve(citiesStage.stage, divisionFactsDirectory, `${code}.json`), `${JSON.stringify(file)}\n`);
  for (const [locale, file] of Object.entries(divisionNameFiles)) await writeFile(resolve(citiesStage.stage, divisionNamesDirectory, `${locale}.json`), `${JSON.stringify(file)}\n`);
  await writeFile(resolve(citiesStage.stage, "manifest.json"), `${JSON.stringify(ordered(nextCitiesManifest, ["factsImportedAt", "factsSha256", "versionHash", "redistribution", "rightsReview", "packageFiles"]), null, 2)}\n`);
  const { readCountryFacts, readDivisionFacts } = await import("../shared/fact-files.mjs");
  const checkedCountries = await readCountryFacts(countryStage.stage);
  const checkedDivisions = await readDivisionFacts(citiesStage.stage);
  if (countryFactsSha256(checkedCountries) !== countryFactsHash || divisionFactsSha256(checkedDivisions) !== divisionFactsHash
    || snapshotSha256(Object.keys(checkedCountries.facts)) !== snapshotSha256(countries.map((country) => country.codes.iso2))) {
    throw new Error("Staged fact files and manifests are inconsistent.");
  }
  await promoteDirectorySet(stages.map(({ stage, target }) => ({ stage, target })));
} finally {
  for (const { stage } of stages) await rm(stage, { recursive: true, force: true });
}
console.log(`Wrote Wikidata and Natural Earth facts for ${countryCounts.countriesWithWikidataId} countries and ${divisionCounts.divisionsWithWikidataId} divisions, with names in ${factLocales.length} locales.`);
