// SPDX-License-Identifier: Apache-2.0
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { nextDatasetVersion } from "../shared/dataset-version.mjs";
import { withDistributionMetadata } from "../shared/distribution-metadata.mjs";
import { acquireTransactionalResourceLocks, recoverDirectoryFor, withStagedDirectory } from "../shared/transactional-directory.mjs";
import { assertNotShrunk, fetchSource } from "../shared/fetch.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const datasetDirectory = resolve(root, "datasets/demography/eurostat-nuts3-population");
const countriesDirectory = resolve(root, "datasets/geography/global-countries");
const releaseLocks = await acquireTransactionalResourceLocks([datasetDirectory, countriesDirectory]);
void releaseLocks;
await recoverDirectoryFor(datasetDirectory);
const datasetUrl = "https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data/demo_r_pjanaggr3?lang=en&freq=A&unit=NR&sex=T&age=TOTAL&time=2025";
const datasetInfoUrl = "https://ec.europa.eu/eurostat/databrowser/view/demo_r_pjanaggr3/default/map?lang=en";
const termsUrl = "https://ec.europa.eu/eurostat/help/copyright-notice";
const crosswalk = { EL: "GR" };

const response = await fetchSource(datasetUrl, { attempts: 4, maxBytes: 20 * 1024 * 1024 });
const body = response.bytes.toString("utf8");
const sourceResponseSha256 = createHash("sha256").update(body).digest("hex");
const sourceData = JSON.parse(body);
if (sourceData.class !== "dataset" || !Array.isArray(sourceData.id) || !Array.isArray(sourceData.size)
  || !sourceData.dimension?.geo?.category?.index || !sourceData.dimension?.geo?.category?.label
  || !sourceData.dimension?.time?.category?.index || !sourceData.value || typeof sourceData.value !== "object") {
  throw new Error("A resposta JSON-stat do Eurostat não corresponde ao contrato esperado");
}
if (sourceData.id.join(",") !== "freq,unit,sex,age,geo,time") {
  throw new Error(`Dimensões inesperadas no Eurostat: ${sourceData.id.join(",")}`);
}
// The reader takes position 0 of every dimension other than geo and time: if Eurostat ever ignored a filter and sent
// several sexes (F, M, T), position 0 would be women only and the counts would still look right.
for (const [dimension, expected] of [["freq", "A"], ["unit", "NR"], ["sex", "T"], ["age", "TOTAL"]]) {
  const keys = Object.keys(sourceData.dimension?.[dimension]?.category?.index ?? {});
  if (sourceData.size[sourceData.id.indexOf(dimension)] !== 1 || keys.length !== 1 || keys[0] !== expected) {
    throw new Error(`Eurostat returned ${dimension}=${keys.join("|") || "?"}; expected only ${expected}`);
  }
}
if (sourceData.label !== "Population on 1 January by broad age group, sex and NUTS 3 region"
  || !sourceData.updated || !Number.isFinite(Date.parse(sourceData.updated))) {
  throw new Error("A identidade ou a data de atualização da tabela Eurostat estão ausentes ou inesperadas");
}

const countries = JSON.parse(await readFile(resolve(root, "datasets/geography/global-countries/countries.json"), "utf8"));
const countryByIso2 = new Map(countries.map((country) => [country.codes.iso2, country]));
const geoIndex = sourceData.dimension.geo.category.index;
const geoLabels = sourceData.dimension.geo.category.label;
const timeIndex = sourceData.dimension.time.category.index;
if (!Object.hasOwn(timeIndex, "2025")) throw new Error("Eurostat não retornou o período de referência 2025");
const timePosition = timeIndex["2025"];
const timeSize = sourceData.size[sourceData.id.indexOf("time")];
const geoDimensionPosition = sourceData.id.indexOf("geo");
const status = sourceData.status ?? {};

const observations = Object.entries(geoIndex)
  .filter(([regionCode]) => /^[A-Z]{2}[A-Z0-9]{3}$/.test(regionCode))
  .flatMap(([regionCode, geoPosition]) => {
    const position = sourceData.id.reduce((offset, dimensionId, dimensionPosition) => {
      const coordinate = dimensionId === "geo" ? geoPosition : dimensionId === "time" ? timePosition : 0;
      return offset * sourceData.size[dimensionPosition] + coordinate;
    }, 0);
    const key = String(position);
    if (!Object.hasOwn(sourceData.value, key)) return [];
    const nutsCountryCode = regionCode.slice(0, 2);
    const iso2 = crosswalk[nutsCountryCode] ?? nutsCountryCode;
    const country = countryByIso2.get(iso2);
    if (!country) throw new Error(`NUTS3 region ${regionCode} has an unmapped parent country code ${nutsCountryCode}`);
    const value = sourceData.value[key];
    if (!Number.isSafeInteger(value) || value < 0) throw new Error(`Invalid Eurostat population value for ${regionCode}: ${value}`);
    return [{
      id: `eurostat:nuts3:${regionCode}:2025`,
      regionId: `EUROSTAT.NUTS3.${regionCode}`,
      regionCode,
      regionName: geoLabels[regionCode],
      nutsCountryCode,
      countryCode: iso2,
      countryId: country.id,
      nutsLevel: 3,
      referencePeriod: "2025",
      value,
      unit: "people",
      observationStatus: status[key] ?? null,
    }];
  })
  .sort((left, right) => left.regionCode.localeCompare(right.regionCode));

