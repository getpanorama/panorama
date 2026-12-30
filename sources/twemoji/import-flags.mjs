// SPDX-License-Identifier: Apache-2.0
import { createHash } from "node:crypto";
import { mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { nextDatasetVersion } from "../shared/dataset-version.mjs";
import { countryVersionHash } from "../shared/country-version.mjs";
import { createStagingDirectory, promoteDirectory, recoverDirectoryFor } from "../shared/transactional-directory.mjs";
import { acquireTransactionalResourceLocks } from "../shared/transactional-directory.mjs";
import { assertNotShrunk, fetchSource } from "../shared/fetch.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const datasetDir = resolve(root, "datasets/geography/global-countries");
const releaseLocks = await acquireTransactionalResourceLocks([datasetDir]);
void releaseLocks;
await recoverDirectoryFor(datasetDir);
const manifestPath = resolve(datasetDir, "manifest.json");
const version = "17.0.3";
const baseUrl = `https://raw.githubusercontent.com/jdecked/twemoji/v${version}/assets/svg`;
const licenseUrl = `https://raw.githubusercontent.com/jdecked/twemoji/v${version}/LICENSE-GRAPHICS`;
const attribution = "Twemoji graphics © Twitter, Inc. and other contributors, licensed under CC BY 4.0.";

const countries = JSON.parse(await readFile(resolve(datasetDir, "countries.json"), "utf8"));
const oldManifest = JSON.parse(await readFile(manifestPath, "utf8"));
const staged = await createStagingDirectory(datasetDir, { copyExisting: true });
const flagsDir = resolve(staged.stage, "flags");
const countriesPath = resolve(staged.stage, "countries.json");
try {
await mkdir(flagsDir, { recursive: true });
const hexSequence = (text) => [...text].map((character) => character.codePointAt(0).toString(16)).join("-");
const imageHashes = {};
const missingCodes = [];
const queue = [...countries];
const concurrency = 12;
while (queue.length) {
  const batch = queue.splice(0, concurrency);
  await Promise.all(batch.map(async (country) => {
    const iso2 = country.codes?.iso2;
    if (!/^[A-Z]{2}$/.test(iso2 ?? "")) { country.flagImage = null; missingCodes.push(iso2 ?? "unknown"); return; }
    const sequence = hexSequence(iso2.replace(/[A-Z]/g, (letter) => String.fromCodePoint(0x1f1e6 + letter.charCodeAt(0) - 65)));
    const response = await fetchSource(`${baseUrl}/${sequence}.svg`, { notFoundOk: true, maxBytes: 100_000 });
    if (response.status === 404) { country.flagImage = null; missingCodes.push(iso2); return; }
    const svg = response.bytes.toString("utf8");
    if (!svg.includes("<svg")) throw new Error(`Invalid Twemoji SVG for ${iso2}`);
    const filename = `${iso2.toLowerCase()}.svg`;
    await writeFile(resolve(flagsDir, filename), svg);
    country.flagImage = `flags/${filename}`;
    imageHashes[iso2] = createHash("sha256").update(svg).digest("hex");
  }));
}

assertNotShrunk("Twemoji flags", oldManifest.counts.flagImages, Object.keys(imageHashes).length, 0.99);
const usedFiles = new Set(Object.values(countries).map((country) => country.flagImage?.split("/").at(-1)).filter(Boolean));
for (const filename of await readdir(flagsDir)) {
  if (filename.endsWith(".svg") && !usedFiles.has(filename)) await rm(resolve(flagsDir, filename));
}
const licenseText = (await fetchSource(licenseUrl)).bytes.toString("utf8");
await writeFile(resolve(flagsDir, "LICENSE-GRAPHICS"), licenseText);

const importedAt = new Date().toISOString();
const contentSha256 = createHash("sha256").update(JSON.stringify(countries)).digest("hex");
const orderedImageHashes = Object.fromEntries(countries.filter((country) => imageHashes[country.codes.iso2]).map((country) => [country.codes.iso2, imageHashes[country.codes.iso2]]));
const flagImageAssetsSha256 = createHash("sha256").update(JSON.stringify(orderedImageHashes)).digest("hex");
const versionHash = countryVersionHash({ contentSha256, flagImageAssetsSha256, boundariesSha256: oldManifest.boundariesSha256 ?? null, namesSha256: oldManifest.namesSha256 ?? null, factsSha256: oldManifest.factsSha256 ?? null, conventionsSha256: oldManifest.conventionsSha256 ?? null });
const oldVersionManifest = { ...oldManifest, contentSha256: oldManifest.versionHash ?? oldManifest.contentSha256 };
const flagsSource = {
  name: "Twemoji flag graphics", version,
  url: `https://github.com/jdecked/twemoji/tree/v${version}/assets/svg`,
  license: "Creative Commons Attribution 4.0 International (CC BY 4.0)",
  licenseUrl: "https://creativecommons.org/licenses/by/4.0/",
  sourceLicenseUrl: `https://github.com/jdecked/twemoji/blob/v${version}/LICENSE-GRAPHICS`,
  attribution, assetCount: Object.keys(orderedImageHashes).length,
  assetSha256: orderedImageHashes, missingIso2Codes: missingCodes.sort(),
};
const sources = [...(oldManifest.sources ?? []).filter((source) => source.name !== flagsSource.name), flagsSource];
const manifest = {
  ...oldManifest,
  datasetVersion: nextDatasetVersion(oldVersionManifest, versionHash),
  importedAt,
  sources,
  transformations: [...new Set([...(oldManifest.transformations ?? []).filter((item) => item !== "Derived Unicode flag emoji from ISO alpha-2 codes; no flag image assets are included."), "Derived Unicode flag emoji from ISO alpha-2 codes.", "Stored Twemoji flag SVGs locally and exposed their relative paths separately from Unicode flag emoji."])],
  limitations: [...new Set([...(oldManifest.limitations ?? []), "Flag SVGs are Twemoji illustrations, not official government artwork; no asset is included when the pinned Twemoji release has no matching regional-indicator flag."])],
  counts: { ...oldManifest.counts, flagImages: Object.keys(orderedImageHashes).length },
  flagImageAssetsSha256,
  versionHash,
  contentSha256,
};
await writeFile(countriesPath, `${JSON.stringify(countries)}\n`);
await writeFile(resolve(staged.stage, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`);
const checkedCountries = JSON.parse(await readFile(countriesPath, "utf8"));
const checkedManifest = JSON.parse(await readFile(resolve(staged.stage, "manifest.json"), "utf8"));
if (checkedManifest.contentSha256 !== createHash("sha256").update(JSON.stringify(checkedCountries)).digest("hex")) {
  throw new Error("Staged country records and Twemoji manifest are inconsistent.");
}
for (const country of checkedCountries.filter((item) => item.flagImage)) {
  const image = await readFile(resolve(staged.stage, "flags", country.flagImage.split("/").at(-1)));
  if (checkedManifest.sources.find((source) => source.name === "Twemoji flag graphics")?.assetSha256?.[country.codes.iso2] !== createHash("sha256").update(image).digest("hex")) {
    throw new Error(`Staged flag asset hash mismatch for ${country.codes.iso2}.`);
  }
}
const checkedAssetHashes = checkedManifest.sources.find((source) => source.name === "Twemoji flag graphics")?.assetSha256 ?? {};
const checkedAssetsSha256 = createHash("sha256").update(JSON.stringify(checkedAssetHashes)).digest("hex");
const checkedVersionHash = countryVersionHash({ contentSha256: checkedManifest.contentSha256, flagImageAssetsSha256: checkedAssetsSha256, boundariesSha256: checkedManifest.boundariesSha256 ?? null, namesSha256: checkedManifest.namesSha256 ?? null, factsSha256: checkedManifest.factsSha256 ?? null, conventionsSha256: checkedManifest.conventionsSha256 ?? null });
if (checkedManifest.flagImageAssetsSha256 !== checkedAssetsSha256 || checkedManifest.versionHash !== checkedVersionHash) {
  throw new Error("Staged flag asset collection hashes do not match the manifest version hash.");
}
await promoteDirectory(staged.stage, datasetDir);
console.log(`Imported ${Object.keys(imageHashes).length} Twemoji flag images; ${missingCodes.length} codes have no matching image. ${attribution}`);
} finally {
  await rm(staged.stage, { recursive: true, force: true });
}
