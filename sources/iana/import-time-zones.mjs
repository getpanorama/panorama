// SPDX-License-Identifier: Apache-2.0
// Adds each country's IANA time zones (zone.tab of a pinned tzdata release) to the country snapshot.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { nextDatasetVersion } from "../shared/dataset-version.mjs";
import { countryVersionHash } from "../shared/country-version.mjs";
import { acquireTransactionalResourceLocks, createStagingDirectory, promoteDirectory, recoverDirectoryFor } from "../shared/transactional-directory.mjs";
import { assertNotShrunk, fetchSource } from "../shared/fetch.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const datasetDir = resolve(root, "datasets/geography/global-countries");
const releaseLocks = await acquireTransactionalResourceLocks([datasetDir]);
void releaseLocks;
await recoverDirectoryFor(datasetDir);

const release = "2026f";
const url = `https://data.iana.org/time-zones/releases/tzdata${release}.tar.gz`;
const sha256 = (value) => createHash("sha256").update(value).digest("hex");
const archive = (await fetchSource(url, { timeoutMs: 120_000 })).bytes;
// A private directory guarantees the extracted bytes are the ones hashed above.
const temporary = await mkdtemp(join(tmpdir(), "panorama-tzdata-"));
let zoneTab, license, version;
try {
  const path = join(temporary, "tzdata.tar.gz");
  await writeFile(path, archive);
  const extract = (name) => execFileSync("tar", ["-xzOf", path, name], { encoding: "utf8", maxBuffer: 16 * 1024 * 1024, timeout: 60_000 });
  [zoneTab, license, version] = [extract("zone.tab"), extract("LICENSE"), extract("version").trim()];
} finally {
  await rm(temporary, { recursive: true, force: true });
}
if (version !== release) throw new Error(`tzdata archive says version ${version}, expected ${release}.`);
if (!/^Unless specified below, all files in the tz code and data[\s\S]*are in the public domain\./.test(license)) throw new Error("tzdata LICENSE no longer states the public-domain dedication this import was reviewed under.");

// zone.tab: country code, coordinates, zone name, optional comment; one row per zone and country.
const zonesByIso2 = new Map();
for (const line of zoneTab.split("\n")) {
  if (!line || line.startsWith("#")) continue;
  const [iso2, coordinates, zone] = line.split("\t");
  if (!/^[A-Z]{2}$/.test(iso2 ?? "") || !/^[+-]\d+[+-]\d+$/.test(coordinates ?? "") || !/^[A-Za-z_]+(\/[A-Za-z0-9_+-]+)+$/.test(zone ?? "")) throw new Error(`Malformed zone.tab row: ${line.slice(0, 80)}`);
  zonesByIso2.set(iso2, [...(zonesByIso2.get(iso2) ?? []), zone]);
}

const countries = JSON.parse(await readFile(resolve(datasetDir, "countries.json"), "utf8"));
const oldManifest = JSON.parse(await readFile(resolve(datasetDir, "manifest.json"), "utf8"));
for (const country of countries) country.timeZones = zonesByIso2.get(country.codes.iso2) ?? [];
const withTimeZones = countries.filter((country) => country.timeZones.length).length;
assertNotShrunk("IANA country time zones", oldManifest.counts.countriesWithTimeZones ?? 0, withTimeZones, 0.99);

const contentSha256 = sha256(JSON.stringify(countries));
const versionHash = countryVersionHash({ contentSha256, flagImageAssetsSha256: oldManifest.flagImageAssetsSha256 ?? null, boundariesSha256: oldManifest.boundariesSha256 ?? null, namesSha256: oldManifest.namesSha256 ?? null, factsSha256: oldManifest.factsSha256 ?? null, conventionsSha256: oldManifest.conventionsSha256 ?? null });
const oldVersionManifest = { ...oldManifest, contentSha256: oldManifest.versionHash ?? oldManifest.contentSha256 };
const tzSource = {
  name: "IANA Time Zone Database", version: release,
  url: "https://www.iana.org/time-zones", datasetUrl: url,
  license: "Public domain", licenseUrl: "https://data.iana.org/time-zones/tz-link.html",
  attribution: "Time zones from the IANA Time Zone Database (tzdata), which is in the public domain.",
  sourceArchiveSha256: sha256(archive),
};
const manifest = {
  ...oldManifest,
  datasetVersion: nextDatasetVersion(oldVersionManifest, versionHash),
  importedAt: new Date().toISOString(),
  sources: [...(oldManifest.sources ?? []).filter((source) => source.name !== tzSource.name), tzSource],
  transformations: [...new Set([...(oldManifest.transformations ?? []), "Added timeZones: the IANA zone names zone.tab lists for each ISO alpha-2 code, in zone.tab order."])],
  limitations: [...new Set([...(oldManifest.limitations ?? []), "timeZones lists zone.tab entries; some are IANA links to a zone in another country, and it is empty for codes zone.tab does not list."])],
  counts: { ...oldManifest.counts, countriesWithTimeZones: withTimeZones },
  versionHash,
  contentSha256,
};

const staged = await createStagingDirectory(datasetDir, { copyExisting: true });
try {
  await writeFile(resolve(staged.stage, "countries.json"), `${JSON.stringify(countries)}\n`);
  await writeFile(resolve(staged.stage, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`);
  const checked = JSON.parse(await readFile(resolve(staged.stage, "countries.json"), "utf8"));
  const checkedManifest = JSON.parse(await readFile(resolve(staged.stage, "manifest.json"), "utf8"));
  if (checkedManifest.contentSha256 !== sha256(JSON.stringify(checked)) || checked.filter((country) => country.timeZones.length).length !== checkedManifest.counts.countriesWithTimeZones) {
    throw new Error("Staged country records and time zone manifest are inconsistent.");
  }
  await promoteDirectory(staged.stage, datasetDir);
} finally {
  await rm(staged.stage, { recursive: true, force: true });
}
console.log(`Added tzdata ${release} time zones to ${withTimeZones} of ${countries.length} countries and areas.`);
