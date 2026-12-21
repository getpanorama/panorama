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
// One year of daily closing bulletins. The service filters to closings; a full page would mean rows were cut off.
const historyDays = 365;
const pageSize = 2000;
const end = new Date();
const start = new Date(end); start.setDate(start.getDate() - historyDays);
const format = (date) => `${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}-${date.getFullYear()}`;
const history = [];
const sourceResponses = {};
for (const currency of ptaxCurrencies) {
  const url = new URL("https://olinda.bcb.gov.br/olinda/servico/PTAX/versao/v1/odata/CotacaoMoedaPeriodo(moeda=@moeda,dataInicial=@dataInicial,dataFinalCotacao=@dataFinalCotacao)");
  url.search = new URLSearchParams({ "@moeda": `'${currency}'`, "@dataInicial": `'${format(start)}'`, "@dataFinalCotacao": `'${format(end)}'`, "$filter": "tipoBoletim eq 'Fechamento'", "$top": String(pageSize), "$format": "json" }).toString().replaceAll("+", "%20"); // OData needs %20 for spaces
  const bytes = (await fetchSource(url, { headers: { Accept: "application/json" } })).bytes.toString("utf8");
  sourceResponses[currency] = { url: url.toString(), sha256: createHash("sha256").update(bytes).digest("hex") };
  const rows = JSON.parse(bytes).value;
  if (!Array.isArray(rows)) throw new Error(`BCB PTAX ${currency}: response has no list of bulletins`);
  if (rows.length >= pageSize) throw new Error(`BCB PTAX ${currency}: ${rows.length} bulletins fill the page; the history may be cut off`);
  const days = new Set();
  for (const row of rows.filter((item) => item.tipoBoletim === "Fechamento")) {
    if (![row.cotacaoCompra, row.cotacaoVenda].every((rate) => Number.isFinite(rate) && rate > 0) || row.cotacaoCompra > row.cotacaoVenda) {
      throw new Error(`BCB PTAX ${currency}: closing bulletin without positive rates or with buy above sell`);
    }
    const referenceDate = row.dataHoraCotacao.slice(0, 10);
    if (days.has(referenceDate)) throw new Error(`BCB PTAX ${currency}: two closing bulletins on ${referenceDate}`);
    days.add(referenceDate);
    history.push({
      baseCurrency: currency, quoteCurrency: "BRL", referenceDate,
      rateBuy: row.cotacaoCompra, rateSell: row.cotacaoVenda,
      observationAt: row.dataHoraCotacao, bulletinType: row.tipoBoletim,
    });
  }
}
history.sort((a, b) => a.baseCurrency.localeCompare(b.baseCurrency) || a.referenceDate.localeCompare(b.referenceDate));
// The latest closing of each currency, as before: getCurrencyQuotes keeps returning one quote per currency.
const observations = [];
for (const row of history) {
  const last = observations.at(-1);
  if (last?.baseCurrency === row.baseCurrency) observations[observations.length - 1] = row;
  else observations.push(row);
}
const lostCurrencies = oldObservations.map((row) => row.baseCurrency)
  .filter((code) => ptaxCurrencies.includes(code) && !observations.some((row) => row.baseCurrency === code));
if (lostCurrencies.length) {
  throw new Error(`BCB PTAX returned no closing bulletin for ${lostCurrencies.join(", ")}, present in the current snapshot; the snapshot was not changed.`);
}
observations.sort((a, b) => a.baseCurrency.localeCompare(b.baseCurrency));
const importedAt = new Date().toISOString();
const sha256 = (value) => createHash("sha256").update(JSON.stringify(value)).digest("hex");
// contentSha256 stays the hash of the records the API and CLI return; the version follows both files, like global-countries.
const contentSha256 = sha256(observations);
const historySha256 = sha256(history);
const versionHash = sha256({ contentSha256, historySha256 });
const oldVersionManifest = oldManifest ? { ...oldManifest, contentSha256: oldManifest.versionHash ?? oldManifest.contentSha256 } : null;
const manifest = withDistributionMetadata(oldManifest, {
  id: "bcb-ptax", name: "Banco Central do Brasil PTAX: daily closing rates over the last year",
  datasetVersion: nextDatasetVersion(oldVersionManifest, versionHash), createdAt: oldManifest?.createdAt ?? importedAt, importedAt,
  sourceUpdatedAt: null,
  referencePeriod: history.length ? { from: history.reduce((a, row) => a < row.referenceDate ? a : row.referenceDate, history[0].referenceDate), to: history.reduce((a, row) => a > row.referenceDate ? a : row.referenceDate, history[0].referenceDate) } : null,
  sources: [{ name: "Banco Central do Brasil, PTAX", url: "https://dadosabertos.bcb.gov.br/pt_BR/dataset/taxas-de-cambio-todos-os-boletins-diarios",
    datasetUrl: "https://olinda.bcb.gov.br/olinda/servico/PTAX/versao/v1/odata/CotacaoMoedaPeriodo", license: "Open Database License (ODbL)",
    licenseUrl: "https://opendatacommons.org/licenses/odbl/1-0/", attribution: "Banco Central do Brasil — PTAX", responses: sourceResponses }],
  transformations: [`For each configured foreign currency, kept every PTAX bulletin of type Fechamento in the ${historyDays}-day retrieval window (history.json), one per day; retained buy and sell rates separately.`, "observations.json holds the latest closing of each currency, taken from the history."],
  limitations: ["Reference rates are not a retail exchange offer and do not guarantee a transaction price.", coverageLimitation(observations, ptaxCurrencies), `The history covers the ${historyDays} days before the import; consult the source for older bulletins.`],
  queriedCurrencies: ptaxCurrencies,
  counts: { currencies: observations.length, observations: observations.length, history: history.length },
  contentSha256,
  historySha256,
  versionHash,
});
await withStagedDirectory(directory, {
  build: async (stage) => {
    await writeFile(resolve(stage, "observations.json"), `${JSON.stringify(observations)}\n`);
    await writeFile(resolve(stage, "history.json"), `${JSON.stringify(history)}\n`);
    await writeFile(resolve(stage, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`);
  },
  validate: async (stage) => {
    const stagedRows = JSON.parse(await readFile(resolve(stage, "observations.json"), "utf8"));
    const stagedHistory = JSON.parse(await readFile(resolve(stage, "history.json"), "utf8"));
    const stagedManifest = JSON.parse(await readFile(resolve(stage, "manifest.json"), "utf8"));
    if (!Array.isArray(stagedRows) || stagedRows.length === 0 || stagedManifest.contentSha256 !== sha256(stagedRows) || stagedManifest.historySha256 !== sha256(stagedHistory)
      || stagedManifest.counts.observations !== stagedRows.length || stagedManifest.counts.history !== stagedHistory.length) {
      throw new Error("Staged PTAX snapshot and manifest are inconsistent.");
    }
  },
});
console.log(`Imported ${history.length} BCB PTAX closing rates to BRL for ${observations.length} currencies.`);
