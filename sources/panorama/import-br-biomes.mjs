// SPDX-License-Identifier: Apache-2.0
// The biomes of each Brazilian state: a short list compiled by hand by Panorama from the official biome map (2019),
// written below as data, plus the biome names in every CLDR locale from Wikidata labels (CC0).
// Run: node sources/panorama/import-br-biomes.mjs (the labels are fetched; the list itself never is).
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { nextDatasetVersion } from "../shared/dataset-version.mjs";
import { withDistributionMetadata } from "../shared/distribution-metadata.mjs";
import { acquireTransactionalResourceLocks, recoverDirectoryFor, withStagedDirectory } from "../shared/transactional-directory.mjs";
import { fetchSource } from "../shared/fetch.mjs";
import { factLocaleParents, factLocales, languagesOf, allWikidataLanguages } from "../shared/fact-files.mjs";
import { csvRecords } from "../wikidata/facts.mjs";
import { biomeProblems, biomes, reference, stateBiomes } from "./br-biomes.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const directory = resolve(root, "datasets/geography/br-biomes");
const releaseLocks = await acquireTransactionalResourceLocks([directory]);
void releaseLocks;
await recoverDirectoryFor(directory);
const oldManifest = await readFile(resolve(directory, "manifest.json"), "utf8").then(JSON.parse).catch((error) => {
  if (error.code === "ENOENT") return null;
  throw error;
});
const sha256 = (value) => createHash("sha256").update(value).digest("hex");

const countries = JSON.parse(await readFile(resolve(root, "datasets/geography/global-countries/countries.json"), "utf8"));
const brazil = countries.find((country) => country.codes.iso2 === "BR");
const divisions = JSON.parse(await readFile(resolve(root, "datasets/geography/global-cities/divisions.json"), "utf8"));
const stateByIso = new Map(divisions.filter((division) => division.countryCode === "BR" && division.isoCode).map((division) => [division.isoCode, division]));

const problems = biomeProblems(stateBiomes, [...stateByIso.keys()]);
if (problems.length) throw new Error(`The curated biome list is inconsistent:\n- ${problems.join("\n- ")}`);

// Names in other languages: Wikidata labels of the six biome items, in each locale's Wikidata languages.
const endpoint = "https://query.wikidata.org/sparql";
const queryTemplate = "SELECT ?item ?label (LANG(?label) AS ?lang) WHERE { VALUES ?item { {{items}} } ?item rdfs:label ?label . FILTER(LANG(?label) IN ({{languages}})) }";
const queryText = queryTemplate.replace("{{items}}", biomes.map((biome) => `wd:${biome.wikidataId}`).join(" "))
  .replace("{{languages}}", allWikidataLanguages().map((language) => JSON.stringify(language)).join(", "));
const response = await fetchSource(endpoint, {
  headers: { accept: "text/csv", "content-type": "application/x-www-form-urlencoded", "user-agent": "PanoramaDataImporter/1.0 (https://github.com/getpanorama/panorama)" },
  body: new URLSearchParams({ query: queryText }).toString(), timeoutMs: 120_000, attempts: 4, retryDelayMs: 5_000,
});
const labels = new Map();
for (const row of csvRecords(response.bytes.toString("utf8"))) if (row.label?.trim()) labels.set(`${row.item}\u0000${row.lang}`, row.label.trim());

// "pt" (Brazilian Portuguese) uses the curated names; a regional locale with no label of its own uses its parent's.
const names = {};
for (const locale of factLocales) {
  if (locale === "pt") continue;
  names[locale] = biomes.map((biome) => languagesOf(locale).map((language) => labels.get(`${biome.wikidataId}\u0000${language}`)).find(Boolean) ?? null);
}
for (const [locale, parent] of Object.entries(factLocaleParents)) names[locale] = names[locale].map((name, index) => name ?? (parent === "pt" ? biomes[index].name : names[parent][index]));
names.pt = biomes.map((biome) => biome.name);
const sortedNames = Object.fromEntries(Object.keys(names).sort().map((locale) => [locale, names[locale]]));

