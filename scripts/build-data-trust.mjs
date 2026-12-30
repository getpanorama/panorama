// SPDX-License-Identifier: Apache-2.0
// Writes docs/data-trust.md from the public catalog, so the page can never disagree with the data that ships. With
// --check, only compares. Needs the public build (dist-public).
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
  "weekly-trends": ["@getpanorama/data/trends", "wikipediaTrends"],
  "br-area-codes": ["@getpanorama/data/brazil/area-codes", "areaCodes"],
  "br-biomes": ["@getpanorama/data/brazil/biomes", "stateBiomes"],
};

const t = {
  title: "Data transparency",
  intro: `This page is generated from the manifests of the datasets the package ships, by \`scripts/build-data-trust.mjs\`, and a test checks that it matches the data. Nothing here is estimated: every number comes from each dataset's manifest. These are snapshots of a date, not real-time data; check the import date before use. Where each source comes from and the terms for reusing it are in [DATA-LICENSES.md](../DATA-LICENSES.md).`,
  verifyTitle: "Check it yourself",
  verify: "Each dataset's `contentSha256` is the SHA-256 of the JSON of its main record set, in the order the package exports it (each section names that export; other files, such as the PTAX history, have their own hashes in the manifest). This snippet recomputes the PTAX hash; change the import to check another dataset (each section lists it).",
  checks: "Before every version, CI and the release gate run `npm run data:validate` (hashes, counts, keys, coordinates, dates, licenses and rights of every dataset) and the full test suite. The changes in each version are in the [changelog](../CHANGELOG.md).",
  dataset: "Dataset", version: "Dataset version", imported: "Imported on", period: "Reference period",
  notApplicable: "not applicable", records: "Records", rights: "Rights review", reviewed: "reviewed on",
  sources: "Sources", license: "license", hash: "Content SHA-256", recompute: "To recompute", import: "Import", from: "from",
  limitations: "Known limitations",
  statuses: { approved: "approved", conditional: "approved with conditions: attribution and each source's terms" },
  // CC0 sources ask for credit without requiring it (the manifest's redistribution.attribution is "recommended").
  conditionalRecommended: "approved with conditions: each source's terms; attribution recommended, not required",
};

const day = (value) => (value ? String(value).slice(0, 10) : null);

function page() {
  const lines = [`# ${t.title}`, "", t.intro, ""];
  lines.push(`## ${t.verifyTitle}`, "", t.verify, "", "```js",
    'import { createHash } from "node:crypto";',
    'import { getDataset } from "@getpanorama/data";',
    'import { currencyQuotes } from "@getpanorama/data/economics/ptax";',
    "",
    'const hash = createHash("sha256").update(JSON.stringify(currencyQuotes)).digest("hex");',
    'console.log(hash === getDataset("bcb-ptax")?.contentSha256); // true',
    "```", "", t.checks, "");
  for (const { id } of listDatasets()) {
    const dataset = getDataset(id);
    const [specifier, exportName] = hashedRecords[id] ?? [];
    if (!specifier) throw new Error(`${id}: no hashed records declared in scripts/build-data-trust.mjs`);
    const period = !dataset.referencePeriod ? t.notApplicable : dataset.referencePeriod.from === dataset.referencePeriod.to ? dataset.referencePeriod.from : `${dataset.referencePeriod.from} – ${dataset.referencePeriod.to}`;
    const records = Object.entries(dataset.counts).map(([name, value]) => `\`${name}\` ${value.toLocaleString("en-US")}`).join(", ");
    const status = dataset.rightsReview?.status === "conditional" && dataset.attribution === "recommended"
      ? t.conditionalRecommended : t.statuses[dataset.rightsReview?.status] ?? dataset.rightsReview?.status;
    const reviewedAt = dataset.rightsReview?.reviewedAt ? ` (${t.reviewed} ${dataset.rightsReview.reviewedAt})` : "";
    lines.push(`## ${dataset.name}`, "",
      `- **${t.dataset}:** \`${dataset.id}\``,
      `- **${t.version}:** ${dataset.version}`,
      `- **${t.imported}:** ${day(dataset.importedAt)}`,
      `- **${t.period}:** ${period}`,
      `- **${t.records}:** ${records}`,
      `- **${t.rights}:** ${status}${reviewedAt}`,
      `- **${t.import}:** \`${dataset.packageSubpath}\``,
      `- **${t.hash}:** \`${dataset.contentSha256}\``,
      `- **${t.recompute}:** \`${exportName}\` ${t.from} \`${specifier}\``,
      "", `**${t.sources}**`, "");
    for (const source of dataset.sources) {
      const license = source.licenseUrl ? `[${source.license}](${source.licenseUrl})` : source.license;
      lines.push(`- [${source.name}](${source.url}): ${t.license} ${license}.`);
    }
    lines.push("", `**${t.limitations}**`, "", ...dataset.limitations.map((item) => `- ${item}`), "");
  }
  return `${lines.join("\n").trimEnd()}\n`;
}

const targets = { "docs/data-trust.md": page() };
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
console.log(check ? "The data transparency page matches the catalog." : "Data transparency page written.");
