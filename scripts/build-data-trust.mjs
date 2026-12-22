// SPDX-License-Identifier: Apache-2.0
// Writes docs/data-trust.md (Portuguese) and docs/data-trust.en.md (English) from the public catalog, so the page
// can never disagree with the data that ships. With --check, only compares. Needs the public build (dist-public).
import { readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const check = process.argv.includes("--check");
const { listDatasets, getDataset } = await import(pathToFileURL(resolve(root, "dist-public/src/public.js")));

// The records each contentSha256 covers, as the package exports them.
const hashedRecords = {
  "global-countries": ["@getpanorama/data/global/countries", "countries"],
  "global-cities": ["@getpanorama/data/global/cities", "cities"],
  "bcb-ptax": ["@getpanorama/data/economics/ptax", "currencyQuotes"],
  "eurostat-nuts3-population": ["@getpanorama/data/europe", "europeanRegionalPopulation"],
};

const text = {
  pt: {
    title: "Transparência dos dados",
    switcher: "**Português** · [English](data-trust.en.md)",
    intro: `Esta página é gerada a partir dos manifestos dos conjuntos que vão no pacote, por \`scripts/build-data-trust.mjs\`, e um teste confere que ela não diverge dos dados. Nada aqui é estimado: cada número vem do manifesto de cada conjunto. São fotografias de uma data, não dados em tempo real; confira a data de importação antes de usar.`,
    verifyTitle: "Confira você mesmo",
    verify: "O `contentSha256` de cada conjunto é o SHA-256 do JSON dos registros, na ordem em que o pacote os exporta. Este trecho recalcula o hash do PTAX; troque o import para conferir outro conjunto (a lista está em cada seção).",
    checks: "Antes de cada versão, o CI e o release gate rodam `npm run data:validate` (hashes, contagens, chaves, coordenadas, datas, licenças e direitos de cada conjunto) e mais de 240 testes. O histórico de mudanças de cada versão está no [changelog](../CHANGELOG.md).",
    dataset: "Conjunto", version: "Versão do conjunto", imported: "Importado em", period: "Período de referência",
    notApplicable: "não aplicável", records: "Registros", rights: "Revisão de direitos", reviewed: "revisado em",
    sources: "Fontes", licence: "licença", hash: "SHA-256 do conteúdo", recompute: "Para recalcular", import: "Import", from: "de",
    limitations: "Limitações conhecidas", limitationsNote: "Texto do manifesto, em inglês.",
    statuses: { approved: "aprovado", conditional: "aprovado com condições: atribuição e termos de cada fonte" },
  },
  en: {
    title: "Data transparency",
    switcher: "[Português](data-trust.md) · **English**",
    intro: `This page is generated from the manifests of the datasets the package ships, by \`scripts/build-data-trust.mjs\`, and a test checks that it matches the data. Nothing here is estimated: every number comes from each dataset's manifest. These are snapshots of a date, not real-time data; check the import date before use.`,
    verifyTitle: "Check it yourself",
    verify: "Each dataset's `contentSha256` is the SHA-256 of the JSON of its records, in the order the package exports them. This snippet recomputes the PTAX hash; change the import to check another dataset (each section lists it).",
    checks: "Before every version, CI and the release gate run `npm run data:validate` (hashes, counts, keys, coordinates, dates, licences and rights of every dataset) and more than 240 tests. The changes in each version are in the [changelog](../CHANGELOG.md).",
    dataset: "Dataset", version: "Dataset version", imported: "Imported on", period: "Reference period",
    notApplicable: "not applicable", records: "Records", rights: "Rights review", reviewed: "reviewed on",
    sources: "Sources", licence: "licence", hash: "Content SHA-256", recompute: "To recompute", import: "Import", from: "from",
    limitations: "Known limitations", limitationsNote: "",
    statuses: { approved: "approved", conditional: "approved with conditions: attribution and each source's terms" },
  },
};

const day = (value) => (value ? String(value).slice(0, 10) : null);

function page(language) {
  const t = text[language];
  const lines = [`# ${t.title}`, "", t.switcher, "", t.intro, ""];
  lines.push(`## ${t.verifyTitle}`, "", t.verify, "", "```js",
    'import { createHash } from "node:crypto";',
    'import { getDataset } from "@getpanorama/data";',
    'import { currencyQuotes } from "@getpanorama/data/economics/ptax";',
    "",
    'const hash = createHash("sha256").update(JSON.stringify(currencyQuotes)).digest("hex");',
    'console.log(hash === getDataset("bcb-ptax").contentSha256); // true',
    "```", "", t.checks, "");
  for (const { id } of listDatasets()) {
    const dataset = getDataset(id);
    const [specifier, exportName] = hashedRecords[id] ?? [];
    if (!specifier) throw new Error(`${id}: no hashed records declared in scripts/build-data-trust.mjs`);
    const period = dataset.referencePeriod ? `${dataset.referencePeriod.from} – ${dataset.referencePeriod.to}` : t.notApplicable;
    const records = Object.entries(dataset.counts).map(([name, value]) => `\`${name}\` ${value.toLocaleString(language === "pt" ? "pt-BR" : "en-US")}`).join(", ");
    const status = t.statuses[dataset.rightsReview?.status] ?? dataset.rightsReview?.status;
    const reviewedAt = dataset.rightsReview?.reviewedAt ? ` (${t.reviewed} ${dataset.rightsReview.reviewedAt})` : "";
    lines.push(`## ${dataset.name}`, "",
      `| | |`, `|---|---|`,
      `| ${t.dataset} | \`${dataset.id}\` |`,
      `| ${t.version} | ${dataset.version} |`,
      `| ${t.imported} | ${day(dataset.importedAt)} |`,
      `| ${t.period} | ${period} |`,
      `| ${t.records} | ${records} |`,
      `| ${t.rights} | ${status}${reviewedAt} |`,
      `| ${t.import} | \`${dataset.packageSubpath}\` |`,
      `| ${t.hash} | \`${dataset.contentSha256}\` |`,
      `| ${t.recompute} | \`${exportName}\` ${t.from} \`${specifier}\` |`,
      "", `**${t.sources}**`, "");
    for (const source of dataset.sources) {
      const licence = source.licenseUrl ? `[${source.license}](${source.licenseUrl})` : source.license;
      lines.push(`- [${source.name}](${source.url}): ${t.licence} ${licence}.`);
    }
    lines.push("", `**${t.limitations}**${t.limitationsNote ? ` (${t.limitationsNote})` : ""}`, "", ...dataset.limitations.map((item) => `- ${item}`), "");
  }
  return `${lines.join("\n").trimEnd()}\n`;
}

const targets = { "docs/data-trust.md": page("pt"), "docs/data-trust.en.md": page("en") };
const stale = [];
for (const [path, content] of Object.entries(targets)) {
  const current = await readFile(resolve(root, path), "utf8").catch(() => null);
  if (current === content) continue;
  if (check) stale.push(path);
  else await writeFile(resolve(root, path), content);
}
if (stale.length) {
  console.error(`Out of date: ${stale.join(", ")}. Run node scripts/build-data-trust.mjs after the public build.`);
  process.exit(1);
}
console.log(check ? "Data transparency pages match the catalog." : "Data transparency pages written.");