const biomeRecords = biomes.map((biome, index) => ({
  id: biome.id, name: biome.name, wikidataId: biome.wikidataId,
  states: stateBiomes.filter((state) => state.biomes.includes(biome.id)).map((state) => state.isoCode).sort(),
  names: Object.fromEntries(Object.entries(sortedNames).filter(([, list]) => list[index]).map(([locale, list]) => [locale, list[index]])),
}));
const stateRecords = stateBiomes.map((state) => {
  const division = stateByIso.get(state.isoCode);
  return { isoCode: state.isoCode, divisionCode: division.code, name: division.name, countryId: brazil.id, countryCode: "BR", biomes: state.biomes, reference };
}).sort((a, b) => (a.isoCode < b.isoCode ? -1 : 1));

// contentSha256 covers the state records (stateBiomes), biomesSha256 the biome records; versionHash both.
const contentSha256 = sha256(JSON.stringify(stateRecords));
const biomesSha256 = sha256(JSON.stringify(biomeRecords));
const versionHash = sha256(JSON.stringify({ contentSha256, biomesSha256 }));
const unnamed = factLocales.filter((locale) => biomeRecords.some((biome) => !biome.names[locale]));
// Labels known to be wrong in Wikidata. They are kept as published (the names are Wikidata's, not edited here) and
// named in the limitations while Wikidata still has them.
const wrongLabels = [{ biome: "caatinga", locales: ["zh", "zh-Hant"], values: ["植物图鉴", "植物圖鑑"], meaning: "plant field guide" }];
const wrongLabelNotes = wrongLabels.flatMap(({ biome, locales, values, meaning }) => {
  const record = biomeRecords.find((candidate) => candidate.id === biome);
  const found = locales.filter((locale) => values.includes(record.names[locale]));
  return found.length ? [`Wikidata's Chinese label for ${record.name} is wrong ("${found.map((locale) => record.names[locale]).join("\", \"")}", "${meaning}") and is kept as published, so getBiomeName("${biome}", "${found[0]}") returns it; use the Portuguese or English name for Chinese text until Wikidata is corrected.`] : [];
});
const manifest = withDistributionMetadata(oldManifest, {
  id: "br-biomes",
  name: "Biomes of the Brazilian states",
  datasetVersion: nextDatasetVersion(oldManifest && { ...oldManifest, contentSha256: oldManifest.versionHash }, versionHash),
  createdAt: oldManifest?.createdAt ?? new Date().toISOString(),
  importedAt: new Date().toISOString(),
  sourceUpdatedAt: null,
  sources: [
    {
      name: "Panorama biome list",
      url: "https://github.com/getpanorama/panorama",
      license: "Creative Commons CC0 1.0 Universal (public domain dedication)",
      licenseUrl: "https://creativecommons.org/publicdomain/zero/1.0/",
      attribution: "Biomes per state manually compiled by Panorama from the official biome map (2019).",
    },
    {
      name: "Wikidata biome names",
      url: "https://www.wikidata.org/",
      datasetUrl: endpoint,
      license: "Creative Commons CC0 1.0 Universal (public domain dedication)",
      licenseUrl: "https://creativecommons.org/publicdomain/zero/1.0/",
      termsUrl: "https://www.wikidata.org/wiki/Wikidata:Licensing",
      attribution: "Wikidata, https://www.wikidata.org/",
      query: queryTemplate,
    },
  ],
  sourceResponses: { [endpoint]: { querySha256: sha256(queryText), sha256: sha256(response.bytes), bytes: response.bytes.length } },
  transformations: [
    "Manually compiled: the list of biomes in each of the 27 states (26 states and the Federal District) was written by hand from the official biome map of Brazil (2019, scale 1:250,000; DATA-LICENSES.md names its publisher and title) and is kept as data in the importer, not fetched.",
    `Six biomes only: ${biomes.map((biome) => biome.name).join(", ")}. The coastal-marine system of the same map is not a biome and is left out.`,
    "A state's biomes are in alphabetical order, not by the share of its area each covers: no share is cited with the list.",
    "States are linked by ISO 3166-2 code to the divisions of global-cities, which give divisionCode and the name.",
    "Names in other languages are Wikidata labels of each biome's item, in each locale's Wikidata languages (as for the Wikidata facts of global-countries); \"pt\" uses the Portuguese names of the list, and a regional locale without a label of its own uses its parent's.",
  ],
  limitations: [
    "A state is listed in a biome when any part of its territory lies in it, however small: Minas Gerais lists Caatinga for its far north. Four states lie in three biomes (Bahia, Mato Grosso, Mato Grosso do Sul, Minas Gerais).",
    "Older maps and other classifications differ: vegetation maps put a strip of Caatinga in Maranhão, which the 2019 biome map does not, and a 2025 revision of the map moved the Atlantic Forest and Cerrado boundary in parts of Minas Gerais and São Paulo. The list follows the 2019 map.",
    "The list follows the biome map of 2019 at its scale. Small enclaves mapped inside another biome are not listed (savanna patches in Amapá, Roraima and Pará count as Amazônia), and the legal area of the Atlantic Forest protection law is wider than the biome: Ceará and Piauí are not listed in Mata Atlântica.",
    `Biome names are missing where Wikidata has no label: ${unnamed.length} of ${factLocales.length} locales lack at least one name. The Wikidata items are broader concepts for some biomes (Pampa is the item of the Pampas grassland, which goes beyond Brazil), so a name may be the broader region's.`,
    ...wrongLabelNotes,
  ],
  counts: { states: stateRecords.length, biomes: biomeRecords.length, stateBiomePairs: stateRecords.reduce((sum, state) => sum + state.biomes.length, 0), nameLocales: new Set(biomeRecords.flatMap((biome) => Object.keys(biome.names))).size },
  contentSha256,
  biomesSha256,
  versionHash,
  redistribution: {
    status: "confirmed-with-conditions", localUse: "allowed", sourceAccess: "public-no-auth", redistributeOriginal: "allowed-with-conditions", redistributeAdapted: "allowed-with-conditions",
    commercialUse: "allowed-with-conditions", attribution: "recommended", shareAlike: "not-required", fieldRestrictions: [], termsUrl: "https://creativecommons.org/publicdomain/zero/1.0/",
    assessmentNote: "The per-state list is a short factual compilation written by Panorama and dedicated to the public domain (CC0 1.0); no map, geometry or table of the official source is copied. The biome names come from Wikidata, which is CC0. Crediting both is recommended, not required.",
  },
  rightsReview: {
    status: "conditional", reviewedAt: "2026-12-29", evidence: ["https://creativecommons.org/publicdomain/zero/1.0/", "https://www.wikidata.org/wiki/Wikidata:Licensing"],
    reviewMethod: "Documented desk review of the cited terms; not a legal opinion.",
    scope: "biomes.json (the six biomes, their states and their names per locale) and states.json (each state's biomes) as distributed.",
    note: "A manual compilation of facts; the map itself is not redistributed.",
  },
  packageFiles: ["biomes.json", "states.json"],
});

await withStagedDirectory(directory, {
  async build(stage) {
    await writeFile(resolve(stage, "biomes.json"), `${JSON.stringify(biomeRecords)}\n`);
    await writeFile(resolve(stage, "states.json"), `${JSON.stringify(stateRecords)}\n`);
    await writeFile(resolve(stage, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`);
  },
  async validate(stage) {
    const read = async (file) => JSON.parse(await readFile(resolve(stage, file), "utf8"));
    const staged = await read("manifest.json");
    if (staged.contentSha256 !== sha256(JSON.stringify(await read("states.json"))) || staged.biomesSha256 !== sha256(JSON.stringify(await read("biomes.json")))) throw new Error("Staged biomes and manifest are inconsistent.");
  },
});
console.log(`Brazilian biomes: ${biomeRecords.length} biomes in ${stateRecords.length} states, names in ${manifest.counts.nameLocales} locales (dataset ${manifest.datasetVersion}).`);
