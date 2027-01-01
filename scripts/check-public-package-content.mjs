// SPDX-License-Identifier: Apache-2.0
import { access, readdir, readFile, stat } from "node:fs/promises";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const output = resolve(root, process.argv[2] ?? "dist-public");
const allowedDatasets = new Set([
  "global-countries", "global-cities", "bcb-ptax", "eurostat-nuts3-population", "weekly-trends", "br-area-codes", "br-biomes",
]);
const expectedPackageFiles = new Set([
  "dist-public", "!dist-public/downloads", "!dist-public/.panorama-public-build", "README.md", "llms.txt", "docs/recipes.md", "NOTICE", "CITATION.cff", "DATA-LICENSES.md", "docs/agents.md",
  "docs/cli.md", "docs/public-api.md", "docs/data-trust.md", "docs/VERSIONING.md",
  "docs/examples/python/README.md", "docs/examples/python/query_countries.py", "docs/examples/python/list_cities.py", "docs/examples/python/ddd_lookup.py", "docs/examples/python/ptax_month.py", "docs/examples/typescript/query.ts",
  "CHANGELOG.md", "CONTRIBUTING.md", "SECURITY.md", "LICENSE", "LICENSES/ODbL-1.0.txt", "LICENSES/Unicode-3.0.txt", "GOVERNANCE.md",
]);
const problems = [];
async function findManifests(dir) {
  const entries = await readdir(dir, { withFileTypes: true });
  const nested = await Promise.all(entries.map(async (entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return findManifests(path);
    return entry.isFile() && entry.name === "manifest.json" ? [path] : [];
  }));
  return nested.flat();
}

const datasetRoot = resolve(output, "datasets");
const manifests = await findManifests(datasetRoot);
const manifestIds = new Set();
for (const path of manifests) {
  const manifest = JSON.parse(await readFile(path, "utf8"));
  if (!allowedDatasets.has(manifest.id)) problems.push(`unexpected dataset manifest: ${manifest.id}`);
  manifestIds.add(manifest.id);
  const datasetDirectory = dirname(path);
  const declaredFiles = manifest.packageFiles;
  if (!Array.isArray(declaredFiles) || declaredFiles.length === 0) problems.push(`${manifest.id}: missing packageFiles allowlist`);
  const packagedFiles = [];
  async function listDatasetFiles(dir) {
    for (const entry of await readdir(dir, { withFileTypes: true })) {
      const file = join(dir, entry.name);
      if (entry.isDirectory()) await listDatasetFiles(file);
      else if (entry.name !== "manifest.json") packagedFiles.push(relative(datasetDirectory, file).split(sep).join("/"));
    }
  }
  await listDatasetFiles(datasetDirectory);
  for (const file of packagedFiles) {
    const matches = (declaredFiles ?? []).some((pattern) => {
      if (pattern.includes("*")) {
        const [prefix, suffix] = pattern.split("*");
        const remainder = file.slice(prefix.length);
        return file.startsWith(prefix) && remainder.endsWith(suffix) && !remainder.slice(0, -suffix.length).includes("/");
      }
      return file === pattern;
    });
    if (!matches) problems.push(`${manifest.id}: file is not authorized by manifest packageFiles: ${file}`);
  }
  for (const pattern of declaredFiles ?? []) {
    if (!pattern.includes("*")) {
      try { await access(join(datasetDirectory, pattern)); }
      catch { problems.push(`${manifest.id}: declared package file is missing: ${pattern}`); }
    } else if (!packagedFiles.some((file) => {
      const [prefix, suffix] = pattern.split("*");
      return file.startsWith(prefix) && file.endsWith(suffix);
    })) {
      problems.push(`${manifest.id}: declared package file pattern matched no files: ${pattern}`);
    }
  }
}
for (const id of allowedDatasets) if (!manifestIds.has(id)) problems.push(`authorized candidate dataset missing: ${id}`);
const schemaCatalogPath = resolve(output, "schemas/catalog.json");
const schemaCatalog = JSON.parse(await readFile(schemaCatalogPath, "utf8"));
const schemaIds = new Set(schemaCatalog.resources.map((resource) => resource.name));
for (const id of allowedDatasets) if (!schemaIds.has(id)) problems.push(`public dataset schema missing: ${id}`);
for (const resource of schemaCatalog.resources) {
  if (!allowedDatasets.has(resource.name)) problems.push(`unexpected public schema resource: ${resource.name}`);
  for (const path of [resolve(output, "schemas", resource.schema), ...[resource.path].flat().map((part) => resolve(output, "schemas", part))]) {
    try { await access(path); }
    catch { problems.push(`${resource.name}: schema or data resource is missing: ${path}`); }
  }
  if (!Array.isArray(resource.primaryKey) || resource.primaryKey.length === 0 || !Array.isArray(resource.fields) || resource.fields.length === 0) {
    problems.push(`${resource.name}: incomplete field or primary-key descriptor`);
  }
}
for (const id of ["br-administrative-divisions", "world-bank-indicators", "crossref-literature"]) {
  if (manifestIds.has(id)) problems.push(`restricted dataset present in public build: ${id}`);
}
// Withheld until its redistribution terms are confirmed from the official source.
for (const id of ["ilostat-unemployment"]) {
  if (manifestIds.has(id)) problems.push(`withheld dataset present in public build: ${id}`);
}

