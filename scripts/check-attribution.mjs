// SPDX-License-Identifier: Apache-2.0
// Every published dataset must be credited where its users will look: DATA-LICENSES.md, NOTICE, and the sources of its
// manifest. A dataset with no entry below is refused, so adding a dataset means writing its attribution here first.
import { access, readdir, readFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

/** What each dataset's documents must say: its sources, its licence, and the conditions that matter most. */
export const requiredCredits = {
  "global-countries": {
    licenses: ["Natural Earth", "GeoNames", "Twemoji", "CC BY 4.0", "Twitter, Inc. and other contributors", "Unicode CLDR", "Unicode License v3", "Wikidata"],
    notice: ["Natural Earth", "GeoNames", "Twemoji", "CC BY 4.0", "Twitter, Inc. and other contributors", "Unicode CLDR", "Unicode License v3", "Wikidata"],
  },
  "global-cities": { licenses: ["GeoNames", "CC BY 4.0", "Wikidata", "Natural Earth"], notice: ["GeoNames", "CC BY 4.0", "Wikidata", "Natural Earth"] },
  "bcb-ptax": { licenses: ["ODbL", "Banco Central do Brasil"], notice: ["ODbL", "Banco Central do Brasil", "share-alike"] },
  "eurostat-nuts3-population": { licenses: ["Eurostat", "EFTA", "attribution"], notice: ["Eurostat", "EFTA"] },
  "weekly-trends": { licenses: ["Wikimedia", "CC0", "GDELT", "gdeltproject.org"], notice: ["Wikimedia", "GDELT", "gdeltproject.org"] },
  "br-area-codes": { licenses: ["Anatel"], notice: ["Anatel"] },
  "br-biomes": { licenses: ["CC0", "Wikidata", "manually compiled"], notice: ["CC0", "Wikidata"] },
};

async function datasetManifests(root) {
  const manifests = [];
  const domains = await readdir(join(root, "datasets"), { withFileTypes: true });
  for (const domain of domains.filter((entry) => entry.isDirectory())) {
    for (const dataset of await readdir(join(root, "datasets", domain.name), { withFileTypes: true })) {
      const path = join(root, "datasets", domain.name, dataset.name, "manifest.json");
      if (dataset.isDirectory() && await access(path).then(() => true, () => false)) manifests.push(JSON.parse(await readFile(path, "utf8")));
    }
  }
  return manifests;
}

/**
 * Problems with the attribution of the datasets in the tree at `root`. A dataset with no entry is refused, except with
 * `unlisted: "ignore"`, which the private checkout uses because it also holds datasets that are never published.
 */
export async function attributionProblems(root, { unlisted = "refuse" } = {}) {
  const problems = [];
  const [licenses, notice] = await Promise.all([readFile(join(root, "DATA-LICENSES.md"), "utf8"), readFile(join(root, "NOTICE"), "utf8")]);
  const generated = await readFile(join(root, "dist-public/downloads/LICENCAS.md"), "utf8").catch(() => undefined);
  for (const manifest of await datasetManifests(root)) {
    const credits = requiredCredits[manifest.id];
    if (!credits && unlisted === "ignore") continue;
    if (!credits) { problems.push(`${manifest.id}: no attribution requirements are defined for this dataset`); continue; }
    if (!licenses.includes(`\`${manifest.id}\``)) problems.push(`${manifest.id}: not named in DATA-LICENSES.md`);
    if (!notice.includes(manifest.id)) problems.push(`${manifest.id}: not named in NOTICE`);
    for (const text of credits.licenses) if (!licenses.includes(text)) problems.push(`${manifest.id}: DATA-LICENSES.md does not say "${text}"`);
    for (const text of credits.notice) if (!notice.includes(text)) problems.push(`${manifest.id}: NOTICE does not say "${text}"`);
    const sources = (manifest.sources ?? [manifest.source]).filter(Boolean);
    if (!sources.length) problems.push(`${manifest.id}: the manifest lists no source`);
    for (const source of sources) {
      if (!source.attribution?.trim()) problems.push(`${manifest.id}: source ${source.name ?? source.id} has no attribution in the manifest`);
    }
    if (generated !== undefined && credits.csv !== false && !generated.includes(manifest.id)) problems.push(`${manifest.id}: not named in the generated downloads/LICENCAS.md`);
  }
  return problems;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = resolve(process.argv[2] ?? resolve(dirname(fileURLToPath(import.meta.url)), ".."));
  const problems = await attributionProblems(root);
  if (problems.length) {
    console.error(`Attribution check failed:\n${problems.map((line) => `  ${line}`).join("\n")}`);
    process.exitCode = 1;
  } else {
    console.log("Every dataset is credited in DATA-LICENSES.md, NOTICE and its manifest.");
  }
}
