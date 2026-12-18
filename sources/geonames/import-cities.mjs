// SPDX-License-Identifier: Apache-2.0
import { createHash } from "node:crypto";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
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
const importedAt = new Date().toISOString();
const contentSha256 = createHash("sha256").update(JSON.stringify(cities)).digest("hex");
const manifest = withDistributionMetadata(oldManifest, {
  id: "global-cities", name: "GeoNames populated places: cities15000 extract",
  datasetVersion: nextDatasetVersion(oldManifest, contentSha256), createdAt: oldManifest?.createdAt ?? importedAt, importedAt,
  sourceUpdatedAt, referencePeriod: null,
  sources: [{ name: "GeoNames", url: "https://www.geonames.org/", datasetUrl: url,
    license: "Creative Commons Attribution 4.0 International (CC BY 4.0)",
    licenseUrl: "https://creativecommons.org/licenses/by/4.0/", termsUrl: "https://www.geonames.org/export/",
    attribution, sourceArchiveSha256: createHash("sha256").update(bytes).digest("hex"), lastModified: sourceUpdatedAt, etag }],
  transformations: ["Mapped GeoNames country ISO alpha-2 codes to Panorama country IDs; kept GeoNames IDs as external source IDs."],
  limitations: ["This is not a complete list of all cities: cities15000 contains populated places over 15,000 population or capitals.", "Population values and administrative codes are supplied by GeoNames and can be missing or stale; they are not official census counts.", "Administrative codes are GeoNames source codes and are not a global canonical subdivision hierarchy."],
  counts: { places: cities.length, countries: new Set(cities.map((city) => city.countryCode)).size },
  contentSha256,
});
await withStagedDirectory(directory, {
  build: async (stage) => {
    await writeFile(resolve(stage, "cities.json"), `${JSON.stringify(cities)}\n`);
    await writeFile(resolve(stage, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`);
  },
  validate: async (stage) => {
    const stagedRows = JSON.parse(await readFile(resolve(stage, "cities.json"), "utf8"));
    const stagedManifest = JSON.parse(await readFile(resolve(stage, "manifest.json"), "utf8"));
    if (!Array.isArray(stagedRows) || stagedRows.length === 0 || stagedManifest.contentSha256 !== createHash("sha256").update(JSON.stringify(stagedRows)).digest("hex") || stagedManifest.counts.places !== stagedRows.length) {
      throw new Error("Staged GeoNames snapshot and manifest are inconsistent.");
    }
  },
});
console.log(`Imported ${cities.length} GeoNames places (${manifest.counts.countries} countries/areas). ${attribution}`);
