// SPDX-License-Identifier: Apache-2.0
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { nextDatasetVersion } from "../shared/dataset-version.mjs";
import { withDistributionMetadata } from "../shared/distribution-metadata.mjs";
import { coverageLimitation, ptaxCurrencies } from "./ptax-coverage.mjs";
import { acquireTransactionalResourceLocks, recoverDirectoryFor, withStagedDirectory } from "../shared/transactional-directory.mjs";
import { fetchSource } from "../shared/fetch.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const directory = resolve(root, "datasets/economics/bcb-ptax");
const releaseLocks = await acquireTransactionalResourceLocks([directory]);
void releaseLocks;
await recoverDirectoryFor(directory);
const oldManifest = await readFile(resolve(directory, "manifest.json"), "utf8").then(JSON.parse).catch((error) => {
  if (error.code === "ENOENT") return null;
  throw error;
});
const oldObservations = oldManifest ? JSON.parse(await readFile(resolve(directory, "observations.json"), "utf8")) : [];
const end = new Date();
const start = new Date(end); start.setDate(start.getDate() - 45);
const format = (date) => `${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}-${date.getFullYear()}`;
const observations = [];
const sourceResponses = {};
for (const currency of ptaxCurrencies) {
  const url = new URL("https://olinda.bcb.gov.br/olinda/servico/PTAX/versao/v1/odata/CotacaoMoedaPeriodo(moeda=@moeda,dataInicial=@dataInicial,dataFinalCotacao=@dataFinalCotacao)");
  url.search = new URLSearchParams({ "@moeda": `'${currency}'`, "@dataInicial": `'${format(start)}'`, "@dataFinalCotacao": `'${format(end)}'`, "$top": "1000", "$format": "json" }).toString();
  const bytes = (await fetchSource(url, { headers: { Accept: "application/json" } })).bytes.toString("utf8");
  sourceResponses[currency] = { url: url.toString(), sha256: createHash("sha256").update(bytes).digest("hex") };
  const rows = JSON.parse(bytes).value;
  if (!Array.isArray(rows)) throw new Error(`BCB PTAX ${currency}: response has no list of bulletins`);
  const closing = rows.filter((row) => row.tipoBoletim === "Fechamento").sort((a, b) => b.dataHoraCotacao.localeCompare(a.dataHoraCotacao))[0];
  if (!closing) continue;
  if (![closing.cotacaoCompra, closing.cotacaoVenda].every((rate) => Number.isFinite(rate) && rate > 0) || closing.cotacaoCompra > closing.cotacaoVenda) {
    throw new Error(`BCB PTAX ${currency}: closing bulletin without positive rates or with buy above sell`);
  }
  observations.push({
    baseCurrency: currency, quoteCurrency: "BRL", referenceDate: closing.dataHoraCotacao.slice(0, 10),
    rateBuy: closing.cotacaoCompra, rateSell: closing.cotacaoVenda,
    observationAt: closing.dataHoraCotacao, bulletinType: closing.tipoBoletim,
  });
}
const lostCurrencies = oldObservations.map((row) => row.baseCurrency)
  .filter((code) => ptaxCurrencies.includes(code) && !observations.some((row) => row.baseCurrency === code));
if (lostCurrencies.length) {
  throw new Error(`BCB PTAX returned no closing bulletin for ${lostCurrencies.join(", ")}, present in the current snapshot; the snapshot was not changed.`);
}
observations.sort((a, b) => a.baseCurrency.localeCompare(b.baseCurrency));
const importedAt = new Date().toISOString();
const contentSha256 = createHash("sha256").update(JSON.stringify(observations)).digest("hex");
const manifest = withDistributionMetadata(oldManifest, {
  id: "bcb-ptax", name: "Banco Central do Brasil PTAX: latest available daily closing rates",
  datasetVersion: nextDatasetVersion(oldManifest, contentSha256), createdAt: oldManifest?.createdAt ?? importedAt, importedAt,
  sourceUpdatedAt: null,
  referencePeriod: observations.length ? { from: observations.reduce((a, row) => a < row.referenceDate ? a : row.referenceDate, observations[0].referenceDate), to: observations.reduce((a, row) => a > row.referenceDate ? a : row.referenceDate, observations[0].referenceDate) } : null,
  sources: [{ name: "Banco Central do Brasil, PTAX", url: "https://dadosabertos.bcb.gov.br/pt_BR/dataset/taxas-de-cambio-todos-os-boletins-diarios",
    datasetUrl: "https://olinda.bcb.gov.br/olinda/servico/PTAX/versao/v1/odata/CotacaoMoedaPeriodo", license: "Open Database License (ODbL)",
    licenseUrl: "https://opendatacommons.org/licenses/odbl/1-0/", attribution: "Banco Central do Brasil — PTAX", responses: sourceResponses }],
  transformations: ["For each configured foreign currency, selected the latest PTAX bulletin of type Fechamento in the 45-day retrieval window; retained buy and sell rates separately."],
  limitations: ["Reference rates are not a retail exchange offer and do not guarantee a transaction price.", coverageLimitation(observations, ptaxCurrencies), "The snapshot is a point-in-time latest-rate view; consult the source for the full historical series."],
  queriedCurrencies: ptaxCurrencies,
  counts: { currencies: observations.length, observations: observations.length },
  contentSha256,
});
await withStagedDirectory(directory, {
  build: async (stage) => {
    await writeFile(resolve(stage, "observations.json"), `${JSON.stringify(observations)}\n`);
    await writeFile(resolve(stage, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`);
  },
  validate: async (stage) => {
    const stagedRows = JSON.parse(await readFile(resolve(stage, "observations.json"), "utf8"));
    const stagedManifest = JSON.parse(await readFile(resolve(stage, "manifest.json"), "utf8"));
    if (!Array.isArray(stagedRows) || stagedRows.length === 0 || stagedManifest.contentSha256 !== createHash("sha256").update(JSON.stringify(stagedRows)).digest("hex") || stagedManifest.counts.observations !== stagedRows.length) {
      throw new Error("Staged PTAX snapshot and manifest are inconsistent.");
    }
  },
});
console.log(`Imported ${observations.length} latest BCB PTAX closing rates to BRL.`);
