// SPDX-License-Identifier: Apache-2.0
import { createHash } from "node:crypto";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { readCities, writeCityFiles } from "../shared/city-files.mjs";
import { nextDatasetVersion } from "../shared/dataset-version.mjs";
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
const url = "https://download.geonames.org/export/dump/cities15000.zip";
const attribution = "GeoNames geographical database, https://www.geonames.org/";
const zip = await fetchSource(url, { timeoutMs: 180_000 });
const divisionsUrl = "https://download.geonames.org/export/dump/admin1CodesASCII.txt";
const divisionsResponse = await fetchSource(divisionsUrl, { timeoutMs: 180_000 });
const sourceUpdatedAt = zip.headers.get("last-modified");
const etag = zip.headers.get("etag");
const bytes = zip.bytes;
// A private directory guarantees the extracted bytes are the ones hashed below.
const temporary = await mkdtemp(join(tmpdir(), "panorama-cities-"));
const { execFileSync } = await import("node:child_process");
let text;
try {
  const archive = join(temporary, "cities15000.zip");
  await writeFile(archive, bytes);
  text = execFileSync("unzip", ["-p", archive, "cities15000.txt"], { maxBuffer: 128 * 1024 * 1024, encoding: "utf8", timeout: 60_000 });
} finally {
  await rm(temporary, { recursive: true, force: true });
}
const idByIso2 = new Map(countries.map((country) => [country.codes.iso2, country.id]));
const cities = text.trimEnd().split("\n").map((line) => {
  const row = line.split("\t");
  const [latitude, longitude, population] = [Number(row[4]), Number(row[5]), row[14] === "" ? 0 : Number(row[14])];
  if (row.length !== 19 || !(Math.abs(latitude) <= 90) || !(Math.abs(longitude) <= 180) || !(Number.isInteger(population) && population >= 0)) {
    throw new Error(`Malformed GeoNames row (id ${row[0]}): coordinates or population out of range`);
  }
  const countryId = idByIso2.get(row[8]);
  if (!countryId) return null;
  return {
    id: `panorama:global:place:geonames:${row[0]}`,
    sourceId: row[0], name: row[1], asciiName: row[2],
    countryId, countryCode: row[8],
    administrativeCodes: { level1: row[10] || null, level2: row[11] || null },
    latitude, longitude,
    featureCode: row[7], population: population || null,
    timezone: row[17] || null, sourceModifiedAt: row[18] || null,
  };
}).filter(Boolean).sort((a, b) => a.countryCode.localeCompare(b.countryCode) || a.name.localeCompare(b.name));
assertNotShrunk("GeoNames cities", oldManifest?.counts.places, cities.length);
// First-level divisions (states, provinces, regions), keyed by the GeoNames code "<ISO2>.<admin1>" that cities carry.
const divisions = divisionsResponse.bytes.toString("utf8").trimEnd().split("\n").map((line) => {
  const row = line.split("\t");
  const match = /^([A-Z]{2})\.([^.\s]+)$/.exec(row[0] ?? "");
  if (row.length !== 4 || !match || !row[1] || !/^\d+$/.test(row[3])) throw new Error(`Malformed GeoNames admin1 row: ${line.slice(0, 80)}`);
  const countryId = idByIso2.get(match[1]);
  if (!countryId) return null;
  return { code: row[0], countryId, countryCode: match[1], admin1Code: match[2], name: row[1], asciiName: row[2], geoNamesId: row[3] };
}).filter(Boolean).sort((a, b) => (a.code < b.code ? -1 : a.code > b.code ? 1 : 0));
if (new Set(divisions.map((division) => division.code)).size !== divisions.length) throw new Error("GeoNames admin1 codes are not unique.");
assertNotShrunk("GeoNames admin1 divisions", oldManifest?.counts.administrativeDivisions, divisions.length);
const importedAt = new Date().toISOString();
const contentSha256 = createHash("sha256").update(JSON.stringify(cities)).digest("hex");
const divisionsSha256 = createHash("sha256").update(JSON.stringify(divisions)).digest("hex");
const versionHash = createHash("sha256").update(JSON.stringify({ contentSha256, divisionsSha256 })).digest("hex");
const oldVersionManifest = oldManifest ? { ...oldManifest, contentSha256: oldManifest.versionHash ?? oldManifest.contentSha256 } : null;
const manifest = withDistributionMetadata(oldManifest, {
  id: "global-cities", name: "GeoNames populated places: cities15000 extract",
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
      lastModified: divisionsResponse.headers.get("last-modified"), etag: divisionsResponse.headers.get("etag") }],
  transformations: ["Mapped GeoNames country ISO alpha-2 codes to Panorama country IDs; kept GeoNames IDs as external source IDs.", "Stored GeoNames first-level administrative divisions in divisions.json, keyed by the GeoNames code \"<ISO alpha-2>.<admin1 code>\" that cities reference through administrativeCodes.level1.", "Stored the places in one file per country, by-country/<ISO alpha-2>.json; concatenated in file-name order they are the snapshot that contentSha256 covers."],
  limitations: ["This is not a complete list of all cities: cities15000 contains populated places over 15,000 population or capitals.", "Population values and administrative codes are supplied by GeoNames and can be missing or stale; they are not official census counts.", "Administrative codes are GeoNames source codes and are not a global canonical subdivision hierarchy.", "Division codes are GeoNames codes (BR.27 is São Paulo), not ISO 3166-2 codes; some cities carry a level-1 code with no matching division."],
  counts: { places: cities.length, countries: new Set(cities.map((city) => city.countryCode)).size, administrativeDivisions: divisions.length },
  contentSha256,
  divisionsSha256,
  versionHash,
});
await withStagedDirectory(directory, {
  build: async (stage) => {
    await rm(resolve(stage, "cities.json"), { force: true });
    await writeCityFiles(stage, cities);
    await writeFile(resolve(stage, "divisions.json"), `${JSON.stringify(divisions)}\n`);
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
