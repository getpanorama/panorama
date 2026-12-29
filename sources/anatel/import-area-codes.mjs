// SPDX-License-Identifier: Apache-2.0
// Brazilian area codes (DDD, "códigos nacionais") and the states each one covers, from Anatel's open data file that
// assigns every municipality to its code. Only the code-to-state relation and the municipality counts are kept: the
// source's municipality codes (IBGE) are not redistributed. Run it with `npm run data:update:area-codes`.
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { nextDatasetVersion } from "../shared/dataset-version.mjs";
import { withDistributionMetadata } from "../shared/distribution-metadata.mjs";
import { acquireTransactionalResourceLocks, recoverDirectoryFor, withStagedDirectory } from "../shared/transactional-directory.mjs";
import { assertNotShrunk, fetchSource } from "../shared/fetch.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const directory = resolve(root, "datasets/geography/br-area-codes");
const releaseLocks = await acquireTransactionalResourceLocks([directory]);
void releaseLocks;
await recoverDirectoryFor(directory);
const oldManifest = await readFile(resolve(directory, "manifest.json"), "utf8").then(JSON.parse).catch((error) => {
  if (error.code === "ENOENT") return null;
  throw error;
});
const sha256 = (value) => createHash("sha256").update(value).digest("hex");
const sourceUrl = "https://www.anatel.gov.br/dadosabertos/PDA/Codigo_Nacional/PGCN.csv";

const countries = JSON.parse(await readFile(resolve(root, "datasets/geography/global-countries/countries.json"), "utf8"));
const brazil = countries.find((country) => country.codes.iso2 === "BR");
const divisions = JSON.parse(await readFile(resolve(root, "datasets/geography/global-cities/divisions.json"), "utf8"));
const stateByIso = new Map(divisions.filter((division) => division.countryCode === "BR" && division.isoCode).map((division) => [division.isoCode, division]));

const response = await fetchSource(sourceUrl, { headers: { "user-agent": "PanoramaDataImporter/1.0 (https://github.com/getpanorama/panorama)" } });
// The file is Latin-1 with a header whose accents and case vary between releases; compare it without them.
const text = new TextDecoder("latin1").decode(response.bytes);
const [header, ...lines] = text.split(/\r?\n/).filter((line) => line.trim());
const plain = (value) => value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();
const expected = ["codigo ibge", "uf", "municipio", "codigo_nacional"];
if (JSON.stringify(header.split(";").map(plain)) !== JSON.stringify(expected)) throw new Error(`Anatel changed the columns of PGCN.csv: ${header}`);

const byCode = new Map();
const municipalitiesByState = new Map();
let municipalities = 0;
for (const line of lines) {
  const [municipalityCode, uf, , areaCode] = line.split(";").map((field) => field.trim());
  if (!/^\d{7}$/.test(municipalityCode) || !/^[A-Z]{2}$/.test(uf) || !/^[1-9][1-9]$/.test(areaCode)) throw new Error(`Unexpected row in PGCN.csv: ${line}`);
  const state = stateByIso.get(`BR-${uf}`);
  if (!state) throw new Error(`PGCN.csv names a state Panorama does not know: ${uf}`);
  const states = byCode.get(areaCode) ?? new Map();
  states.set(state.isoCode, (states.get(state.isoCode) ?? 0) + 1);
  byCode.set(areaCode, states);
  municipalitiesByState.set(state.isoCode, (municipalitiesByState.get(state.isoCode) ?? 0) + 1);
  municipalities += 1;
}
if (byCode.size < 60 || municipalities < 5000) throw new Error(`PGCN.csv looks incomplete: ${byCode.size} area codes, ${municipalities} municipalities.`);
assertNotShrunk("Anatel area codes", oldManifest?.counts.areaCodes ?? 0, byCode.size, 0.95);

const areaCodes = [...byCode].sort(([a], [b]) => Number(a) - Number(b)).map(([areaCode, states]) => ({
  areaCode,
  countryId: brazil.id,
  countryCode: "BR",
  // Most codes stay inside one state; a few cover municipalities on both sides of a border (61: DF and GO). The code's
  // main state comes first: the one with the largest share of its own municipalities in it (all of DF, 12 of GO's 246).
  states: [...states].sort((a, b) => b[1] / municipalitiesByState.get(b[0]) - a[1] / municipalitiesByState.get(a[0]) || b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).map(([isoCode, count]) => {
    const state = stateByIso.get(isoCode);
    return { isoCode, divisionCode: state.code, name: state.name, municipalities: count };
  }),
  municipalities: [...states.values()].reduce((sum, count) => sum + count, 0),
}));