if (observations.length < 1000) throw new Error(`Unexpectedly small Eurostat NUTS3 coverage: ${observations.length}`);
if (observations.some((row, index) => index > 0 && observations[index - 1].regionCode === row.regionCode)) {
  throw new Error("Eurostat response contains duplicate NUTS3 observations for 2025");
}

const importedAt = new Date().toISOString();
const contentSha256 = createHash("sha256").update(JSON.stringify(observations)).digest("hex");
const previousManifest = await readFile(resolve(datasetDirectory, "manifest.json"), "utf8").then(JSON.parse).catch((error) => {
  if (error.code === "ENOENT") return null;
  throw error;
});
const sourceUpdatedAt = sourceData.updated ?? response.headers.get("last-modified");
const countryCount = new Set(observations.map((row) => row.countryId)).size;
assertNotShrunk("Eurostat regions", previousManifest?.counts.regions, observations.length);
const manifest = withDistributionMetadata(previousManifest, {
  id: "eurostat-nuts3-population",
  name: "Eurostat regional population on 1 January: NUTS level 3",
  datasetVersion: nextDatasetVersion(previousManifest, contentSha256),
  createdAt: previousManifest?.createdAt ?? importedAt,
  importedAt,
  sourceUpdatedAt,
  referencePeriod: { from: "2025", to: "2025" },
  source: {
    name: "Eurostat",
    url: datasetUrl,
    datasetUrl: datasetInfoUrl,
    documentationUrl: "https://ec.europa.eu/eurostat/en/web/user-guides/data-browser/api-data-access/api-introduction",
    license: "Commercial and non-commercial reuse permitted with source acknowledgement, subject to individual dataset notices and third-party exceptions; dataset source is identified as Eurostat",
    licenseStatus: "confirmed-with-conditions",
    licenseUrl: termsUrl,
    attribution: `Eurostat, ${sourceData.label}, dataset demo_r_pjanaggr3, extracted ${importedAt.slice(0, 10)}; changes and snapshot date stated.`,
    nonEndorsement: "Panorama is not endorsed by or affiliated with the European Commission or Eurostat.",
    modificationNotice: "Adapted by Panorama: filtered to reference year 2025, NUTS level 3, total sex, total age class and number of people; missing values were omitted and observation statuses retained.",
    disclaimer: "This adapted snapshot is the responsibility of Panorama; Eurostat assumes no responsibility for this adaptation.",
    responseSha256: sourceResponseSha256,
    updatedAt: sourceUpdatedAt,
  },
  indicator: {
    code: "demo_r_pjanaggr3",
    name: "Population on 1 January by broad age group, sex and NUTS 3 region",
    selectedSex: "T (total)",
    selectedAge: "TOTAL",
    selectedUnit: "NR (number of people)",
    frequency: "annual; this snapshot selects 2025 only",
  },
  transformations: [
    "Requested Eurostat statistics API JSON-stat 2.0 for annual frequency, total sex, total age class, number of people, and reference year 2025.",
    "Selected NUTS-level-3 region codes only; retained the Eurostat code, label and observation status without aggregating or imputing values.",
    "Linked each region to a Panorama country ID by the NUTS country prefix; applied the explicit Eurostat Greece code EL -> ISO alpha-2 GR crosswalk.",
    "Sorted by NUTS code and hashed the canonical normalized records. The source response hash is recorded separately.",
  ],
  limitations: [
    "Only NUTS-level-3 regions with a non-missing 2025 total-population observation are included; this is not a global or complete European locality registry.",
    "The period is the population stock on 1 January 2025. It is not a census-only series, a projection, or a population estimate for every region with the same collection method; inspect source flags and metadata.",
    "Observation status is preserved verbatim (for example, provisional or estimated codes); the snapshot does not interpret or harmonize those flags.",
    "The source can revise observations and does not expose historical database versions through this API. Panorama preserves each committed snapshot separately.",
    "NUTS region names, codes and boundaries can change; this dataset does not include geometry or a historical code crosswalk, and similarly named regions must not be assumed identical.",
    "Population counts across years are not included here; this one-period snapshot cannot support a trend or growth calculation.",
  ],
  counts: { observations: observations.length, regions: observations.length, countries: countryCount },
  contentSha256,
});

await withStagedDirectory(datasetDirectory, {
  build: async (stage) => {
    await writeFile(resolve(stage, "observations.json"), `${JSON.stringify(observations, null, 2)}\n`);
    await writeFile(resolve(stage, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`);
  },
  validate: async (stage) => {
    const stagedRows = JSON.parse(await readFile(resolve(stage, "observations.json"), "utf8"));
    const stagedManifest = JSON.parse(await readFile(resolve(stage, "manifest.json"), "utf8"));
    if (!Array.isArray(stagedRows) || stagedRows.length === 0 || stagedManifest.contentSha256 !== createHash("sha256").update(JSON.stringify(stagedRows)).digest("hex") || stagedManifest.counts.observations !== stagedRows.length) {
      throw new Error("Staged Eurostat snapshot and manifest are inconsistent.");
    }
  },
});
console.log(`Eurostat snapshot generated: ${observations.length} NUTS3 regions across ${countryCount} countries for 2025.`);
