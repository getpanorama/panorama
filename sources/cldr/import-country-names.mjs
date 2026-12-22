// SPDX-License-Identifier: Apache-2.0
// Adds Brazilian Portuguese country names from a pinned Unicode CLDR release to the country snapshot.
import { createHash } from "node:crypto";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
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

const cldrVersion = "49.0.0";
const base = `https://raw.githubusercontent.com/unicode-org/cldr-json/${cldrVersion}`;
const namesUrl = `${base}/cldr-json/cldr-localenames-full/main/pt/territories.json`;
const languagesUrl = `${base}/cldr-json/cldr-localenames-full/main/pt/languages.json`;
const licenseUrl = `${base}/LICENSE`;
const sha256 = (value) => createHash("sha256").update(value).digest("hex");

const namesBytes = (await fetchSource(namesUrl)).bytes;
const languagesBytes = (await fetchSource(languagesUrl)).bytes;
const licenseBytes = (await fetchSource(licenseUrl)).bytes;
if (!licenseBytes.toString("utf8").startsWith("UNICODE LICENSE V3")) throw new Error("CLDR licence is not the Unicode License v3 this import was reviewed under.");
const territories = JSON.parse(namesBytes.toString("utf8"))?.main?.pt?.localeDisplayNames?.territories;
if (!territories || typeof territories !== "object") throw new Error("CLDR pt territories.json has no territory names.");
const languages = JSON.parse(languagesBytes.toString("utf8"))?.main?.pt?.localeDisplayNames?.languages;
if (!languages || typeof languages !== "object") throw new Error("CLDR pt languages.json has no language names.");
// The exact tag first (fa-AF is "dari"), then its base language; null when CLDR names neither.
const languageName = (code) => [code, code.split("-")[0]].map((key) => languages[key]).find((name) => typeof name === "string" && name.trim()) ?? null;

const countries = JSON.parse(await readFile(resolve(datasetDir, "countries.json"), "utf8"));
const oldManifest = JSON.parse(await readFile(resolve(datasetDir, "manifest.json"), "utf8"));
let named = 0;
for (const country of countries) {
  // Only the plain territory key: "-alt-short" and "-alt-variant" forms are not used.
  const name = territories[country.codes.iso2];
  country.names = { ...country.names, cldrPortuguese: typeof name === "string" && name.trim() ? name : null };
  if (country.names.cldrPortuguese) named += 1;
  country.languageNamesPortuguese = country.languages.map(languageName);
}
assertNotShrunk("CLDR Portuguese country names", oldManifest.counts.cldrPortugueseNames ?? 0, named, 0.99);

const contentSha256 = sha256(JSON.stringify(countries));
const versionHash = countryVersionHash({ contentSha256, flagImageAssetsSha256: oldManifest.flagImageAssetsSha256 ?? null, boundariesSha256: oldManifest.boundariesSha256 ?? null });
const oldVersionManifest = { ...oldManifest, contentSha256: oldManifest.versionHash ?? oldManifest.contentSha256 };
const cldrSource = {
  name: "Unicode CLDR", version: cldrVersion,
  url: `https://github.com/unicode-org/cldr-json/tree/${cldrVersion}/cldr-json/cldr-localenames-full/main/pt`,
  license: "Unicode License v3", licenseUrl: "https://www.unicode.org/license.txt",
  sourceLicenseUrl: `https://github.com/unicode-org/cldr-json/blob/${cldrVersion}/LICENSE`,
  attribution: "Country and language names in Portuguese from the Unicode CLDR Project, © Unicode, Inc., under the Unicode License v3.",
  responses: { territories: { url: namesUrl, sha256: sha256(namesBytes) }, languages: { url: languagesUrl, sha256: sha256(languagesBytes) }, license: { url: licenseUrl, sha256: sha256(licenseBytes) } },
};
const manifest = {
  ...oldManifest,
  datasetVersion: nextDatasetVersion(oldVersionManifest, versionHash),
  importedAt: new Date().toISOString(),
  sources: [...(oldManifest.sources ?? []).filter((source) => source.name !== cldrSource.name), cldrSource],
  transformations: [...new Set([...(oldManifest.transformations ?? []), "Added names.cldrPortuguese from the Unicode CLDR \"pt\" (Brazilian Portuguese) territory names, matched by ISO alpha-2 code; alternative short and variant forms are not used.", "Added languageNamesPortuguese, aligned with languages: the CLDR \"pt\" name of each language tag, or of its base language."])],
  limitations: [...new Set([...(oldManifest.limitations ?? []), "names.cldrPortuguese is null for codes CLDR does not name, such as the retired AN and CS.", "languageNamesPortuguese holds null for language codes CLDR does not name."])],
  counts: { ...oldManifest.counts, cldrPortugueseNames: named },
  versionHash,
  contentSha256,
};

const staged = await createStagingDirectory(datasetDir, { copyExisting: true });
try {
  await writeFile(resolve(staged.stage, "countries.json"), `${JSON.stringify(countries)}\n`);
  await writeFile(resolve(staged.stage, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`);
  const checked = JSON.parse(await readFile(resolve(staged.stage, "countries.json"), "utf8"));
  const checkedManifest = JSON.parse(await readFile(resolve(staged.stage, "manifest.json"), "utf8"));
  if (checkedManifest.contentSha256 !== sha256(JSON.stringify(checked)) || checked.filter((country) => country.names.cldrPortuguese).length !== checkedManifest.counts.cldrPortugueseNames) {
    throw new Error("Staged country records and CLDR manifest are inconsistent.");
  }
  await promoteDirectory(staged.stage, datasetDir);
} finally {
  await rm(staged.stage, { recursive: true, force: true });
}
await mkdir(resolve(root, "LICENSES"), { recursive: true });
await writeFile(resolve(root, "LICENSES/Unicode-3.0.txt"), licenseBytes);
console.log(`Added ${named} CLDR ${cldrVersion} Portuguese country names; ${countries.length - named} codes have none.`);
