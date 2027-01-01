// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { access, cp, readFile, readdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { createHash } from "node:crypto";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import test from "node:test";
import { runPublicCli } from "../scripts/panorama-public-cli.mjs";
import * as panorama from "@getpanorama/data";
import * as all from "@getpanorama/data/all";
import * as global from "@getpanorama/data/global";
import * as ptax from "@getpanorama/data/economics/ptax";
import * as cities from "@getpanorama/data/global/cities";
import * as europe from "@getpanorama/data/europe";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const output = resolve(root, "dist-public");

test("package public subpaths load local data and expose expected queries", () => {
  assert.deepEqual(Object.keys(panorama).sort(), ["getDataset", "getSchemaCatalog", "listDatasets"]);
  assert.equal(all.getCountry("BR")?.codes.iso3, "BRA");
  assert.ok(global.searchCountries("brasil").some((country) => country.codes.iso2 === "BR"));
  assert.deepEqual(["US", "usa", "DEU"].map((query) => global.searchCountries(query)[0]?.codes.iso2), ["US", "US", "DE"]);
  assert.ok(cities.getCitiesByCountry("BR").length > 0);
  assert.ok(ptax.getCurrencyQuotes("USD").length > 0);
  assert.ok(europe.getEuropeanRegionalPopulation("DE").length > 0);
});

test("public catalog contains only included datasets with conditional rights and evidence", () => {
  const datasets = panorama.listDatasets();
  const ids = datasets.map((dataset) => dataset.id).sort();
  assert.deepEqual(ids, ["bcb-ptax", "br-area-codes", "br-biomes", "eurostat-nuts3-population", "global-cities", "global-countries", "weekly-trends"]);
  assert.ok(datasets.every((dataset) => dataset.rightsReview.status === "conditional" && dataset.rightsReview.evidence.length > 0));
  assert.ok(datasets.every((dataset) => dataset.schema.path.startsWith("schemas/") && dataset.primaryKey.length > 0 && dataset.fields.length > 0));
});

test("public build has no IBGE or World Bank snapshots, and every export target exists", async () => {
  const manifests = [];
  async function walk(directory) {
    for (const entry of await readdir(directory, { withFileTypes: true })) {
      const path = join(directory, entry.name);
      if (entry.isDirectory()) await walk(path);
      else if (entry.name === "manifest.json") manifests.push(JSON.parse(await readFile(path, "utf8")));
    }
  }
  await walk(join(output, "datasets"));
  assert.equal(manifests.some((manifest) => ["br-administrative-divisions", "world-bank-indicators"].includes(manifest.id)), false);
  const packageJson = JSON.parse(await readFile(join(root, "package.json"), "utf8"));
  // File exports: flag images and package.json resolve to real files.
  await access(fileURLToPath(import.meta.resolve("@getpanorama/data/flags/br.svg")));
  await access(fileURLToPath(import.meta.resolve("@getpanorama/data/package.json")));
  for (const [subpath, entry] of Object.entries(packageJson.exports)) {
    if (typeof entry === "string") continue;
    assert.ok(entry.types, `${subpath}: missing TypeScript declaration target`);
    await access(resolve(root, entry.types));
    if (entry.import) await import(resolve(root, entry.import));
    assert.equal(entry.require, undefined, `${subpath}: package intentionally has no CommonJS export`);
  }
  for (const entry of Object.values(packageJson.exports)) {
    if (typeof entry === "string") continue;
    for (const target of Object.values(entry)) await access(resolve(root, target));
  }
  assert.throws(() => import.meta.resolve("@getpanorama/data/br"), { code: "ERR_PACKAGE_PATH_NOT_EXPORTED" });
  assert.throws(() => import.meta.resolve("@getpanorama/data/analytics"), { code: "ERR_PACKAGE_PATH_NOT_EXPORTED" });
});

test("public CSV files ship with a licence notice for every one of their sources", async () => {
  const notice = await readFile(resolve(output, "downloads/LICENCAS.md"), "utf8");
  for (const file of (await readdir(resolve(output, "downloads"))).filter((name) => name.endsWith(".csv"))) assert.ok(notice.includes(`## ${file}`), file);
  for (const dataset of panorama.listDatasets()) {
    if (!dataset.downloads.length) continue;
    for (const source of dataset.sources) assert.ok(notice.includes(source.licenseUrl), `${dataset.id}: ${source.name}`);
  }
  assert.match(notice, /Open Database License \(ODbL\) 1\.0/);
});

test("the countries spreadsheet uses a decimal comma, and the committed copy is the generated one", async () => {
  const generated = await readFile(resolve(output, "downloads/paises-e-territorios.csv"), "utf8");
  const vatican = all.getCountry("VA");
  assert.equal(vatican.areaKm2, 0.44);
  const [header, ...rows] = generated.replace(/^\ufeff/, "").trimEnd().split("\r\n").map((line) => line.split(";"));
  const area = header.indexOf('"area_km2"');
  const id = header.indexOf('"id"');
  assert.equal(rows.find((row) => row[id] === `"${vatican.id}"`)[area], '"0,44"');
  assert.ok(rows.every((row) => !row[area].includes(".")));
  // The private checkout keeps another spreadsheet under this name; only an export has the manifest.
  if (existsSync(resolve(root, ".panorama-export.json"))) assert.equal(await readFile(resolve(root, "downloads/paises-e-territorios.csv"), "utf8"), generated);
});