const contentSha256 = sha256(JSON.stringify(areaCodes));
const lastModified = response.headers?.get?.("last-modified");
const manifest = withDistributionMetadata(oldManifest, {
  id: "br-area-codes",
  name: "Brazilian area codes (DDD) and the states they cover",
  datasetVersion: nextDatasetVersion(oldManifest, contentSha256),
  createdAt: oldManifest?.createdAt ?? new Date().toISOString(),
  importedAt: new Date().toISOString(),
  sourceUpdatedAt: lastModified ? new Date(lastModified).toISOString() : null,
  sources: [{
    name: "Anatel", url: "https://www.gov.br/anatel/pt-br/dados/dados-abertos", datasetUrl: sourceUrl,
    license: "Open data: free use with credit to the source (Anatel open data plan)",
    licenseUrl: "https://www.gov.br/anatel/pt-br/assuntos/noticias/anatel-aprova-novo-plano-de-dados-abertos",
    termsUrl: "https://dados.gov.br/dados/conjuntos-dados/codigos-nacionais-cn",
    attribution: "Area codes from Anatel (Agência Nacional de Telecomunicações), Códigos Nacionais open data.",
  }],
  sourceResponses: { [sourceUrl]: { sha256: sha256(response.bytes), bytes: response.bytes.length, lastModified: lastModified ?? null } },
  transformations: [
    "PGCN.csv (Latin-1) assigns each municipality to a national code (DDD). Rows are grouped by code and state; each state keeps how many of the code's municipalities it holds.",
    "A code's states are ordered by the share of each state's own municipalities the code covers, largest first, then by municipality count and ISO code: 61 lists Distrito Federal (its only municipality) before Goiás (12 of 246).",
    "States are linked by ISO 3166-2 code (BR- plus the source's UF) to the divisions of global-cities, which give divisionCode and the name.",
    "The source's municipality codes and names are not kept.",
  ],
  limitations: [
    "Anatel's file is dated by its last-modified header (sourceUpdatedAt); municipalities created after it are not counted. The area codes themselves rarely change.",
    "The file lists a few municipalities fewer than the current official count (some in Mato Grosso, Mato Grosso do Sul and Piauí), so municipality counts per state can be slightly low; which states each code covers is not affected.",
    "municipalities counts municipalities per code, not phone numbers or population.",
    "A code that covers more than one state lists every state, its main state first: the one with the largest share of its own municipalities in the code, not necessarily the one with most municipalities there.",
  ],
  counts: { areaCodes: areaCodes.length, states: new Set(areaCodes.flatMap((row) => row.states.map((state) => state.isoCode))).size, municipalities },
  contentSha256,
  // First import only; later imports keep the reviewed values (withDistributionMetadata).
  redistribution: {
    status: "confirmed-with-conditions", localUse: "allowed", sourceAccess: "public-no-auth", redistributeOriginal: "allowed-with-conditions", redistributeAdapted: "allowed-with-conditions",
    commercialUse: "allowed-with-conditions", attribution: "required", shareAlike: "not-required", fieldRestrictions: [], termsUrl: "https://www.gov.br/anatel/pt-br/assuntos/noticias/anatel-aprova-novo-plano-de-dados-abertos",
    assessmentNote: "Anatel publishes its open data under an open licence that allows free use, limited to crediting the source. Only the code-to-state relation and counts are redistributed.",
  },
  rightsReview: {
    status: "conditional", reviewedAt: "2026-12-23", evidence: ["https://www.gov.br/anatel/pt-br/assuntos/noticias/anatel-aprova-novo-plano-de-dados-abertos", "https://dados.gov.br/dados/conjuntos-dados/codigos-nacionais-cn"],
    reviewMethod: "Documented desk review of the cited source terms; not a legal opinion.",
    scope: "area-codes.json (area code to state relation and municipality counts) as distributed.",
    note: "Credit Anatel as the source.",
  },
  packageFiles: ["area-codes.json"],
});

await withStagedDirectory(directory, {
  async build(stage) {
    await writeFile(resolve(stage, "area-codes.json"), `${JSON.stringify(areaCodes)}\n`);
    await writeFile(resolve(stage, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`);
  },
  async validate(stage) {
    const staged = JSON.parse(await readFile(resolve(stage, "manifest.json"), "utf8"));
    if (staged.contentSha256 !== sha256(JSON.stringify(JSON.parse(await readFile(resolve(stage, "area-codes.json"), "utf8"))))) throw new Error("Staged area codes and manifest are inconsistent.");
  },
});
console.log(`Brazilian area codes: ${areaCodes.length} codes in ${manifest.counts.states} states, ${municipalities} municipalities (dataset ${manifest.datasetVersion}).`);