const packageJson = JSON.parse(await readFile(resolve(root, "package.json"), "utf8"));
const actualPackageFiles = new Set(packageJson.files ?? []);
for (const file of expectedPackageFiles) if (!actualPackageFiles.has(file)) problems.push(`essential package file is not listed: ${file}`);
for (const file of actualPackageFiles) if (!expectedPackageFiles.has(file)) problems.push(`package files allowlist contains an unreviewed path: ${file}`);
for (const forbidden of ["dist", "datasets", "downloads", "sources", "tests", "experiments", "node_modules"]) {
  if (actualPackageFiles.has(forbidden)) problems.push(`package files allowlist must not include ${forbidden}`);
}

for (const exportInfo of Object.values(packageJson.exports ?? {})) {
  // A file export is a plain string: "./package.json" is always at the package root, and a "*" pattern needs its folder.
  const targets = typeof exportInfo === "string" ? (exportInfo === "./package.json" ? [] : [exportInfo.replace(/\*.*$/, "")]) : Object.values(exportInfo);
  for (const target of targets) {
    const targetPath = target.replace(/^\.\/dist-public\/?/, "");
    try { await access(resolve(output, targetPath)); }
    catch { problems.push(`package export target is missing: ${target}`); }
  }
}
// TypeScript's legacy "node" (node10) resolution ignores "exports" and reads "typesVersions": every module subpath needs
// the same declaration file there, and nothing else.
const typesFallback = packageJson.typesVersions?.["*"] ?? {};
const moduleSubpaths = Object.entries(packageJson.exports ?? {}).filter(([key, value]) => key !== "." && typeof value !== "string");
for (const [key, value] of moduleSubpaths) {
  const mapped = typesFallback[key.slice(2)];
  if (!Array.isArray(mapped) || mapped.length !== 1 || mapped[0] !== value.types) problems.push(`typesVersions must map ${key.slice(2)} to ${value.types} (found ${JSON.stringify(mapped)})`);
}
for (const key of Object.keys(typesFallback)) if (!moduleSubpaths.some(([subpath]) => subpath.slice(2) === key)) problems.push(`typesVersions maps ${key}, which is not a module export`);
if (Object.keys(packageJson.typesVersions ?? {}).some((range) => range !== "*")) problems.push("typesVersions must have a single \"*\" range");
// npm rewrites a "./"-prefixed bin target on publish and warns that it "was invalid and removed", so require its canonical form.
const binTarget = String(packageJson.bin?.panorama ?? "");
if (binTarget !== "dist-public/panorama.mjs") problems.push(`bin.panorama must be exactly "dist-public/panorama.mjs" (found ${JSON.stringify(binTarget)})`);
try {
  const executable = await readFile(resolve(output, binTarget.replace(/^dist-public\/?/, "")), "utf8");
  if (!executable.startsWith("#!/usr/bin/env node\n")) problems.push("CLI executable must start with the #!/usr/bin/env node shebang");
} catch { problems.push("CLI executable target is missing"); }

