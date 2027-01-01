// SPDX-License-Identifier: Apache-2.0
import { access, cp, mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { acquireTransactionalResourceLocks } from "../sources/shared/transactional-directory.mjs";
import { buildPublicArtifacts } from "./public-build-transaction.mjs";
import { publicCountriesCsv } from "./public-countries-csv.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const output = resolve(root, "dist-public");
const releaseLocks = await acquireTransactionalResourceLocks([
  output,
  resolve(root, "datasets/geography/global-countries"),
  resolve(root, "datasets/geography/global-cities"),
  resolve(root, "datasets/economics/bcb-ptax"),
  resolve(root, "datasets/demography/eurostat-nuts3-population"),
  resolve(root, "datasets/trends/weekly-trends"),
  resolve(root, "datasets/geography/br-area-codes"),
  resolve(root, "datasets/geography/br-biomes"),
]);
void releaseLocks;
const marker = resolve(output, ".panorama-public-build");
try {
  await access(output);
  try { await access(marker); }
  catch { throw new Error("Refusing to replace dist-public without its generated-build marker."); }
} catch (error) {
  if (error?.code !== "ENOENT") throw error;
}

/** Attribution, license and change notice for each CSV, taken from the manifests so they cannot drift. */
async function downloadsNotice(stage) {
  const files = [
    ["paises-e-territorios.csv", "geography/global-countries"],
    ["lugares-povoados-do-mundo.csv", "geography/global-cities"],
    ["estados-e-provincias.csv", "geography/global-cities"],
    ["estados-e-provincias.csv (columns biomas, quantidade_de_biomas)", "geography/br-biomes"],
    ["cotacoes-ptax-banco-central.csv", "economics/bcb-ptax"],
    ["cotacoes-ptax-historico.csv", "economics/bcb-ptax"],
    ["populacao-regional-europeia.csv", "demography/eurostat-nuts3-population"],
    ["em-alta-na-wikipedia.csv", "trends/weekly-trends"],
    ["atencao-do-noticiario-por-pais.csv", "trends/weekly-trends"],
    ["ddd-por-estado.csv", "geography/br-area-codes"],
    ["ddd-por-estado-longo.csv", "geography/br-area-codes"],
  ];
  const sections = await Promise.all(files.map(async ([file, dataset]) => {
    const manifest = JSON.parse(await readFile(resolve(stage, "datasets", dataset, "manifest.json"), "utf8"));
    const sources = (manifest.sources ?? [manifest.source]).map((source) => [
      `- Source: ${source.attribution ?? source.name}`,
      `  - License: ${source.license}${source.licenseUrl ? ` — ${source.licenseUrl}` : ""}`,
      ...(source.datasetUrl ? [`  - Source data: ${source.datasetUrl}`] : []),
    ].join("\n"));
    const credit = creditLines[file.split(" ")[0]];
    return `## ${file}\n\nDataset \`${manifest.id}\` ${manifest.datasetVersion}, imported on ${manifest.importedAt}.\n\n${credit && !file.includes("(columns") ? `Credit line for a chart or article: "${credit}"\n\n` : ""}${sources.join("\n")}`;
  }));
  // The Unicode License requires its notice with the data or in associated documentation; the CSVs travel with this file.
  const usesCldr = await Promise.all([...new Set(files.map(([, dataset]) => dataset))].map(async (dataset) =>
    (JSON.parse(await readFile(resolve(stage, "datasets", dataset, "manifest.json"), "utf8")).sources ?? []).some((source) => source.name === "Unicode CLDR")));
  const unicodeNotice = usesCldr.some(Boolean)
    ? `\n\n## Unicode License v3 notice\n\nThe Portuguese country and language names in \`paises-e-territorios.csv\` come from Unicode CLDR. Copyright and permission notice:\n\n\`\`\`text\n${(await readFile(resolve(root, "LICENSES/Unicode-3.0.txt"), "utf8")).trimEnd()}\n\`\`\`\n`
    : "";
  return `# Licenses and attribution for the CSV files

The data belongs to the sources below and is not covered by the license of the Panorama code. These files are adaptations made by Panorama: record selection, normalization and renamed columns. No source endorses Panorama. Keep this notice when you redistribute them.

The PTAX database (\`cotacoes-ptax-banco-central.csv\`, \`cotacoes-ptax-historico.csv\` and \`datasets/economics/bcb-ptax/\`) is made available under the Open Database License (ODbL) 1.0, whose text is in \`LICENSES/ODbL-1.0.txt\`. These files are a derivative database: when you redistribute them, keep the attribution to Banco Central do Brasil and the license notice, and keep the derivative database under the ODbL (share-alike). The ODbL does not apply to the Panorama code, which is Apache-2.0.

${sections.join("\n\n")}
${unicodeNotice}`;
}

// A line to copy under a chart or article, in Portuguese like the files (the sources listed with each file say what
// each license requires; GDELT asks for its name and address).
const creditLines = {
  "paises-e-territorios.csv": "Fonte: GeoNames (CC BY 4.0), Natural Earth, Wikidata e Unicode CLDR, via Panorama.",
  "estados-e-provincias.csv": "Fonte: GeoNames (CC BY 4.0), Natural Earth e Wikidata, via Panorama.",
  "lugares-povoados-do-mundo.csv": "Fonte: GeoNames (CC BY 4.0), via Panorama.",
  "cotacoes-ptax-banco-central.csv": "Fonte: Banco Central do Brasil, PTAX (fechamento).",
  "cotacoes-ptax-historico.csv": "Fonte: Banco Central do Brasil, PTAX (fechamento).",
  "populacao-regional-europeia.csv": "Fonte: Eurostat, via Panorama.",
  "em-alta-na-wikipedia.csv": "Fonte: Wikimedia Foundation (visualizações de páginas), via Panorama.",
  "atencao-do-noticiario-por-pais.csv": "Fonte: GDELT Project (https://www.gdeltproject.org/), via Panorama.",
  "ddd-por-estado.csv": "Fonte: Anatel, Códigos Nacionais.",
  "ddd-por-estado-longo.csv": "Fonte: Anatel, Códigos Nacionais.",
};

async function restoreSnapshotBytes(base, directory = base) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) await restoreSnapshotBytes(base, path);
    else if (entry.name.endsWith(".json")) {
      const source = resolve(root, "datasets", relative(base, path));
      const original = await readFile(source, "utf8");
      if (JSON.stringify(JSON.parse(original)) !== JSON.stringify(JSON.parse(await readFile(path, "utf8")))) throw new Error(`${source}: compiled JSON differs from the snapshot`);
      await writeFile(path, original);
    }
  }
}

