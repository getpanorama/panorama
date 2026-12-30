// SPDX-License-Identifier: Apache-2.0
import { createHash } from "node:crypto";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { readCities, writeCityFiles, writeDivisionFiles } from "../shared/city-files.mjs";
import { nextDatasetVersion } from "../shared/dataset-version.mjs";
import { citiesVersionHash } from "../shared/cities-version.mjs";
import { carriedFacts, divisionFactCountKeys } from "../shared/fact-files.mjs";
import { withDistributionMetadata } from "../shared/distribution-metadata.mjs";
import { acquireTransactionalResourceLocks, recoverDirectoryFor, withStagedDirectory } from "../shared/transactional-directory.mjs";
import { assertNotShrunk, fetchSource } from "../shared/fetch.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const directory = resolve(root, "datasets/geography/global-cities");
const countriesDirectory = resolve(root, "datasets/geography/global-countries");
const releaseLocks = await acquireTransactionalResourceLocks([directory, countriesDirectory]);
void releaseLocks;
await recoverDirectoryFor(directory);
const countries = JSON.parse(await readFile(resolve(countriesDirectory, "countries.json"), "utf8"));
const oldManifest = await readFile(resolve(directory, "manifest.json"), "utf8").then(JSON.parse).catch((error) => {
  if (error.code === "ENOENT") return null;
  throw error;
});
const url = "https://download.geonames.org/export/dump/cities1000.zip";
const attribution = "GeoNames geographical database, https://www.geonames.org/";
const zip = await fetchSource(url, { timeoutMs: 180_000 });
const divisionsUrl = "https://download.geonames.org/export/dump/admin1CodesASCII.txt";
const divisionsResponse = await fetchSource(divisionsUrl, { timeoutMs: 180_000 });
const level2Url = "https://download.geonames.org/export/dump/admin2Codes.txt";
const level2Response = await fetchSource(level2Url, { timeoutMs: 180_000 });
// "<ISO2>.<admin1>.<admin2>" to the division's name: municipality, county or district, depending on the country.
const level2Names = new Map(level2Response.bytes.toString("utf8").trimEnd().split("\n").map((line) => {
  const row = line.split("\t");
  if (row.length !== 4 || !/^[A-Z]{2}\.[^.\s]+\.[^.\s]+$/.test(row[0]) || !row[1]) throw new Error(`Malformed GeoNames admin2 row: ${line.slice(0, 80)}`);
  return [row[0], row[1]];
}));
// ISO 3166-2 codes from Wikidata (CC0): items with an ISO 3166-2 code (P300) and a GeoNames ID (P1566).
const isoQuery = "SELECT ?gn ?iso WHERE { ?item wdt:P300 ?iso ; wdt:P1566 ?gn . }";
const isoUrl = `https://query.wikidata.org/sparql?query=${encodeURIComponent(isoQuery)}`;
const isoResponse = await fetchSource(isoUrl, { headers: { accept: "text/csv" }, timeoutMs: 180_000 });
const isoByGeoNamesId = new Map();
for (const line of isoResponse.bytes.toString("utf8").trim().split(/\r?\n/).slice(1)) {
  const [geoNamesId, isoCode] = line.split(",");
  if (!/^\d+$/.test(geoNamesId ?? "") || !/^[A-Z]{2}-[A-Z0-9]{1,3}$/.test(isoCode ?? "")) continue;
  isoByGeoNamesId.set(geoNamesId, [...(isoByGeoNamesId.get(geoNamesId) ?? []), isoCode]);
}
// A division gets a code only when exactly one of its item's codes belongs to its own country.
const isoCodeFor = (geoNamesId, countryCode) => {
  const codes = [...new Set((isoByGeoNamesId.get(geoNamesId) ?? []).filter((code) => code.startsWith(`${countryCode}-`)))];
  return codes.length === 1 ? codes[0] : null;
};
// Abandoned, historical and destroyed places are not populated places today.
const excludedFeatureCodes = new Set(["PPLQ", "PPLH", "PPLW", "PPLCH"]);
const sourceUpdatedAt = zip.headers.get("last-modified");
const etag = zip.headers.get("etag");
const bytes = zip.bytes;
// A private directory guarantees the extracted bytes are the ones hashed below.
const temporary = await mkdtemp(join(tmpdir(), "panorama-cities-"));
const { execFileSync } = await import("node:child_process");
let text;
try {
  const archive = join(temporary, "cities1000.zip");
  await writeFile(archive, bytes);
  text = execFileSync("unzip", ["-p", archive, "cities1000.txt"], { maxBuffer: 512 * 1024 * 1024, encoding: "utf8", timeout: 60_000 });
} finally {
  await rm(temporary, { recursive: true, force: true });
}
const idByIso2 = new Map(countries.map((country) => [country.codes.iso2, country.id]));
const allCities = text.trimEnd().split("\n").map((line) => {
  const row = line.split("\t");
  const [latitude, longitude, population] = [Number(row[4]), Number(row[5]), row[14] === "" ? 0 : Number(row[14])];
  if (row.length !== 19 || !(Math.abs(latitude) <= 90) || !(Math.abs(longitude) <= 180) || !(Number.isInteger(population) && population >= 0)) {
    throw new Error(`Malformed GeoNames row (id ${row[0]}): coordinates or population out of range`);
  }
  const countryId = idByIso2.get(row[8]);
  if (!countryId || excludedFeatureCodes.has(row[7])) return null;
  return {
    id: `panorama:global:place:geonames:${row[0]}`,
    sourceId: row[0], name: row[1], asciiName: row[2],
    countryId, countryCode: row[8],
    administrativeCodes: { level1: row[10] || null, level2: row[11] || null },
    administrativeLevel2Name: (row[10] && row[11] && level2Names.get(`${row[8]}.${row[10]}.${row[11]}`)) || null,
    latitude, longitude,
    featureCode: row[7], population: population || null,
    timezone: row[17] || null, sourceModifiedAt: row[18] || null,
  };
}).filter(Boolean).sort((a, b) => a.countryCode.localeCompare(b.countryCode, "en") || a.name.localeCompare(b.name, "en"));
// GeoNames sometimes lists one place twice: same name, country, first- and second-level division and population under
// two IDs, a few kilometres apart. Places that only share a name and a population (Nocatee, Florida: two counties, 328 km
// apart) stay separate. Keep the higher-ranked feature (capital, then seat of a division, then plain place), then the
// older ID.
const duplicateMaxKm = 10;
const distanceKm = (a, b) => {
  const rad = Math.PI / 180;
  const h = Math.sin(((b.latitude - a.latitude) * rad) / 2) ** 2 + Math.cos(a.latitude * rad) * Math.cos(b.latitude * rad) * Math.sin(((b.longitude - a.longitude) * rad) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
};
const featureRank = (code) => { const index = ["PPLC", "PPLA", "PPLA2", "PPLA3", "PPLA4", "PPLA5", "PPLG", "PPL"].indexOf(code); return index === -1 ? 99 : index; };
const duplicateGroups = new Map();
for (const city of allCities) {
  if (city.population === null) continue;
  const key = [city.countryCode, city.administrativeCodes.level1, city.administrativeCodes.level2, city.name, city.population].join("\u0000");
  duplicateGroups.set(key, [...(duplicateGroups.get(key) ?? []), city]);
}
const removedDuplicates = [...duplicateGroups.values()].filter((group) => group.length > 1).flatMap((group) => {
  const [kept, ...rest] = [...group].sort((a, b) => featureRank(a.featureCode) - featureRank(b.featureCode) || Number(a.sourceId) - Number(b.sourceId));
  return rest.filter((city) => distanceKm(kept, city) <= duplicateMaxKm).map((city) => city.sourceId);
}).sort((a, b) => Number(a) - Number(b));
const removedIds = new Set(removedDuplicates);
const cities = allCities.filter((city) => !removedIds.has(city.sourceId));
assertNotShrunk("GeoNames cities", oldManifest?.counts.places, cities.length);
// First-level divisions (states, provinces, regions), keyed by the GeoNames code "<ISO2>.<admin1>" that cities carry.
// GeoNames names divisions in English. Brazil's are already the official Portuguese names except one, which
// Brazilian users meet in every state list and area-code answer; keyed by ISO 3166-2 code, the official name.
const officialDivisionNames = new Map([["BR-DF", "Distrito Federal"]]);
const divisions = divisionsResponse.bytes.toString("utf8").trimEnd().split("\n").map((line) => {
  const row = line.split("\t");
  const match = /^([A-Z]{2})\.([^.\s]+)$/.exec(row[0] ?? "");
  if (row.length !== 4 || !match || !row[1] || !/^\d+$/.test(row[3])) throw new Error(`Malformed GeoNames admin1 row: ${line.slice(0, 80)}`);
  const countryId = idByIso2.get(match[1]);
  if (!countryId) return null;
  const isoCode = isoCodeFor(row[3], match[1]);
  const official = isoCode ? officialDivisionNames.get(isoCode) : undefined;
  return { code: row[0], countryId, countryCode: match[1], admin1Code: match[2], name: official ?? row[1], asciiName: official ?? row[2], geoNamesId: row[3], isoCode };
}).filter(Boolean).sort((a, b) => (a.code < b.code ? -1 : a.code > b.code ? 1 : 0));
if (new Set(divisions.map((division) => division.code)).size !== divisions.length) throw new Error("GeoNames admin1 codes are not unique.");
// An ISO code that two divisions claim (a city and its district, say) identifies neither: leave both without one.
const isoClaims = new Map();
for (const division of divisions) if (division.isoCode) isoClaims.set(division.isoCode, (isoClaims.get(division.isoCode) ?? 0) + 1);
for (const division of divisions) if (division.isoCode && isoClaims.get(division.isoCode) > 1) division.isoCode = null;
assertNotShrunk("GeoNames admin1 divisions", oldManifest?.counts.administrativeDivisions, divisions.length);
const importedAt = new Date().toISOString();
const contentSha256 = createHash("sha256").update(JSON.stringify(cities)).digest("hex");
const divisionsSha256 = createHash("sha256").update(JSON.stringify(divisions)).digest("hex");
// The division facts are the Wikidata fact importer's: this import keeps them, their sources, notes and hash. If the
// divisions changed, the validator refuses the old facts until sources/wikidata/import-facts.mjs runs again.
const facts = carriedFacts(oldManifest, divisionFactCountKeys);
const versionHash = citiesVersionHash({ contentSha256, divisionsSha256, factsSha256: facts.factsSha256 });
const oldVersionManifest = oldManifest ? { ...oldManifest, contentSha256: oldManifest.versionHash ?? oldManifest.contentSha256 } : null;
const manifest = withDistributionMetadata(oldManifest, {
  id: "global-cities", name: "GeoNames populated places: cities1000 extract",
  datasetVersion: nextDatasetVersion(oldVersionManifest, versionHash), createdAt: oldManifest?.createdAt ?? importedAt, importedAt,
  sourceUpdatedAt, referencePeriod: null,
  sources: [{ name: "GeoNames", url: "https://www.geonames.org/", datasetUrl: url,
    license: "Creative Commons Attribution 4.0 International (CC BY 4.0)",
    licenseUrl: "https://creativecommons.org/licenses/by/4.0/", termsUrl: "https://www.geonames.org/export/",
    attribution, sourceArchiveSha256: createHash("sha256").update(bytes).digest("hex"), lastModified: sourceUpdatedAt, etag },
    { name: "GeoNames first-level administrative divisions", url: "https://www.geonames.org/", datasetUrl: divisionsUrl,
      license: "Creative Commons Attribution 4.0 International (CC BY 4.0)",
      licenseUrl: "https://creativecommons.org/licenses/by/4.0/", termsUrl: "https://www.geonames.org/export/",
      attribution, sourceSha256: createHash("sha256").update(divisionsResponse.bytes).digest("hex"),
      lastModified: divisionsResponse.headers.get("last-modified"), etag: divisionsResponse.headers.get("etag") },
    { name: "GeoNames second-level administrative divisions", url: "https://www.geonames.org/", datasetUrl: level2Url,
      license: "Creative Commons Attribution 4.0 International (CC BY 4.0)",
      licenseUrl: "https://creativecommons.org/licenses/by/4.0/", termsUrl: "https://www.geonames.org/export/",
      attribution, sourceSha256: createHash("sha256").update(level2Response.bytes).digest("hex"),
      lastModified: level2Response.headers.get("last-modified"), etag: level2Response.headers.get("etag") },
    { name: "Wikidata ISO 3166-2 subdivision codes", url: "https://www.wikidata.org/", datasetUrl: "https://query.wikidata.org/sparql",
      query: isoQuery, license: "Creative Commons CC0 1.0 Universal (public domain dedication)",
      licenseUrl: "https://creativecommons.org/publicdomain/zero/1.0/", termsUrl: "https://www.wikidata.org/wiki/Wikidata:Licensing",
      attribution: "Wikidata, https://www.wikidata.org/", sourceSha256: createHash("sha256").update(isoResponse.bytes).digest("hex") }, ...facts.sources],
  transformations: ["Mapped GeoNames country ISO alpha-2 codes to Panorama country IDs; kept GeoNames IDs as external source IDs.", "Stored GeoNames first-level administrative divisions in divisions.json, keyed by the GeoNames code \"<ISO alpha-2>.<admin1 code>\" that cities reference through administrativeCodes.level1.", "Left out places GeoNames marks as abandoned, historical or destroyed (PPLQ, PPLH, PPLW, PPLCH).", "Removed GeoNames duplicates: places with the same name, country, first- and second-level division and population under two IDs, at most 10 km apart, keep only the higher-ranked feature (capital, division seat, plain place), then the lower ID; removedDuplicateSourceIds lists the IDs left out.", "Added administrativeLevel2Name from GeoNames admin2Codes: the name of the second-level division (municipality, county or district, depending on the country).", "Added isoCode to divisions: the ISO 3166-2 code (Wikidata P300) of the Wikidata item whose GeoNames ID (P1566) matches the division, when exactly one code of that item belongs to the division's country.", "Named BR-DF \"Distrito Federal\", its official name, where GeoNames has the English \"Federal District\"; every other division keeps the GeoNames name.", "Stored the places in one file per country, by-country/<ISO alpha-2>.json; concatenated in file-name order they are the snapshot that contentSha256 covers.", "Copied the divisions into one file per country, divisions-by-country/<ISO alpha-2>.json, with the same records in the same order as divisions.json, which divisionsSha256 covers.", ...facts.transformations],
  limitations: ["This is not a complete list of all places: cities1000 contains populated places over 1,000 population or seats of divisions down to the third level.", "Population values and administrative codes are supplied by GeoNames and can be missing or stale; they are not official census counts.", "Administrative codes are GeoNames source codes and are not a global canonical subdivision hierarchy.", "Places that share a name and first- and second-level division under different GeoNames IDs stay as separate records unless their population is also equal: some are one place GeoNames lists twice (two Acrelândia records 30 km apart, one without population), others are distinct places with the same name.", "Division codes are GeoNames codes (BR.27 is São Paulo); isoCode holds the ISO 3166-2 code (BR-SP) where Wikidata links one, and is null otherwise, for example for territories without ISO subdivisions. Some cities carry a level-1 code with no matching division.", "In the spreadsheets, sigla_uf and codigo_uf of a Brazilian state come from its ISO code and from the first two digits of the 7-digit municipality codes GeoNames gives its places (admin2; the prefix most of them share); GeoNames files a few places under another state's municipality code (Venda Nova do Imigrante, ES, under 3137700). The state rows also give regiao, the region the first digit of codigo_uf stands for.", "In estados-e-provincias.csv, capital is the division's one place GeoNames marks as its seat (PPLA), or with none its one national capital (PPLC), with that place's coordinates; tem_a_capital_do_pais says whether the division holds a PPLC place; fusos_horarios lists the time zones of the division's places, most used first; for Brazil, ddds and municipios_com_ddd_segundo_a_anatel come from the br-area-codes snapshot (Anatel). A place GeoNames files under the wrong division or zone adds that zone to fusos_horarios (America/Santarem in Amazonas), and capital stays empty where GeoNames marks two seats or none.", ...facts.limitations],
  removedDuplicateSourceIds: removedDuplicates,
  counts: { places: cities.length, countries: new Set(cities.map((city) => city.countryCode)).size, administrativeDivisions: divisions.length, divisionsWithIsoCode: divisions.filter((division) => division.isoCode).length, ...facts.counts },
  contentSha256,
  divisionsSha256,
  ...(facts.factsSha256 ? { factsImportedAt: facts.factsImportedAt, factsSha256: facts.factsSha256 } : {}),
  versionHash,
});
await withStagedDirectory(directory, {
  build: async (stage) => {
    await rm(resolve(stage, "cities.json"), { force: true });
    await writeCityFiles(stage, cities);
    await writeFile(resolve(stage, "divisions.json"), `${JSON.stringify(divisions)}\n`);
    await writeDivisionFiles(stage, divisions);
    await writeFile(resolve(stage, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`);
  },
  validate: async (stage) => {
    const stagedRows = await readCities(stage);
    const stagedManifest = JSON.parse(await readFile(resolve(stage, "manifest.json"), "utf8"));
    if (!Array.isArray(stagedRows) || stagedRows.length === 0 || stagedManifest.contentSha256 !== createHash("sha256").update(JSON.stringify(stagedRows)).digest("hex") || stagedManifest.counts.places !== stagedRows.length
      || stagedManifest.divisionsSha256 !== createHash("sha256").update(JSON.stringify(JSON.parse(await readFile(resolve(stage, "divisions.json"), "utf8")))).digest("hex")) {
      throw new Error("Staged GeoNames snapshot and manifest are inconsistent.");
    }
  },
});
console.log(`Imported ${cities.length} GeoNames places (${manifest.counts.countries} countries/areas) and ${divisions.length} first-level divisions. ${attribution}`);