test("the package check refuses a spreadsheet that is older than its snapshot", async () => {
  const directory = await mkdtemp(join(tmpdir(), "panorama-stale-csv-"));
  const check = () => spawnSync(process.execPath, [resolve(root, "scripts/check-public-package-content.mjs"), directory], { timeout: 600_000, killSignal: "SIGKILL", cwd: root, encoding: "utf8" });
  try {
    await cp(output, directory, { recursive: true });
    assert.equal(check().status, 0);
    const path = join(directory, "datasets/economics/bcb-ptax/manifest.json");
    const manifest = JSON.parse(await readFile(path, "utf8"));
    await writeFile(path, JSON.stringify({ ...manifest, importedAt: "2099-01-01T00:00:00.000Z" }));
    const stale = check();
    assert.equal(stale.status, 1);
    assert.match(stale.stderr, /cotacoes-ptax-banco-central\.csv does not match the economics\/bcb-ptax snapshot/);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("CommonJS require loads the ES modules (require(esm), Node 20.19+ and 22.12+)", () => {
  const script = `const { getCountry } = require("@getpanorama/data/global/countries"); const { listDatasets } = require("@getpanorama/data");
    if (getCountry("BR")?.codes.iso3 !== "BRA" || listDatasets().length < 4) process.exit(1);`;
  const result = spawnSync(process.execPath, ["-e", script], { timeout: 600_000, killSignal: "SIGKILL", cwd: root, encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr);
  const exports = JSON.parse(readFileSync(join(root, "package.json"), "utf8")).exports;
  for (const [subpath, conditions] of Object.entries(exports)) if (typeof conditions !== "string") assert.equal(conditions.default, conditions.import, `${subpath}: default must be the ES module`);
});

test("public CLI lists the included catalog and exports real snapshot data", async () => {
  let listing = "";
  let exportedText = "";
  let provenanceText = "";
  const stdout = { write: (chunk) => { if (!listing.length) listing += chunk; else exportedText += chunk; } };
  const stderr = { write: (chunk) => { provenanceText += chunk; } };
  const api = await import("../dist-public/src/public.js");
  const dataApi = await import("../dist-public/src/all.js");
  const loadDataset = async (id) => ({
    records: ({ "bcb-ptax": dataApi.currencyQuotes })[id],
    manifest: ({ "bcb-ptax": dataApi.currencyQuotesManifest })[id],
  });
  assert.equal(await runPublicCli({ args: ["datasets", "--json"], api, stdout, stderr, cwd: root }), 0);
  const listed = JSON.parse(listing);
  assert.equal(listed.length, 7);
  assert.equal(await runPublicCli({ args: ["export", "bcb-ptax", "--format", "json"], api, loadDataset, stdout, stderr, cwd: root }), 0);
  const exported = JSON.parse(exportedText);
  assert.ok(exported.some((row) => row.baseCurrency === "USD"));
  const stdoutProvenance = JSON.parse(provenanceText);
  assert.equal(stdoutProvenance.type, "panorama-export-provenance");
  assert.equal(stdoutProvenance.dataset.id, "bcb-ptax");
  assert.equal(stdoutProvenance.snapshotManifest.contentSha256, api.getDataset("bcb-ptax").contentSha256);
});

test("CLI exports written in pieces are byte for byte the whole export, for any record count", async () => {
  const api = await import("../dist-public/src/public.js");
  const { currencyQuotesManifest: manifest } = await import("../dist-public/src/economics/ptax.js");
  for (const count of [0, 1, 2000, 4501]) {
    const records = Array.from({ length: count }, (_, index) => ({ id: index, name: `Place "${index}"\nline`, codes: { iso2: "BR" }, tags: ["a", "b"] }));
    for (const format of ["json", "csv"]) {
      let text = "";
      let provenance = "";
      const code = await runPublicCli({
        args: ["export", "bcb-ptax", "--format", format], api, cwd: root,
        loadDataset: async () => ({ records, manifest }),
        stdout: { write: (chunk) => { text += chunk; } },
        stderr: { write: (chunk) => { provenance += chunk; } },
      });
      assert.equal(code, 0, provenance);
      const expected = format === "json"
        ? `${JSON.stringify(records, null, 2)}\n`
        : `${count ? '"id","name","codes.iso2","tags"' : ""}\r\n${records.map((row) => `"${row.id}","${row.name.replaceAll('"', '""')}","BR","a|b"\r\n`).join("")}${count ? "" : "\r\n"}`;
      assert.equal(text, expected, `${format}, ${count} records`);
      assert.equal(JSON.parse(provenance).export.exportSha256, createHash("sha256").update(expected, "utf8").digest("hex"));
    }
  }
});

test("CLI file exports are accompanied by a self-contained provenance sidecar", async () => {
  const directory = await mkdtemp(join(tmpdir(), "panorama-cli-export-"));
  try {
    const api = await import("../dist-public/src/public.js");
    const dataApi = await import("../dist-public/src/economics/ptax.js");
    let output = "";
    let errors = "";
    const code = await runPublicCli({
      args: ["export", "bcb-ptax", "--format", "csv", "--output", join(directory, "quotes.csv")],
      api,
      loadDataset: async () => ({ records: dataApi.currencyQuotes, manifest: dataApi.currencyQuotesManifest }),
      cwd: directory,
      stdout: { write: (chunk) => { output += chunk; } },
      stderr: { write: (chunk) => { errors += chunk; } },
    });
    assert.equal(code, 0, errors);
    const data = await readFile(join(directory, "quotes.csv"), "utf8");
    const metadata = JSON.parse(await readFile(join(directory, "quotes.csv.meta.json"), "utf8"));
    assert.match(output, /Provenance saved/);
    assert.equal(metadata.dataset.sources[0].attribution, dataApi.currencyQuotesManifest.sources[0].attribution);
    assert.equal(metadata.export.fileName, "quotes.csv");
    assert.equal(metadata.dataset.contentSha256, dataApi.currencyQuotesManifest.contentSha256);
    assert.equal(metadata.export.exportSha256, createHash("sha256").update(data, "utf8").digest("hex"));
    assert.deepEqual(metadata.export.columns, ["baseCurrency", "quoteCurrency", "referenceDate", "rateBuy", "rateSell", "observationAt", "bulletinType"]);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

// Snapshot rows a module loaded, relative to datasets/; the country table is src/global/country-records.json.
const dataPath = (path) => path.split("/datasets/")[1] ?? path.split("/dist-public/")[1];

function observedDataImports(specifier, code = `await import(${JSON.stringify(specifier)})`, { collapse = true } = {}) {
  const loader = resolve(root, "tests/support/observe-public-data-loader.mjs");
  const directory = mkdtempSync(join(tmpdir(), "panorama-import-check-"));
  const log = join(directory, "imports.txt");
  try {
    const result = spawnSync(process.execPath, ["--no-warnings", "--experimental-loader", loader,
      "--input-type=module", "-e", code], {
      timeout: 600_000, killSignal: "SIGKILL", cwd: root, encoding: "utf8", env: { ...process.env, PANORAMA_IMPORT_LOG: log },
    });
    assert.equal(result.status, 0, result.stderr);
    // The per-country place files count as one entry: a domain loads all of them or none.
    const paths = existsSync(log) ? readFileSync(log, "utf8").split("\n").filter(Boolean) : [];
    return collapse ? [...new Set(paths.map((path) => path.replace(/\/by-country\/[A-Z]{2}\.json$/, "/by-country/*")))] : paths;
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

test("loadCities loads only the requested country's places, the same places getCitiesByCountry returns", async () => {
  const loaded = observedDataImports("", `const { loadCities } = await import("@getpanorama/data/global/cities/load"); await loadCities("pt"); await loadCities("PT");`, { collapse: false });
  // An ISO alpha-2 code loads that country's file only; other identifiers also load the country table.
  assert.deepEqual(loaded.map((path) => dataPath(path)).sort(), ["geography/global-cities/by-country/PT.json"]);
  const byIso3 = observedDataImports("", `const { loadCities } = await import("@getpanorama/data/global/cities/load"); await loadCities("PRT");`, { collapse: false });
  assert.deepEqual(byIso3.map((path) => dataPath(path)).sort(), ["geography/global-cities/by-country/PT.json", "src/global/country-records.json"]);
  const { loadCities, cityCountryCodes } = await import("@getpanorama/data/global/cities/load");
  const portugal = await loadCities("PT");
  assert.deepEqual(portugal, cities.getCitiesByCountry("PT"));
  assert.ok(Object.isFrozen(portugal) && portugal.length > 0);
  assert.equal(await loadCities("PRT"), portugal);
  assert.equal(await loadCities("620"), portugal);
  assert.equal(await loadCities(all.getCountry("PT").id), portugal);
  assert.deepEqual(await loadCities("XX"), []);
  for (const unknown of ["xx", "toString", "__proto__", "", "Narnia"]) assert.deepEqual(await loadCities(unknown), [], unknown);
  assert.equal((await loadCities("Portugal")).length, (await loadCities("PT")).length, "a country name is the country (1.21.0)");
  for (const country of cityCountryCodes) assert.equal((await loadCities(country)).length, cities.getCitiesByCountry(country).length, country);
  assert.ok(cityCountryCodes.includes("BR") && cityCountryCodes.length === new Set(cities.cities.map((city) => city.countryCode)).size);
  await assert.rejects(async () => loadCities(1), TypeError);
});

test("loadAdministrativeDivisions loads only the requested country's divisions, the same getAdministrativeDivisions returns", async () => {
  const loaded = observedDataImports("", `const { loadAdministrativeDivisions } = await import("@getpanorama/data/global/divisions/load"); await loadAdministrativeDivisions("br"); await loadAdministrativeDivisions("BR");`, { collapse: false });
  // An ISO alpha-2 code loads that country's file only; other identifiers also load the country table.
  assert.deepEqual(loaded.map((path) => dataPath(path)).sort(), ["geography/global-cities/divisions-by-country/BR.json"]);
  const byIso3 = observedDataImports("", `const { loadAdministrativeDivisions } = await import("@getpanorama/data/global/divisions/load"); await loadAdministrativeDivisions("BRA");`, { collapse: false });
  assert.deepEqual(byIso3.map((path) => dataPath(path)).sort(), ["geography/global-cities/divisions-by-country/BR.json", "src/global/country-records.json"]);
  const { loadAdministrativeDivisions } = await import("@getpanorama/data/global/divisions/load");
  const divisions = await import("@getpanorama/data/global/divisions");
  const brazil = await loadAdministrativeDivisions("BR");
  assert.equal(brazil.length, 27);
  assert.ok(Object.isFrozen(brazil) && Object.isFrozen(brazil[0]));
  assert.equal(await loadAdministrativeDivisions("076"), brazil);
  assert.equal(await loadAdministrativeDivisions("BRA"), brazil);
  assert.equal(await loadAdministrativeDivisions(divisions.getAdministrativeDivision("BR-SP").countryId), brazil);
  for (const unknown of ["XX", "xx", "toString", "__proto__", "", "Narnia"]) assert.deepEqual(await loadAdministrativeDivisions(unknown), [], unknown);
  // A country name, in English or Portuguese and in any case, is the country (1.21.0).
  for (const name of ["BRAZIL", "Brasil", "brazil"]) assert.equal((await loadAdministrativeDivisions(name)).length, (await loadAdministrativeDivisions("BR")).length, name);
  for (const country of new Set(divisions.administrativeDivisions.map((division) => division.countryCode))) {
    assert.deepEqual(await loadAdministrativeDivisions(country), divisions.getAdministrativeDivisions(country), country);
  }
  assert.deepEqual(await loadAdministrativeDivisions("XX"), []);
  await assert.rejects(async () => loadAdministrativeDivisions(1), TypeError);
  const { searchCities } = await import("@getpanorama/data/global/cities/load");
  await assert.rejects(() => searchCities("BR", "campinas", { division: "AR.01" }), /division of AR, not of BR/);
  assert.equal((await searchCities("BR", "campinas", { division: "BR.27" }))[0]?.name, "Campinas");
  // The division loader is a lazy chunk of global/cities/load: importing searchCities alone must not pull it in.
  const cityLoaderSource = readFileSync(join(output, "src/global/city-loader.js"), "utf8");
  assert.doesNotMatch(cityLoaderSource, /^import .*division-loader/m);
  const searched = observedDataImports("", `const { searchCities } = await import("@getpanorama/data/global/cities/load"); await searchCities("BR", "campinas", { division: "BR.27" });`, { collapse: false });
  assert.deepEqual(searched.map((path) => dataPath(path)).sort(), ["geography/global-cities/by-country/BR.json", "geography/global-cities/divisions-by-country/BR.json"]);
});

test("country names load one language at a time and resolve regional tags", async () => {
  const loaded = observedDataImports("", `const n = await import("@getpanorama/data/global/names"); await n.getCountryName("DE", "pt-BR"); await n.loadCountryNames("pt");`, { collapse: false });
  assert.deepEqual(loaded.map((path) => dataPath(path)).sort(), ["geography/global-countries/names/pt.json"]);
  const names = await import("@getpanorama/data/global/names");
  assert.ok(names.countryNameLocales.length >= 100 && names.countryNameLocales.includes("pt-PT") && names.countryNameLocales.includes("zh-Hant"));
  assert.equal(await names.getCountryName("DE", "pt-BR"), "Alemanha");
  assert.equal(await names.getCountryName("de", "de"), "Deutschland");
  assert.equal(await names.getCountryName("DEU", "de"), "Deutschland");
  assert.equal(await names.getCountryName("constructor", "de"), undefined);
  assert.equal(await names.getCountryName("AM", "pt-BR"), "Armênia");
  assert.equal(await names.getCountryName("AM", "pt-PT"), "Arménia");
  assert.equal(await names.getCountryName("JP", "ja"), "日本");
  for (const [tag, locale] of [["pt-BR", "pt"], ["pt-AO", "pt-PT"], ["es-MX", "es-419"], ["es-ES", "es"], ["zh-TW", "zh-Hant"], ["zh-CN", "zh"], ["sr-Latn-RS", "sr-Latn"], ["en_US", "en"], ["EN-gb", "en-GB"]]) {
    assert.equal(names.resolveCountryNameLocale(tag), locale, tag);
  }
  assert.equal(names.resolveCountryNameLocale("tlh"), undefined);
  assert.equal(await names.loadCountryNames("tlh"), undefined);
  assert.equal(await names.getCountryName("XX", "de"), undefined);
  assert.equal(await names.findCountryCodeByName("alemanha", "pt-BR"), "DE");
  assert.equal(await names.findCountryCodeByName("ÖSTERREICH", "de"), "AT");
  assert.equal(await names.findCountryCodeByName("Atlantis", "de"), undefined);
  // English also takes GeoNames and Natural Earth names and the alpha-3 code; other languages take only CLDR's.
  for (const [name, code] of [["Turkey", "TR"], ["Ivory Coast", "CI"], ["Czech Republic", "CZ"], ["United States of America", "US"], ["usa", "US"]]) {
    assert.equal(await names.findCountryCodeByName(name, "en"), code, name);
  }
  assert.equal(await names.findCountryCodeByName("St Kitts and Nevis", "en"), "KN");
  // A regional English takes the base English names too, the ones getCountry returns.
  for (const [name, code] of [["St. Vincent & Grenadines", "VC"], ["U.S. Outlying Islands", "UM"], ["Saint Lucia", "LC"]]) {
    assert.equal(await names.findCountryCodeByName(name, "en-GB"), code, name);
  }
  assert.equal(await names.findCountryCodeByName("Turkey", "de"), undefined);
  const german = await names.loadCountryNames("de");
  assert.ok(Object.isFrozen(german));
  assert.equal(await names.loadCountryNames("de-AT"), german, "a regional tag reuses its language's file");
  await assert.rejects(async () => names.getCountryName(1, "de"), TypeError);
  await assert.rejects(async () => names.loadCountryNames(null), TypeError);
});

test("names and facts take every ISO code form getCountry takes, without loading the country records", async () => {
  // ISO alpha-3 and numeric codes resolve through a small generated table, never through country-records.json.
  const loaded = observedDataImports("", `const n = await import("@getpanorama/data/global/names"); const f = await import("@getpanorama/data/global/facts");
    await n.getCountryName("BRA", "pt-BR"); await n.getDemonym("76", "en"); await n.getCountryCapitalNames("076", "pt-BR"); await n.getHighestPointName("bra", "pt-BR");
    f.getCountryFacts("BRA"); await f.loadCountryDivisionFacts("076");`, { collapse: false });
  assert.ok(!loaded.some((path) => /country-records\.json$/.test(path)), loaded.join("\n"));
  const names = await import("@getpanorama/data/global/names");
  const facts = await import("@getpanorama/data/global/facts");
  const { countries } = await import("@getpanorama/data/global/countries");
  for (const code of ["BR", "br", "BRA", "bra", "076", "76", " BRA "]) {
    assert.equal(await names.getCountryName(code, "pt-BR"), "Brasil", code);
    assert.equal(facts.getCountryFacts(code), facts.getCountryFacts("BR"), code);
    assert.equal(await facts.loadCountryDivisionFacts(code), await facts.loadCountryDivisionFacts("BR"), code);
    assert.deepEqual(await names.getCountryCapitalNames(code, "pt-BR"), ["Brasília"], code);
    assert.equal(await names.getDemonym(code, "en"), "Brazilian", code);
    assert.equal(await names.getHighestPointName(code, "pt-BR"), "Pico da Neblina", code);
  }
  // Every country: the alpha-3 and numeric forms answer like the alpha-2 one.
  for (const { codes } of countries) {
    for (const code of [codes.iso3, codes.isoNumeric].filter(Boolean)) {
      assert.equal(await names.getCountryName(code, "en"), await names.getCountryName(codes.iso2, "en"), code);
      assert.equal(facts.getCountryFacts(code), facts.getCountryFacts(codes.iso2), code);
    }
  }
  for (const unknown of ["ZZZ", "999", "0000", "BRAZIL", "---", "panorama:global:country:x"]) {
    assert.equal(await names.getCountryName(unknown, "en"), undefined, unknown);
    assert.equal(facts.getCountryFacts(unknown), undefined, unknown);
    assert.equal(await names.getDemonym(unknown, "en"), undefined, unknown);
  }
  // Division codes keep working next to country codes.
  assert.equal(await names.getDivisionName("BR-SP", "pt-BR"), "São Paulo");
});

test("currency and language names load one file at a time, and countries can be found by calling code and currency", async () => {
  const loaded = observedDataImports("", `const n = await import("@getpanorama/data/global/names"); await n.getCurrencyName("BRL", "ja"); await n.getLanguageName("pt-BR", "es");`, { collapse: false });
  assert.deepEqual(loaded.map((path) => dataPath(path)).sort(), ["geography/global-countries/currency-names/ja.json", "geography/global-countries/language-names/es.json"]);
  const names = await import("@getpanorama/data/global/names");
  assert.equal(await names.getCurrencyName("eur", "pt-BR"), "Euro");
  assert.equal(await names.getCurrencyName("BRL", "en"), "Brazilian Real");
  assert.equal(await names.getLanguageName("pt-BR", "es"), "portugués");
  assert.equal(await names.getLanguageName("ja", "pt"), "japonês");
  assert.equal(await names.getCurrencyName("XXX", "de"), undefined);
  assert.equal(await names.getLanguageName("ja", "tlh"), undefined);
  assert.ok(Object.isFrozen(await names.loadCurrencyNames("fr")));
  assert.ok(Object.keys(await names.loadLanguageNames("en")).length > 200);
  const { getCountriesByCallingCode, getCountriesByCurrency } = await import("@getpanorama/data/global/countries");
  assert.deepEqual(getCountriesByCallingCode("+351").map((country) => country.codes.iso2), ["PT"]);
  assert.deepEqual(getCountriesByCallingCode("1 684").map((country) => country.codes.iso2), ["AS"]);
  assert.ok(getCountriesByCallingCode("+1").some((country) => country.codes.iso2 === "US"));
  assert.deepEqual(getCountriesByCallingCode("+0"), []);
  assert.ok(getCountriesByCurrency("eur").length >= 20 && getCountriesByCurrency("EUR").some((country) => country.codes.iso2 === "PT"));
  assert.equal(getCountriesByCurrency("BRL", { locale: "pt-BR" })[0]?.name, "Brasil");
  assert.deepEqual(getCountriesByCurrency("XXX"), []);
  assert.throws(() => getCountriesByCallingCode(55), TypeError);
});

test("light subpaths load a small share of the packaged data", () => {
  // The isolation test below names the exact files; this one catches a light subpath growing heavy.
  // The limit is a share of all packaged data rather than a byte count, so data updates do not need to touch it.
  const datasetRoot = join(output, "datasets");
  const listJson = (directory) => readdirSync(directory, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory() ? listJson(join(directory, entry.name)) : entry.name.endsWith(".json") ? [join(directory, entry.name)] : []);
  const size = (path) => readFileSync(path.startsWith("file:") ? new URL(path) : path).length;
  const packaged = listJson(datasetRoot).reduce((sum, path) => sum + size(path), 0);
  for (const specifier of ["@getpanorama/data", "@getpanorama/data/catalog", "@getpanorama/data/global/countries",
    "@getpanorama/data/global/cities/load", "@getpanorama/data/global/divisions", "@getpanorama/data/global/divisions/load", "@getpanorama/data/global/names", "@getpanorama/data/global/boundaries", "@getpanorama/data/economics/ptax",
    "@getpanorama/data/europe", "@getpanorama/data/trends", "@getpanorama/data/brazil/area-codes"]) {
    const loaded = observedDataImports(specifier, undefined, { collapse: false }).reduce((sum, path) => sum + size(path), 0);
    assert.ok(loaded <= packaged * 0.1, `${specifier} loads ${loaded} of ${packaged} packaged data bytes`);
  }
});

test("the compact country table expands to countries.json exactly, key order included", async () => {
  const { countries, getCountry, countriesManifest } = await import("@getpanorama/data/global/countries");
  const snapshot = JSON.parse(await readFile(resolve(output, "datasets/geography/global-countries/countries.json"), "utf8"));
  assert.equal(JSON.stringify(countries), JSON.stringify(snapshot));
  assert.equal(countriesManifest.contentSha256, createHash("sha256").update(JSON.stringify(countries)).digest("hex"));
  for (const country of snapshot) assert.deepEqual(getCountry(country.id), country, country.codes.iso2);
  assert.ok(Object.isFrozen(countries[0].neighbourIds));
});

test("the country records module imports no manifest, so Turbopack does not ship it with getCountry", () => {
  // Turbopack keeps every export of a module it includes; the manifest (75 KB) lives in country-manifest.js.
  const source = readFileSync(join(output, "src/global/country-data.js"), "utf8");
  assert.doesNotMatch(source, /manifest\.json/);
  assert.match(readFileSync(join(output, "src/global/countries.js"), "utf8"), /export \{ countriesManifest \} from "\.\/country-manifest\.js"/);
});

test("root import loads no record snapshots; domain imports load only their own records", () => {
  assert.deepEqual(observedDataImports("@getpanorama/data"), []);
  const countries = observedDataImports("@getpanorama/data/global/countries");
  assert.equal(countries.length, 1);
  assert.match(countries[0], /src\/global\/country-records\.json$/);
  const domainRecords = {
    "@getpanorama/data/global/cities": ["geography/global-cities/by-country/*", "geography/global-cities/divisions.json", "src/global/country-records.json"],
    "@getpanorama/data/global/cities/load": [],
    "@getpanorama/data/global/divisions": ["geography/global-cities/divisions.json", "src/global/country-records.json"],
    "@getpanorama/data/global/divisions/load": [],
    "@getpanorama/data/global/names": [],
    "@getpanorama/data/global/boundaries": ["geography/global-countries/boundaries.json", "src/global/country-records.json"],
    "@getpanorama/data/economics/ptax": ["economics/bcb-ptax/history.json", "economics/bcb-ptax/observations.json"],
    "@getpanorama/data/europe": ["demography/eurostat-nuts3-population/observations.json", "src/global/country-records.json"],
    "@getpanorama/data/trends": ["trends/weekly-trends/news.json", "trends/weekly-trends/observations.json", "src/global/country-records.json"],
    "@getpanorama/data/brazil/area-codes": ["geography/br-area-codes/area-codes.json"],
    "@getpanorama/data/brazil/biomes": ["geography/br-biomes/biomes.json", "geography/br-biomes/states.json"],
    "@getpanorama/data/global/facts": ["geography/global-countries/facts.json"],
    "@getpanorama/data/global/conventions": ["geography/global-countries/conventions.json"],
    "@getpanorama/data/catalog": [],
  };
  for (const [specifier, expected] of Object.entries(domainRecords)) {
    const loaded = observedDataImports(specifier).map((path) => dataPath(path)).sort();
    assert.deepEqual(loaded, [...expected].sort(), `${specifier} loaded unexpected snapshot records`);
  }
  const allRecords = observedDataImports("@getpanorama/data/all").map((path) => dataPath(path)).sort();
  assert.deepEqual(allRecords, [
    "demography/eurostat-nuts3-population/observations.json",
    "economics/bcb-ptax/history.json",
    "economics/bcb-ptax/observations.json",
    "geography/br-area-codes/area-codes.json",
    "geography/br-biomes/biomes.json",
    "geography/br-biomes/states.json",
    "geography/global-cities/by-country/*",
    "geography/global-cities/divisions.json",
    "geography/global-countries/boundaries.json",
    "geography/global-countries/conventions.json",
    "geography/global-countries/facts.json",
    "src/global/country-records.json",
    "trends/weekly-trends/news.json",
    "trends/weekly-trends/observations.json",
  ]);
});

test("installed CLI discovers without data and exports only the requested snapshot", async () => {
  const loader = resolve(root, "tests/support/observe-public-data-loader.mjs");
  const directory = mkdtempSync(join(tmpdir(), "panorama-cli-import-check-"));
  const log = join(directory, "imports.txt");
  const cli = resolve(output, "panorama.mjs");
  const invoke = (args) => spawnSync(process.execPath, ["--no-warnings", "--experimental-loader", loader, cli, ...args], {
    timeout: 600_000, killSignal: "SIGKILL", cwd: root, encoding: "utf8", env: { ...process.env, PANORAMA_IMPORT_LOG: log },
  });
  try {
    const discovery = invoke(["datasets", "--json"]);
    assert.equal(discovery.status, 0, discovery.stderr);
    assert.equal(existsSync(log), false, "catalog discovery must not load dataset rows");
    const target = join(directory, "ptax.json");
    const exported = invoke(["export", "bcb-ptax", "--output", target]);
    assert.equal(exported.status, 0, exported.stderr);
    const loaded = readFileSync(log, "utf8").trim().split("\n").map((path) => dataPath(path)).sort();
    assert.deepEqual(loaded, ["economics/bcb-ptax/history.json", "economics/bcb-ptax/observations.json"]);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test("the ILOSTAT dataset is withheld from the public package until its terms are confirmed", () => {
  assert.equal(all.getDataset("ilostat-unemployment"), undefined);
  assert.ok(!all.listDatasets().some((dataset) => dataset.id === "ilostat-unemployment"));
  assert.ok(!Object.keys(JSON.parse(readFileSync(join(root, "package.json"), "utf8")).exports).some((key) => key.startsWith("./labor")));
});

test("/all retains the complete pre-1.0 root export names, plus the country names API and every later dataset", () => {
  const expected = [
    "countries", "countriesManifest", "cities", "citiesManifest", "currencyQuotes", "currencyQuotesManifest",
    "europeanRegionalPopulation", "europeanRegionalPopulationManifest", "getCountry", "searchCountries",
    "getCitiesByCountry", "loadCities", "cityCountryCodes", "countryBoundaries", "getCountryBoundary", "administrativeDivisions", "getAdministrativeDivision", "getAdministrativeDivisions", "getCityAdministrativeDivision", "getCurrencyQuotes", "getCurrencyQuoteHistory", "currencyQuoteHistory", "getCurrencyQuote",
    "getEuropeanRegionalPopulation", "getDataset", "getSchemaCatalog", "listDatasets",
    "countryNameLocales", "resolveCountryNameLocale", "loadCountryNames", "getCountryName", "findCountryCodeByName",
    "loadCurrencyNames", "getCurrencyName", "loadLanguageNames", "getLanguageName", "getCountriesByCallingCode", "getCountriesByCurrency",
    "getWikipediaTrends", "getCountryWikipediaTrends", "getNewsAttention", "wikipediaTrendLanguages", "wikipediaTrends", "newsAttention", "weeklyTrendsManifest",
    "getAreaCode", "getStatesByAreaCode", "getAreaCodesByState", "areaCodes", "areaCodesManifest",
    "searchCities", "searchAdministrativeDivisions", "loadAdministrativeDivisions",
    "getCountryCapitalNames", "getDemonym", "getHighestPointName", "getDivisionName", "getDivisionCapitalName",
    "getCountryFacts", "loadCountryDivisionFacts", "loadDivisionFacts", "getCountryConventions", "getCountryCodesInRegion",
    "getBiome", "getBiomesByState", "getStateBiomes", "getBiomeName", "biomes", "stateBiomes", "biomesManifest",
  ];
  assert.deepEqual(Object.keys(all).sort(), expected.sort());
  assert.equal(all.getCountry("BR")?.codes.iso3, "BRA");
  assert.ok(all.getCitiesByCountry("BR").length > 0);
});

test("snapshot APIs expose deeply immutable records and query arrays", () => {
  const country = all.getCountry("BR");
  const city = all.getCitiesByCountry("BR")[0];
  const quote = all.getCurrencyQuotes("USD")[0];
  const region = all.getEuropeanRegionalPopulation("DE")[0];
  assert.ok(country && city && quote && region);
  for (const value of [all.countries, all.cities, all.currencyQuotes, all.europeanRegionalPopulation]) {
    assert.ok(Object.isFrozen(value));
    assert.ok(Object.isFrozen(value[0]));
  }
  for (const value of [all.countriesManifest, all.citiesManifest, all.currencyQuotesManifest, all.europeanRegionalPopulationManifest]) {
    assert.ok(Object.isFrozen(value));
  }
  assert.ok(Object.isFrozen(country.names));
  assert.ok(Object.isFrozen(all.searchCountries("Brasil")));
  assert.ok(Object.isFrozen(all.getCitiesByCountry("BR")));
  assert.ok(Object.isFrozen(all.getCurrencyQuotes("USD")));
  assert.ok(Object.isFrozen(all.getEuropeanRegionalPopulation("DE")));
  assert.ok(Object.isFrozen(all.searchCountries("")));
  assert.ok(Object.isFrozen(all.getEuropeanRegionalPopulation("not-a-country-or-region")));
  assert.throws(() => { country.names.geoNames = "changed"; }, TypeError);
  assert.throws(() => { city.name = "changed"; }, TypeError);
  assert.throws(() => { quote.rateBuy = 0; }, TypeError);
  assert.throws(() => { region.value = 0; }, TypeError);
  assert.equal(all.getCountry("BR")?.names.geoNames, country.names.geoNames);
  const editableCountry = structuredClone(country);
  editableCountry.names.geoNames = "Local application label";
  assert.equal(all.getCountry("BR")?.names.geoNames, country.names.geoNames);
  assert.equal(all.getCitiesByCountry("BR")[0], city);
  const cityRowsFirstCall = all.getCitiesByCountry("BR");
  const cityRowsSecondCall = all.getCitiesByCountry("BR");
  assert.notEqual(cityRowsFirstCall, cityRowsSecondCall);
  assert.equal(cityRowsFirstCall[0], cityRowsSecondCall[0]);
  assert.ok(Object.isFrozen(cityRowsFirstCall) && Object.isFrozen(cityRowsSecondCall));
  assert.equal(all.getCurrencyQuotes("USD")[0], quote);
  assert.equal(all.getEuropeanRegionalPopulation("DE")[0], region);
});

function assertMatchesSchema(value, schema, path) {
  const allowedTypes = Array.isArray(schema.type) ? schema.type : [schema.type];
  const valueType = value === null ? "null" : Array.isArray(value) ? "array" : typeof value === "number" && Number.isInteger(value) ? "integer" : typeof value;
  assert.ok(allowedTypes.includes(valueType) || (valueType === "integer" && allowedTypes.includes("number")), `${path}: got ${valueType}; expected ${allowedTypes}`);
  if (value === null) return;
  if (Array.isArray(value)) {
    if (schema.items) value.forEach((item, index) => assertMatchesSchema(item, schema.items, `${path}[${index}]`));
  }
  if (typeof value === "object" && !Array.isArray(value)) {
    for (const key of schema.required ?? []) assert.ok(Object.hasOwn(value, key), `${path}: missing ${key}`);
    for (const [key, child] of Object.entries(value)) {
      if (schema.properties?.[key]) assertMatchesSchema(child, schema.properties[key], `${path}.${key}`);
      else assert.notEqual(schema.additionalProperties, false, `${path}: unexpected field ${key}`);
    }
  }
}

test("schema catalog and JSON Schemas describe every packaged record and declared join", async () => {
  const catalog = panorama.getSchemaCatalog();
  assert.equal(catalog.resources.length, 7);
  const countryRecords = JSON.parse(await readFile(resolve(output, "datasets/geography/global-countries/countries.json"), "utf8"));
  const countryIds = new Set(countryRecords.map((row) => row.id));
  for (const resource of catalog.resources) {
    const schema = JSON.parse(await readFile(resolve(output, "schemas", resource.schema), "utf8"));
    // A resource split in parts (the places, one file per country) is the concatenation of its parts.
    const parts = await Promise.all([resource.path].flat().map(async (part) => JSON.parse(await readFile(resolve(output, "schemas", part), "utf8"))));
    // Place files are compact ("panorama-places/1"); the schema describes the records they expand to.
    const { expandPlaces } = await import("../sources/shared/city-files.mjs");
    const records = parts.flatMap((part) => (part?.format === "panorama-places/1" ? expandPlaces(part) : part));
    assertMatchesSchema(records, schema, resource.name);
    assert.ok(resource.primaryKey.every((field) => resource.fields.some((entry) => entry.name === field)));
    for (const foreignKey of resource.foreignKeys) {
      assert.ok(foreignKey.fields.every((field) => resource.fields.some((entry) => entry.name === field)));
      if (foreignKey.reference.resource === "global-countries") {
        // A nullable key (weekly-trends: lists by language have no country) joins only where it is set.
        for (const row of records) assert.ok(row[foreignKey.fields[0]] === null || countryIds.has(row[foreignKey.fields[0]]), `${resource.name}: unresolved countryId ${row[foreignKey.fields[0]]}`);
      }
    }
  }
});

test("the bin entry uses the form npm keeps as is, and its target is an executable script with a shebang", async () => {
  const manifest = JSON.parse(await readFile(join(root, "package.json"), "utf8"));
  // A "./" prefix makes `npm publish` warn that the script name "was invalid and removed".
  assert.deepEqual(manifest.bin, { panorama: "dist-public/panorama.mjs" });
  assert.ok((await readFile(join(output, "panorama.mjs"), "utf8")).startsWith("#!/usr/bin/env node\n"));
});

test("packaged dataset JSON is byte for byte the committed snapshot, not a re-formatted copy", async () => {
  const files = (await readdir(resolve(output, "datasets"), { recursive: true })).filter((path) => path.endsWith(".json"));
  assert.ok(files.length > 200);
  for (const file of files) {
    assert.ok(readFileSync(resolve(output, "datasets", file)).equals(readFileSync(resolve(root, "datasets", file))), file);
  }
});

test("the npm package leaves the spreadsheets out, and the catalog names each one the release attaches", () => {
  const pack = spawnSync("npm", ["pack", "--dry-run", "--json", "--ignore-scripts"], { timeout: 600_000, killSignal: "SIGKILL", cwd: root, encoding: "utf8" });
  assert.equal(pack.status, 0, pack.stderr);
  const parsed = JSON.parse(pack.stdout);
  // npm 11 prints an array; npm 12 an object keyed by package name.
  const [{ files }] = Array.isArray(parsed) ? parsed : Object.values(parsed);
  assert.deepEqual(files.filter(({ path }) => path.includes("downloads/")).map(({ path }) => path), []);
  assert.ok(files.some(({ path }) => path === "dist-public/datasets/geography/global-cities/by-country/BR.json"));
  // The release attaches the build's downloads folder; every catalog name must be one of its files.
  const built = new Set(readdirSync(resolve(output, "downloads")));
  for (const dataset of panorama.listDatasets()) {
    for (const name of dataset.downloads) {
      assert.doesNotMatch(name, /\//, `${dataset.id}: ${name}`);
      assert.ok(built.has(name), `${dataset.id}: ${name}`);
    }
  }
});

test("lookups accept what people write: shared +1 codes, 00 prefixes, lowercase locales and area code forms", async () => {
  const { getCountriesByCallingCode, getCountry } = await import("@getpanorama/data/global/countries");
  const plusOne = getCountriesByCallingCode("+1").map((country) => country.codes.iso2);
  assert.ok(["US", "CA", "JM", "DO", "PR"].every((code) => plusOne.includes(code)), "+1 includes +1-876 and the other NANP areas");
  assert.deepEqual(getCountriesByCallingCode("1876").map((country) => country.codes.iso2), ["JM"]);
  assert.deepEqual(getCountriesByCallingCode("00351").map((country) => country.codes.iso2), ["PT"]);
  for (const locale of ["pt-BR", "pt-br", "pt_BR", "pt"]) assert.equal(getCountry("BR", { locale })?.name, "Brasil", locale);
  assert.equal(getCountry("BR", { locale: "en" })?.name, "Brazil");
  const { getAreaCode, getStatesByAreaCode, getAreaCodesByState } = await import("@getpanorama/data/brazil/area-codes");
  for (const code of ["11", "(11)", "011", "+55 11", "+55 (011)", "55 11 98765-4321"]) assert.equal(getAreaCode(code)?.areaCode, "11", code);
  for (const code of ["+55", "+1 11", "999", "00", "55 11"]) assert.equal(getAreaCode(code), undefined, code);
  assert.deepEqual(getStatesByAreaCode("61").map((state) => state.isoCode), ["BR-DF", "BR-GO"]);
  assert.equal(getAreaCodesByState("br-sp").length, 9);
  assert.equal(getAreaCodesByState("BR.27").length, 9);
  assert.throws(() => getAreaCode(11), TypeError);
});

test("trends queries normalize their input, keep their order and return frozen rows", async () => {
  const t = await import("@getpanorama/data/trends");
  assert.deepEqual(t.getWikipediaTrends("pt_BR"), t.getWikipediaTrends("PT"));
  assert.deepEqual(t.getWikipediaTrends("tlh"), []);
  const brazil = t.getCountryWikipediaTrends("BR");
  assert.deepEqual(t.getCountryWikipediaTrends("076"), brazil);
  assert.deepEqual(t.getCountryWikipediaTrends("76"), brazil);
  const all = t.getNewsAttention();
  assert.deepEqual(all.map((row) => row.articles), all.map((row) => row.articles).toSorted((a, b) => b - a), "most covered first");
  assert.ok(Object.isFrozen(t.getNewsAttention("BR")) && Object.isFrozen(t.wikipediaTrends[0]));
  assert.throws(() => t.getNewsAttention(null), TypeError);
  for (const row of t.wikipediaTrends.filter((item) => item.weeklyViews)) {
    assert.equal(row.weeklyViews.length, 5, row.id);
    assert.ok(row.baselineRatio === null || Number.isFinite(row.baselineRatio), row.id);
  }
});

test("search finds older and keyboard-typed names; pt-BR names avoid CLDR's disambiguation forms", async () => {
  const { searchCountries, getCountry, getCountriesByCallingCode } = await import("@getpanorama/data/global/countries");
  for (const [query, iso2] of [["Czech Republic", "CZ"], ["Cote d'Ivoire", "CI"], ["Côte d'Ivoire", "CI"], ["United States of America", "US"], ["East Timor", "TL"]]) {
    assert.ok(searchCountries(query).some((country) => country.codes.iso2 === iso2), query);
  }
  assert.equal(getCountry("CD", { locale: "pt-BR" }).name, "República Democrática do Congo");
  assert.equal(getCountry("HK", { locale: "pt-BR" }).name, "Hong Kong");
  assert.equal(getCountry("LC").name, "Saint Lucia");
  assert.equal(getCountry("ST").name, "São Tomé and Príncipe");
  assert.deepEqual(getCountriesByCallingCode("+1-721").map((country) => country.codes.iso2), ["SX"]);
  assert.deepEqual(getCountriesByCallingCode("+383").map((country) => country.codes.iso2), ["XK"]);
  assert.ok(!getCountriesByCallingCode("+870").some((country) => country.codes.iso2 === "PN"));
});

test("global/divisions lists states without loading places, and takes a short code with its country", async () => {
  const divisions = await import("@getpanorama/data/global/divisions");
  const cities = await import("@getpanorama/data/global/cities");
  assert.equal(divisions.getAdministrativeDivisions("BR").length, 27);
  assert.equal(divisions.getAdministrativeDivision("SP", "BR").isoCode, "BR-SP");
  assert.equal(divisions.getAdministrativeDivision("df", "BRA").name, "Distrito Federal");
  assert.equal(divisions.getAdministrativeDivision("SP"), undefined);
  assert.equal(cities.getAdministrativeDivision, divisions.getAdministrativeDivision, "global/cities re-exports the same functions");
  const { getAreaCode } = await import("@getpanorama/data/brazil/area-codes");
  assert.equal(getAreaCode("0055 11")?.areaCode, "11");
});

test("the public countries spreadsheet is in Portuguese and safe to open in a spreadsheet", async () => {
  const { publicCountriesCsv } = await import("../scripts/public-countries-csv.mjs");
  const { readFile } = await import("node:fs/promises");
  const countries = JSON.parse(await readFile(new URL("../datasets/geography/global-countries/countries.json", import.meta.url), "utf8"));
  const currencies = JSON.parse(await readFile(new URL("../datasets/geography/global-countries/currency-names/pt.json", import.meta.url), "utf8"));
  const lines = publicCountriesCsv(countries, currencies).replace(/^\ufeff/, "").trimEnd().split("\r\n");
  const header = lines[0].split(";").map((cell) => cell.slice(1, -1));
  const rows = lines.slice(1).map((line) => Object.fromEntries(line.split(";").map((cell, index) => [header[index], cell.slice(1, -1)])));
  assert.deepEqual(header.slice(0, 3), ["nome", "nome_em_ingles", "codigo_iso2"]);
  const brazil = rows.find((row) => row.codigo_iso2 === "BR");
  assert.equal(brazil.nome, "Brasil");
  assert.equal(brazil.moedas, "Real brasileiro");
  assert.equal(rows.find((row) => row.codigo_iso2 === "JM").ddi_sem_mais, "1 876, 1 658");
  assert.ok(rows.every((row) => !/^[=+\-@]/.test(row.ddi_sem_mais)), "no dialing code reads as a formula");
  assert.equal(rows[0].nome, "Afeganistão", "sorted by the Portuguese name");
  const brazilRow = rows.find((row) => row.codigo_iso2 === "BR");
  assert.equal(brazilRow.vizinhos, "Argentina, Bolívia, Colômbia, Guiana, Guiana Francesa, Paraguai, Peru, Suriname, Uruguai, Venezuela");
  assert.equal(brazilRow.codigos_dos_vizinhos, "AR, BO, CO, GY, GF, PY, PE, SR, UY, VE");
  assert.equal(brazilRow.quantidade_de_vizinhos, "10");
  assert.equal(brazilRow.id_geonames, "3469034");
  const facts = (await import("../scripts/public-countries-csv.mjs")).publicCountriesCsv(countries, currencies, {
    facts: JSON.parse(await readFile(new URL("../datasets/geography/global-countries/facts.json", import.meta.url), "utf8")),
    names: JSON.parse(await readFile(new URL("../datasets/geography/global-countries/fact-names/pt.json", import.meta.url), "utf8")),
    languageNames: JSON.parse(await readFile(new URL("../datasets/geography/global-countries/language-names/pt.json", import.meta.url), "utf8")),
    conventions: JSON.parse(await readFile(new URL("../datasets/geography/global-countries/conventions.json", import.meta.url), "utf8")),
    importedAt: JSON.parse(await readFile(new URL("../datasets/geography/global-countries/manifest.json", import.meta.url), "utf8")).importedAt,
  }).replace(/^\ufeff/, "").trimEnd().split("\r\n");
  const factHeader = facts[0].split(";").map((cell) => cell.slice(1, -1));
  const factBrazil = Object.fromEntries(facts.slice(1).map((line) => line.split(";").map((cell) => cell.slice(1, -1))).find((cells) => cells[2] === "BR").map((cell, index) => [factHeader[index], cell]));
  assert.equal(factBrazil.capital_em_portugues, "Brasília");
  assert.equal(factBrazil.mao_de_direcao, "direita");
  assert.equal(factBrazil.sem_saida_para_o_mar, "não");
  assert.equal(factBrazil.idiomas_oficiais, "português");
  assert.equal(factBrazil.sub_regiao_onu, "South America");
  assert.equal(factBrazil.codigo_sub_regiao_onu, "005");
  assert.equal(factBrazil.primeiro_dia_da_semana, "domingo");
  assert.equal(factBrazil.fim_de_semana, "sábado, domingo");
  assert.equal(factBrazil.relogio, "24 horas");
  assert.equal(factBrazil.casas_decimais_da_moeda, "BRL 2");
  // Zone names are not time zones: Brazil has 16 IANA zones and 4 UTC offsets.
  assert.equal(factBrazil.quantidade_de_fusos_horarios, "16");
  assert.equal(factBrazil.fusos_utc, "UTC-05:00, UTC-04:00, UTC-03:00, UTC-02:00");
  assert.equal(factBrazil.quantidade_de_fusos_utc, "4");
  assert.deepEqual(factHeader.slice(-3), ["quantidade_de_fusos_utc", "fonte", "snapshot_importado_em"], "new columns go last, so existing spreadsheets keep their layout");
  assert.match(factBrazil.fonte, /^GeoNames \(CC BY 4\.0\), Natural Earth, fatos: Wikidata/);
  assert.match(factBrazil.snapshot_importado_em, /^\d{4}-\d{2}-\d{2}T/);
  // The offsets come from a committed table, so every runtime writes the same file; it must cover every zone.
  const table = JSON.parse(await readFile(new URL("../scripts/time-zone-offsets.json", import.meta.url), "utf8")).offsets;
  assert.deepEqual(countries.flatMap((country) => country.timeZones ?? []).filter((zone) => typeof table[zone] !== "number"), [], "run node scripts/write-time-zone-offsets.mjs");
  const factUnitedStates = Object.fromEntries(facts.slice(1).map((line) => line.split(";").map((cell) => cell.slice(1, -1))).find((cells) => cells[2] === "US").map((cell, index) => [factHeader[index], cell]));
  assert.deepEqual([factUnitedStates.sistema_de_medidas, factUnitedStates.unidade_de_temperatura, factUnitedStates.tamanho_do_papel, factUnitedStates.relogio], ["americano", "Fahrenheit", "Carta (US Letter)", "12 horas"]);
});

test("the state and place spreadsheets carry the Brazilian state abbreviation and IBGE number (states also region and capital) before the source columns", () => {
  const rows = (file) => readFileSync(join(output, "downloads", file), "utf8").replace(/^\ufeff/, "").split("\r\n").filter(Boolean);
  const [header, ...states] = rows("estados-e-provincias.csv");
  // Brazilian codes and region, then the derived columns, the Wikidata and Natural Earth facts, the biomes and the source columns.
  assert.match(header, /"sigla_uf";"codigo_uf";"regiao";"nome_em_portugues";"capital";"fonte_da_capital";"tem_a_capital_do_pais";"fusos_horarios";"quantidade_de_fusos_horarios";"ddds";"quantidade_de_ddds";"municipios_com_ddd_segundo_a_anatel";"gentilico";.*"id_wikidata";"biomas";"quantidade_de_biomas";"fonte";"snapshot_importado_em"$/);
  assert.ok(states.some((row) => row.startsWith('"BR.15";') && row.includes(';"MG";"31";"Sudeste";')), "Minas Gerais is MG, IBGE 31 (GeoNames 15), Sudeste");
  assert.ok(states.some((row) => row.startsWith('"BR.07";') && row.includes(';"DF";"53";"Centro-Oeste";') && row.includes(';"sim";"America/Sao_Paulo";"1";"61";"1";"1";')), "the Federal District holds the country's capital, one zone, DDD 61");
  assert.ok(states.some((row) => row.startsWith('"FR.') && row.includes('";;;;"')), "outside Brazil the Brazilian columns are empty");
  assert.ok(states.some((row) => row.startsWith('"BR.14";') && row.includes(';"Amazônia, Cerrado, Pantanal";"3";')), "Mato Grosso lists its three biomes");
  const [placesHeader] = rows("lugares-povoados-do-mundo.csv");
  assert.match(placesHeader, /"sigla_uf";"codigo_uf";"parte_de_outro_lugar";"fonte";"snapshot_importado_em"$/);
});