let geographyCount = 0;
await buildPublicArtifacts(output, {
  generateSchemas: async (stage) => {
  const schemaOutput = resolve(stage, "schemas");
  execFileSync(process.execPath, [resolve(root, "scripts/build-public-schemas.mjs"), schemaOutput], { cwd: root, stdio: "inherit" });
  },
  compile: async (stage) => {
  execFileSync(process.execPath, [resolve(root, "node_modules/typescript/bin/tsc"), "-p", "tsconfig.public.json", "--outDir", stage], { cwd: root, stdio: "inherit" });
  // tsc re-emits imported JSON with a space after every ":" and ",", about 8% more bytes. Ship the committed
  // snapshot files instead: the same values, byte for byte what the manifests describe.
  await restoreSnapshotBytes(resolve(stage, "datasets"));
  await cp(resolve(root, "src/global/country-records.json"), resolve(stage, "src/global/country-records.json"));
  },
  assemble: async (stage) => {
  await mkdir(resolve(stage, "downloads"), { recursive: true });

  for (const file of [
    "lugares-povoados-do-mundo.csv",
    "estados-e-provincias.csv",
    "cotacoes-ptax-banco-central.csv",
    "cotacoes-ptax-historico.csv",
    "populacao-regional-europeia.csv",
    "em-alta-na-wikipedia.csv",
    "atencao-do-noticiario-por-pais.csv",
    "ddd-por-estado.csv",
    "ddd-por-estado-longo.csv",
  ]) await cp(resolve(root, "downloads", file), resolve(stage, "downloads", file));

  const countries = JSON.parse(await readFile(resolve(stage, "datasets/geography/global-countries/countries.json"), "utf8"));
  geographyCount = countries.length;
  const countryFile = (path) => readFile(resolve(stage, "datasets/geography/global-countries", path), "utf8").then(JSON.parse);
  const countryFacts = { importedAt: (await countryFile("manifest.json")).importedAt, facts: await countryFile("facts.json"), names: await countryFile("fact-names/pt.json"), languageNames: await countryFile("language-names/pt.json"), languageNamesEnglish: await countryFile("language-names/en.json"), conventions: await countryFile("conventions.json") };
  await writeFile(resolve(stage, "downloads/paises-e-territorios.csv"), publicCountriesCsv(countries, await countryFile("currency-names/pt.json"), countryFacts), "utf8");
  await writeFile(resolve(stage, "downloads/LICENCAS.md"), await downloadsNotice(stage), "utf8");
  execFileSync(process.execPath, [resolve(root, "scripts/copy-flag-assets.mjs"), stage], { cwd: root, stdio: "inherit" });
  await writeFile(resolve(stage, ".panorama-public-build"), "Generated by scripts/build-public-package.mjs\n", "utf8");
  await cp(resolve(root, "scripts/panorama-public.mjs"), resolve(stage, "panorama.mjs"));
  await cp(resolve(root, "scripts/panorama-public-cli.mjs"), resolve(stage, "panorama-cli.mjs"));
  await cp(resolve(root, "scripts/panorama-public-mcp.mjs"), resolve(stage, "panorama-mcp.mjs"));
  },
  validate: async (stage) => {
  execFileSync(process.execPath, [resolve(root, "scripts/check-public-package-content.mjs"), stage], { cwd: root, stdio: "inherit" });
  execFileSync(process.execPath, [resolve(root, "scripts/check-package-datasets.mjs"), stage], { cwd: root, stdio: "inherit" });
  },
});
console.log(`Public package build ready: ${geographyCount} geography records and seven conditionally reviewed dataset manifests.`);