try { await access(resolve(output, "downloads/LICENCAS.md")); }
catch { problems.push("downloads are missing their licence and attribution notice"); }

const countryCsv = await readFile(resolve(output, "downloads/paises-e-territorios.csv"), "utf8");
const countryHeader = countryCsv.replace(/^\ufeff/, "").split(/\r?\n/, 1)[0].toLowerCase();
// The one population column allowed is Wikidata's, named for its source; any other would point to the World Bank snapshot.
const populationColumns = countryHeader.split(";").filter((column) => column.includes("populacao"));
if (populationColumns.some((column) => !["\"populacao_wikidata\"", "\"ano_da_populacao_wikidata\""].includes(column)) || countryHeader.includes("world bank") || countryHeader.includes("banco mundial")) {
  problems.push("country CSV export contains fields derived from the excluded World Bank snapshot");
}

// The spreadsheets are committed to the public repository too: GitHub warns at 50 MB and refuses a file over 100 MB.
for (const file of await readdir(resolve(output, "downloads"))) {
  const { size } = await stat(resolve(output, "downloads", file));
  if (size > 90e6) problems.push(`downloads/${file} is ${Math.round(size / 1e6)} MB; GitHub refuses files over 100 MB, so ship it only as a Release asset`);
  else if (size > 45e6) console.warn(`Warning: downloads/${file} is ${Math.round(size / 1e6)} MB and nears GitHub's 100 MB limit.`);
}
// These spreadsheets are copied, not built, so an import that forgets to regenerate them would ship old rows beside new JSON.
for (const [file, dataset, count] of [
  ["lugares-povoados-do-mundo.csv", "geography/global-cities", "places"],
  ["estados-e-provincias.csv", "geography/global-cities", "administrativeDivisions"],
  ["cotacoes-ptax-banco-central.csv", "economics/bcb-ptax", "observations"],
  ["cotacoes-ptax-historico.csv", "economics/bcb-ptax", "history"],
  ["populacao-regional-europeia.csv", "demography/eurostat-nuts3-population", "observations"],
  ["em-alta-na-wikipedia.csv", "trends/weekly-trends", "observations"],
  ["atencao-do-noticiario-por-pais.csv", "trends/weekly-trends", "newsCountries"],
  ["ddd-por-estado.csv", "geography/br-area-codes", "areaCodes"],
  ["ddd-por-estado-longo.csv", "geography/br-area-codes", "areaCodeStates"],
]) {
  const { counts, importedAt } = JSON.parse(await readFile(resolve(datasetRoot, dataset, "manifest.json"), "utf8"));
  const [header, ...rows] = (await readFile(resolve(output, "downloads", file), "utf8")).trimEnd().split("\r\n");
  // One row per code and state: counted from the records, which the manifest does not total.
  const expectedRows = count === "areaCodeStates"
    ? JSON.parse(await readFile(resolve(datasetRoot, dataset, "area-codes.json"), "utf8")).reduce((sum, row) => sum + row.states.length, 0)
    : counts[count];
  if (!header.endsWith('"snapshot_importado_em"')) problems.push(`${file}: the last column must be snapshot_importado_em`);
  else if (rows.length !== expectedRows || rows.some((row) => !row.endsWith(`"${importedAt}"`))) {
    problems.push(`${file} does not match the ${dataset} snapshot (${expectedRows} rows imported at ${importedAt}); regenerate the downloads`);
  }
}

if (problems.length) {
  console.error("Public package content check failed:");
  for (const problem of problems) console.error(`- ${problem}`);
  process.exitCode = 1;
} else {
  const files = [];
  async function list(dir) {
    for (const entry of await readdir(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) await list(path);
      else files.push(relative(output, path).split(sep).join("/"));
    }
  }
  await list(output);
  console.log(`Public package build contents valid: ${manifests.length} dataset manifests, ${files.length} files in dist-public; blocked datasets absent.`);
}
