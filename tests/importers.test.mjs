// SPDX-License-Identifier: Apache-2.0
import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { existsSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import zlibSync from "node:zlib";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { readCities, writeCityFiles } from "../sources/shared/city-files.mjs";
import { baselineRatio, trendWeek, trendWeeks } from "../sources/trends/weekly-trends.mjs";
import { withDistributionMetadata } from "../sources/shared/distribution-metadata.mjs";
import { citiesRoutes, cldrRoutes, tzdataRoutes, crossrefRoutes, eurostatRoutes, globalRoutes, ilostatRoutes, ptaxRoutes, twemojiRoutes } from "./support/source-fixtures.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const mock = pathToFileURL(resolve(root, "tests/support/mock-source-fetch.mjs")).href;
const distributionFields = ["redistribution", "rightsReview", "packageFiles"];
const ptaxCurrencies = ["USD", "EUR", "GBP", "JPY", "AUD", "CAD", "CHF", "DKK", "NOK", "SEK"];
const committedDivisions = () => JSON.parse(readFileSync(resolve(root, "datasets/geography/global-cities/divisions.json"), "utf8"));
const paths = {
  ptax: "datasets/economics/bcb-ptax",
  worldBank: "datasets/economics/world-bank-indicators",
  countries: "datasets/geography/global-countries",
  cities: "datasets/geography/global-cities",
  crossref: "datasets/science/crossref-literature",
  ilostat: "datasets/labor/ilostat-unemployment",
  eurostat: "datasets/demography/eurostat-nuts3-population",
};
let template;
let temporary;

// Importers write beside their own location, so every run uses a disposable copy of the repository data.
before(async () => {
  temporary = await mkdtemp(join(tmpdir(), "panorama-importers-"));
  template = join(temporary, "template");
  await mkdir(join(template, "scripts"), { recursive: true });
  await mkdir(join(template, "src/global"), { recursive: true });
  for (const path of ["sources", "validators", "metadata", "datasets", "scripts/update-global-datasets.mjs", "src/global/country-name-loaders.ts"]) {
    if (!existsSync(resolve(root, path))) continue;
    await cp(resolve(root, path), join(template, path), { recursive: true });
  }
});
after(() => rm(temporary, { recursive: true, force: true }));

async function workspace(run) {
  const directory = await mkdtemp(join(temporary, "run-"));
  await cp(template, directory, { recursive: true });
  // The places ship one file per country; tests read and write them as the one array they make up.
  const placesPath = `${paths.cities}/cities.json`;
  const json = async (path) => path === placesPath ? readCities(join(directory, paths.cities)) : JSON.parse(await readFile(join(directory, path), "utf8"));
  const save = (path, value) => path === placesPath ? writeCityFiles(join(directory, paths.cities), value) : writeFile(join(directory, path), `${JSON.stringify(value, null, 2)}\n`);
  const importFrom = async (script, routes) => {
    const entries = await Promise.all(routes.map(async ({ match, body, status }, index) => {
      const file = join(directory, `response-${index}`);
      await writeFile(file, body);
      return { match, file, status };
    }));
    await writeFile(join(directory, "routes.json"), JSON.stringify(entries));
    return child(spawnSync(process.execPath, [...childNode, "--import", mock, join(directory, script)], {
      encoding: "utf8", timeout: childTimeoutMs, killSignal: "SIGKILL", env: { ...process.env, PANORAMA_FETCH_ROUTES: join(directory, "routes.json") },
    }), script);
  };
  const validate = (name) => child(spawnSync(process.execPath, [...childNode, join(directory, "validators", name)], { encoding: "utf8", timeout: childTimeoutMs, killSignal: "SIGKILL" }), name);
  try { await run({ json, save, importFrom, validate, directory }); }
  finally { await rm(directory, { recursive: true, force: true }); }
}

// Node 24 can deadlock while exiting on an uncaught error with V8 compiling in the background (nodejs/node#64274):
// children run without concurrent compilation, and a stuck one is killed (it handles SIGTERM) and fails its test
// with its output, instead of holding CI until the job timeout.
const childTimeoutMs = 180_000;
const childNode = ["--no-concurrent-sparkplug", "--no-concurrent-recompilation"];
function child(result, name) {
  if (result.error?.code === "ETIMEDOUT") assert.fail(`${name} did not finish within ${childTimeoutMs / 1000} s\n${result.stdout}\n${result.stderr}`);
  return result;
}

function succeeded(result) {
  assert.equal(result.status, 0, result.stderr);
}

const cases = [
  { name: "PTAX", path: paths.ptax, records: "history.json", script: "sources/bcb/import-ptax.mjs", validator: "global-datasets.mjs",
    routes: async (rows) => ptaxRoutes(rows, ptaxCurrencies), change: (rows) => { rows[0].rateBuy -= 0.0001; } },
  { name: "Crossref", path: paths.crossref, records: "works.json", script: "sources/crossref/import-works.mjs", validator: "science-datasets.mjs",
    routes: async (rows) => crossrefRoutes(rows), change: (rows) => { rows[0].title += " (corrected)"; } },
  { name: "ILOSTAT", path: paths.ilostat, records: "observations.json", script: "sources/ilostat/import-unemployment.mjs", validator: "labor-datasets.mjs",
    routes: async (rows, manifest) => ilostatRoutes(rows, manifest.sourceUpdatedAt), change: (rows) => { rows[0].value += 0.1; } },
  { name: "Eurostat", path: paths.eurostat, records: "observations.json", script: "sources/eurostat/import-nuts3-population.mjs", validator: "eurostat-regional-population.mjs",
    routes: async (rows, manifest) => eurostatRoutes(rows, manifest.sourceUpdatedAt), change: (rows) => { rows[0].value += 1; } },
  { name: "GeoNames cities", path: paths.cities, records: "cities.json", script: "sources/geonames/import-cities.mjs", validator: "global-datasets.mjs",
    routes: async (rows) => citiesRoutes(rows, committedDivisions()), change: (rows) => { rows[0].population += 1; } },
];

// The public repository ships only some importers; the others are tested where they exist.
const available = (script) => ({ skip: existsSync(resolve(root, script)) ? false : "importer not in this repository" });

for (const { name, path, records, script, validator, routes, change } of cases) {
  if (!existsSync(resolve(root, script))) continue;
  test(`${name}: an unchanged source keeps records, version and distribution metadata`, async () => {
    await workspace(async ({ json, importFrom, validate }) => {
      const manifest = await json(`${path}/manifest.json`);
      const rows = await json(`${path}/${records}`);
      succeeded(await importFrom(script, await routes(rows, manifest)));
      const updated = await json(`${path}/manifest.json`);
      assert.deepEqual(await json(`${path}/${records}`), rows);
      for (const field of ["datasetVersion", "contentSha256", "createdAt", "counts", ...distributionFields]) assert.deepEqual(updated[field], manifest[field], field);
      // Manifests written before PTAX recorded its query gain that field on their next import.
      const added = name === "PTAX" && !manifest.queriedCurrencies ? ["queriedCurrencies"] : [];
      assert.deepEqual(Object.keys(updated).sort(), [...Object.keys(manifest), ...added].sort());
      assert.notEqual(updated.importedAt, manifest.importedAt);
      succeeded(validate(validator));
      succeeded(validate("dataset-redistribution.mjs"));
    });
  });

  test(`${name}: changed records bump the dataset version and keep distribution metadata`, async () => {
    await workspace(async ({ json, importFrom, validate }) => {
      const manifest = await json(`${path}/manifest.json`);
      const rows = await json(`${path}/${records}`);
      change(rows);
      succeeded(await importFrom(script, await routes(rows, manifest)));
      const updated = await json(`${path}/manifest.json`);
      const [major, minor, patch] = manifest.datasetVersion.split(".").map(Number);
      assert.equal(updated.datasetVersion, `${major}.${minor}.${patch + 1}`);
      assert.equal(updated.createdAt, manifest.createdAt);
      for (const field of distributionFields) assert.deepEqual(updated[field], manifest[field], field);
      succeeded(validate(validator));
      succeeded(validate("dataset-redistribution.mjs"));
    });
  });
}

test("the complete global update (countries, World Bank, flags) is stable and keeps rights, credits and limitations", available("scripts/update-global-datasets.mjs"), async () => {
  await workspace(async ({ json, importFrom, validate }) => {
    const before = { countries: await json(`${paths.countries}/manifest.json`), worldBank: await json(`${paths.worldBank}/manifest.json`) };
    const countries = await json(`${paths.countries}/countries.json`);
    const observations = await json(`${paths.worldBank}/observations.json`);
    succeeded(await importFrom("scripts/update-global-datasets.mjs", globalRoutes(countries, observations, await json(`${paths.countries}/boundaries.json`))));
    assert.equal((await json(`${paths.countries}/manifest.json`)).datasetVersion, before.countries.datasetVersion);
    succeeded(validate("global-datasets.mjs"));
    const flag = (path) => readFile(resolve(root, paths.countries, path));
    succeeded(await importFrom("sources/twemoji/import-flags.mjs", await twemojiRoutes(countries, await flag("flags/LICENSE-GRAPHICS"), flag)));
    assert.deepEqual(await json(`${paths.countries}/countries.json`), countries);
    assert.deepEqual(await json(`${paths.worldBank}/observations.json`), observations);
    for (const key of ["countries", "worldBank"]) {
      const updated = await json(`${paths[key]}/manifest.json`);
      for (const field of [...distributionFields, "createdAt", "counts", "datasetVersion", "contentSha256"]) assert.deepEqual(updated[field], before[key][field], `${key}.${field}`);
      assert.deepEqual([...updated.limitations].sort(), [...before[key].limitations].sort());
      assert.deepEqual(Object.keys(updated).sort(), Object.keys(before[key]).sort());
    }
    succeeded(validate("global-datasets.mjs"));
    succeeded(validate("dataset-redistribution.mjs"));
  });
});

test("an import stops, leaving the snapshot intact, when source terms no longer match the reviewed terms", async () => {
  await workspace(async ({ json, save, importFrom }) => {
    const manifest = await json(`${paths.ptax}/manifest.json`);
    manifest.sources[0].license = "Previously reviewed license";
    await save(`${paths.ptax}/manifest.json`, manifest);
    const rows = await json(`${paths.ptax}/observations.json`);
    const result = await importFrom("sources/bcb/import-ptax.mjs", ptaxRoutes(rows, ptaxCurrencies));
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /bcb-ptax: source terms differ from the reviewed manifest/);
    assert.deepEqual(await json(`${paths.ptax}/manifest.json`), manifest);
  });
});

test("CLDR names: an unchanged source keeps the countries, a changed name bumps the version, another licence is refused", available("sources/cldr/import-country-names.mjs"), async () => {
  await workspace(async ({ json, importFrom, validate }) => {
    const path = "datasets/geography/global-countries";
    const manifest = await json(`${path}/manifest.json`);
    const countries = await json(`${path}/countries.json`);
    const license = await readFile(resolve(root, "LICENSES/Unicode-3.0.txt"), "utf8");
    succeeded(await importFrom("sources/cldr/import-country-names.mjs", cldrRoutes(countries, license)));
    assert.deepEqual(await json(`${path}/countries.json`), countries);
    assert.equal((await json(`${path}/manifest.json`)).datasetVersion, manifest.datasetVersion);
    succeeded(validate("global-datasets.mjs"));

    const refused = await importFrom("sources/cldr/import-country-names.mjs", cldrRoutes(countries, "MIT License"));
    assert.notEqual(refused.status, 0);
    assert.match(refused.stderr, /not the Unicode License v3/);

    const renamed = structuredClone(countries);
    renamed.find((country) => country.codes.iso2 === "SG").names.cldrPortuguese = "Cingapura";
    succeeded(await importFrom("sources/cldr/import-country-names.mjs", cldrRoutes(renamed, license)));
    const [major, minor, patch] = manifest.datasetVersion.split(".").map(Number);
    assert.equal((await json(`${path}/manifest.json`)).datasetVersion, `${major}.${minor}.${patch + 1}`);
    assert.equal((await json(`${path}/countries.json`)).find((country) => country.codes.iso2 === "SG").names.cldrPortuguese, "Cingapura");
    succeeded(validate("global-datasets.mjs"));
  });
});

test("tzdata: an unchanged release keeps the countries, another version or licence is refused", available("sources/iana/import-time-zones.mjs"), async () => {
  await workspace(async ({ json, importFrom, validate }) => {
    const path = "datasets/geography/global-countries";
    const manifest = await json(`${path}/manifest.json`);
    const countries = await json(`${path}/countries.json`);
    // The release the importer pins, as the committed snapshot records it.
    const version = manifest.sources.find((source) => source.name === "IANA Time Zone Database").version;
    succeeded(await importFrom("sources/iana/import-time-zones.mjs", tzdataRoutes(countries, { version })));
    assert.deepEqual(await json(`${path}/countries.json`), countries);
    assert.equal((await json(`${path}/manifest.json`)).datasetVersion, manifest.datasetVersion);
    succeeded(validate("global-datasets.mjs"));
    const imported = await json(`${path}/manifest.json`);
    for (const [routes, message] of [[tzdataRoutes(countries, { version: "2020a" }), new RegExp(`expected ${version}`)], [tzdataRoutes(countries, { version, license: "All rights reserved." }), /public-domain/]]) {
      const refused = await importFrom("sources/iana/import-time-zones.mjs", routes);
      assert.notEqual(refused.status, 0);
      assert.match(refused.stderr, message);
      assert.deepEqual(await json(`${path}/manifest.json`), imported);
    }
  });
});

// These two build their own snapshot, so refreshing the committed PTAX data does not change what they check.
const quotesFor = (rows, codes) => codes.map((baseCurrency) => ({ ...rows[0], baseCurrency }));

test("PTAX coverage may grow, but losing a currency stops the import", async () => {
  await workspace(async ({ json, save, importFrom, validate }) => {
    const rows = await json(`${paths.ptax}/observations.json`);
    await save(`${paths.ptax}/observations.json`, quotesFor(rows, ["EUR", "USD"]));
    succeeded(await importFrom("sources/bcb/import-ptax.mjs", ptaxRoutes(quotesFor(rows, ["AUD", "EUR", "USD"]), ptaxCurrencies)));
    const grown = await json(`${paths.ptax}/manifest.json`);
    assert.equal(grown.counts.currencies, 3);
    assert.ok(grown.limitations.some((item) => item.includes("SEK have no observations")));
    succeeded(validate("global-datasets.mjs"));

    const lost = await importFrom("sources/bcb/import-ptax.mjs", ptaxRoutes(quotesFor(rows, ["AUD", "EUR"]), ptaxCurrencies));
    assert.notEqual(lost.status, 0);
    assert.match(lost.stderr, /no closing bulletin for USD,/);
    assert.deepEqual(await json(`${paths.ptax}/manifest.json`), grown);
  });
});

test("PTAX refuses a full page, which may hide cut-off history, and two closings on one day", async () => {
  await workspace(async ({ json, importFrom }) => {
    const manifest = await json(`${paths.ptax}/manifest.json`);
    const history = await json(`${paths.ptax}/history.json`);
    const full = Array.from({ length: 2000 }, (_, day) => ({ ...history[0], baseCurrency: "USD", referenceDate: `d${day}`, observationAt: `2026-01-01 13:00:${day}` }));
    const cut = await importFrom("sources/bcb/import-ptax.mjs", ptaxRoutes([...history.filter((row) => row.baseCurrency !== "USD"), ...full], ptaxCurrencies));
    assert.notEqual(cut.status, 0);
    assert.match(cut.stderr, /fill the page; the history may be cut off/);
    const usd = history.filter((row) => row.baseCurrency === "USD");
    const twice = await importFrom("sources/bcb/import-ptax.mjs", ptaxRoutes([...history, { ...usd[0], observationAt: `${usd[0].referenceDate} 14:00:00` }], ptaxCurrencies));
    assert.notEqual(twice.status, 0);
    assert.match(twice.stderr, /two closing bulletins on/);
    assert.deepEqual(await json(`${paths.ptax}/manifest.json`), manifest);
  });
});

test("PTAX validation rejects undeclared gaps, stale gap notes and a wrong period", async () => {
  await workspace(async ({ json, save, importFrom, validate }) => {
    const rows = await json(`${paths.ptax}/observations.json`);
    await save(`${paths.ptax}/observations.json`, quotesFor(rows, ["USD"]));
    succeeded(await importFrom("sources/bcb/import-ptax.mjs", ptaxRoutes(quotesFor(rows, ["CAD", "CHF", "EUR", "GBP", "JPY", "USD"]), ptaxCurrencies)));
    const original = await json(`${paths.ptax}/manifest.json`);
    succeeded(validate("global-datasets.mjs"));
    const rejects = async (change, message) => {
      const manifest = structuredClone(original);
      change(manifest);
      await save(`${paths.ptax}/manifest.json`, manifest);
      const result = validate("global-datasets.mjs");
      assert.notEqual(result.status, 0);
      assert.match(result.stderr, message);
    };
    await rejects((manifest) => { manifest.limitations = ["None"]; }, /must explain/);
    await rejects((manifest) => { manifest.limitations[1] = manifest.limitations[1].replace("and SEK have", "SEK and USD have"); }, /must explain/);
    await rejects((manifest) => { delete manifest.sources[0].responses.SEK; }, /source response hashes/);
    await rejects((manifest) => { manifest.referencePeriod.to = "2099-12-31"; }, /reference period/);
    await rejects((manifest) => { manifest.historySha256 = "0".repeat(64); }, /history hash/);
    await rejects((manifest) => { manifest.versionHash = "0".repeat(64); }, /version hash/);
  });
});

const publicImporters = cases.filter((item) => item.name !== "Crossref" && existsSync(resolve(root, item.script)));

for (const { name, path, records, script, routes } of publicImporters) {
  test(`${name}: a failing source leaves the snapshot untouched`, async () => {
    await workspace(async ({ json, importFrom }) => {
      const manifest = await json(`${path}/manifest.json`);
      const rows = await json(`${path}/${records}`);
      const unavailable = (await routes(rows, manifest)).map((route) => ({ ...route, status: 404 }));
      const result = await importFrom(script, unavailable);
      assert.notEqual(result.status, 0);
      assert.match(result.stderr, /HTTP 404/);
      assert.deepEqual(await json(`${path}/manifest.json`), manifest);
      assert.deepEqual(await json(`${path}/${records}`), rows);
    });
  });
}

for (const { name, path, records, script, routes } of publicImporters.filter((item) => ["GeoNames cities", "ILOSTAT"].includes(item.name))) {
  test(`${name}: a truncated response does not replace a larger snapshot`, async () => {
    await workspace(async ({ json, importFrom }) => {
      const manifest = await json(`${path}/manifest.json`);
      const rows = await json(`${path}/${records}`);
      const result = await importFrom(script, await routes(rows.slice(0, Math.floor(rows.length / 2)), manifest));
      assert.notEqual(result.status, 0);
      assert.match(result.stderr, /the snapshot was not changed/);
      assert.deepEqual(await json(`${path}/manifest.json`), manifest);
    });
  });
}

test("GeoNames cities: coordinates and population out of range are refused before the snapshot changes", async () => {
  for (const [name, change] of [["latitude 999", (row) => { row.latitude = 999; }], ["longitude -181", (row) => { row.longitude = -181; }],
    ["negative population", (row) => { row.population = -1; }], ["fractional population", (row) => { row.population = 1.5; }]]) {
    await workspace(async ({ json, importFrom }) => {
      const rows = await json(`${paths.cities}/cities.json`);
      const before = await json(`${paths.cities}/manifest.json`);
      change(rows[0]);
      const result = await importFrom("sources/geonames/import-cities.mjs", citiesRoutes(rows, committedDivisions()));
      assert.notEqual(result.status, 0, name);
      assert.match(result.stderr, /out of range/, name);
      assert.deepEqual(await json(`${paths.cities}/manifest.json`), before, name);
    });
  }
});

test("GeoNames admin1: malformed or duplicate division rows are refused, and the validator rejects a changed division", async () => {
  for (const [name, change, message] of [
    ["code without a dot", (rows) => { rows[0].code = "BR22"; }, /Malformed GeoNames admin1 row/],
    ["non-numeric GeoNames ID", (rows) => { rows[0].geoNamesId = "x"; }, /Malformed GeoNames admin1 row/],
    ["duplicate code", (rows) => { rows[1].code = rows[0].code; }, /not unique/],
  ]) {
    await workspace(async ({ json, importFrom }) => {
      const before = await json(`${paths.cities}/manifest.json`);
      const divisions = committedDivisions();
      change(divisions);
      const result = await importFrom("sources/geonames/import-cities.mjs", citiesRoutes(await json(`${paths.cities}/cities.json`), divisions));
      assert.notEqual(result.status, 0, name);
      assert.match(result.stderr, message, name);
      assert.deepEqual(await json(`${paths.cities}/manifest.json`), before, name);
    });
  }
  await workspace(async ({ json, save, validate }) => {
    const divisions = await json(`${paths.cities}/divisions.json`);
    divisions[0].name = "Renamed";
    await save(`${paths.cities}/divisions.json`, divisions);
    const result = validate("global-datasets.mjs");
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /administrative division hash/);
  });
});

test("GeoNames cities: the validator rejects a snapshot with an impossible coordinate", async () => {
  await workspace(async ({ json, save, validate }) => {
    const rows = await json(`${paths.cities}/cities.json`);
    succeeded(validate("global-datasets.mjs"));
    rows[0].latitude = 999;
    // Keep the content and version hashes consistent, so that only the coordinate rule can reject it.
    const manifest = await json(`${paths.cities}/manifest.json`);
    manifest.contentSha256 = createHash("sha256").update(JSON.stringify(rows)).digest("hex");
    manifest.versionHash = createHash("sha256").update(JSON.stringify({ contentSha256: manifest.contentSha256, divisionsSha256: manifest.divisionsSha256, ...(manifest.factsSha256 ? { factsSha256: manifest.factsSha256 } : {}) })).digest("hex");
    await save(`${paths.cities}/cities.json`, rows);
    await save(`${paths.cities}/manifest.json`, manifest);
    const result = validate("global-datasets.mjs");
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /invalid city record/);
  });
});

test("PTAX: a closing bulletin that buys above its sell rate is refused and the snapshot is kept", async () => {
  await workspace(async ({ json, importFrom }) => {
    const rows = await json(`${paths.ptax}/observations.json`);
    const before = await json(`${paths.ptax}/manifest.json`);
    rows[0].rateBuy = rows[0].rateSell * 2;
    const result = await importFrom("sources/bcb/import-ptax.mjs", ptaxRoutes(rows, ptaxCurrencies));
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /buy above sell/);
    assert.deepEqual(await json(`${paths.ptax}/manifest.json`), before);
  });
});

// A stored (uncompressed) zip with one file, as GDELT publishes its daily events.
function storedZip(name, content) {
  const { crc32 } = zlibSync;
  const data = Buffer.from(content);
  const fileName = Buffer.from(name);
  const local = Buffer.alloc(30); local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt32LE(crc32(data), 14);
  local.writeUInt32LE(data.length, 18); local.writeUInt32LE(data.length, 22); local.writeUInt16LE(fileName.length, 26);
  const central = Buffer.alloc(46); central.writeUInt32LE(0x02014b50, 0); central.writeUInt16LE(20, 4); central.writeUInt16LE(20, 6); central.writeUInt32LE(crc32(data), 16);
  central.writeUInt32LE(data.length, 20); central.writeUInt32LE(data.length, 24); central.writeUInt16LE(fileName.length, 28);
  const centralOffset = local.length + fileName.length + data.length;
  const end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(1, 8); end.writeUInt16LE(1, 10);
  end.writeUInt32LE(central.length + fileName.length, 12); end.writeUInt32LE(centralOffset, 16);
  return Buffer.concat([local, fileName, data, central, fileName, end]);
}

test("weekly trends: sums the week, drops non-articles, maps GDELT FIPS codes, compares with four weeks and is stable on a rerun", available("sources/trends/import-weekly-trends.mjs"), async () => {
  await workspace(async ({ json, importFrom, validate, directory }) => {
    const path = "datasets/trends/weekly-trends";
    // A first import: the committed snapshot would refuse a fixture this small as a shrunken source.
    await rm(join(directory, path), { recursive: true, force: true });
    const siteinfo = { query: { general: { mainpage: "Main Page" }, namespaces: { 0: { id: 0, name: "" }, [-1]: { id: -1, name: "Special", canonical: "Special" }, 4: { id: 4, name: "Wikipedia", canonical: "Project" } }, namespacealiases: [{ id: 4, alias: "WP" }] } };
    const top = { items: [{ articles: [{ article: "Main_Page", views: 9e6 }, { article: "Special:Search", views: 8e6 }, { article: "WP:About", views: 7e6 }, { article: "Rio_de_Janeiro", views: 300 }, { article: "São_Paulo", views: 200 }] }] };
    const brazil = { items: [{ articles: [{ project: "pt.wikipedia", article: "Pelé", views_ceil: 1000 }, { project: "en.wiktionary", article: "word", views_ceil: 5000 }, { project: "en.wikipedia", article: "Brazil", views_ceil: 400 }] }] };
    // GDELT columns used: 33 NumArticles, 34 AvgTone, 51 ActionGeo_CountryCode (FIPS: BR is Brazil, GM is Germany).
    const event = (fips, articles, tone) => Object.assign(Array(58).fill(""), { 33: String(articles), 34: String(tone), 51: fips }).join("\t");
    const events = [...Array(6000).fill(event("BR", 2, -1)), ...Array(4000).fill(event("GM", 1, 4)), event("XX", 50, 0)].join("\n");
    // The four weeks before: Brazil half as covered, Germany more.
    const earlier = [...Array(3000).fill(event("BR", 2, 0)), ...Array(7000).fill(event("GM", 1, 0))].join("\n");
    // Per-article daily views, one day in each of the five weeks (16 Nov to 20 Dec 2026).
    const daily = (values) => JSON.stringify({ items: ["20261116", "20261123", "20261130", "20261207", "20261214"].map((day, index) => ({ timestamp: `${day}00`, views: values[index] })).filter((item) => item.views) });
    const referenceDays = ["14", "15", "16", "17", "18", "19", "20"].map((day) => ({ match: [`data.gdeltproject.org/events/202612${day}.`], body: storedZip("events.CSV", events) }));
    const countryInfo = "#ISO\tISO3\tISO-Numeric\tfips\tCountry\nBR\tBRA\t076\tBR\tBrazil\nDE\tDEU\t276\tGM\tGermany\n";
    const routes = [
      { match: ["/w/api.php", "siteinfo"], body: JSON.stringify(siteinfo) },
      { match: ["/top-per-country/BR/"], body: JSON.stringify(brazil) },
      { match: ["/top-per-country/"], body: "{}", status: 404 },
      { match: ["/pageviews/top/"], body: JSON.stringify(top) },
      { match: ["/per-article/ja.wikipedia/", "S%C3%A3o_Paulo"], body: "{}", status: 404 },
      { match: ["/per-article/", "Rio_de_Janeiro/daily/20261116/20261220"], body: daily([100, 100, 100, 100, 400]) },
      { match: ["/per-article/"], body: daily([0, 0, 0, 0, 50]) },
      { match: ["countryInfo.txt"], body: countryInfo },
      ...referenceDays,
      { match: ["data.gdeltproject.org/events/"], body: storedZip("events.CSV", earlier) },
    ];
    Object.assign(process.env, { PANORAMA_TRENDS_TODAY: "2026-12-23T10:00:00Z", PANORAMA_TRENDS_PACE_MS: "0" });
    try {
      succeeded(await importFrom("sources/trends/import-weekly-trends.mjs", routes));
      const manifest = await json(`${path}/manifest.json`);
      const observations = await json(`${path}/observations.json`);
      assert.deepEqual(manifest.referencePeriod, { from: "2026-12-14", to: "2026-12-20" });
      assert.deepEqual(observations.filter((row) => row.id.startsWith("language:pt:")).map(({ title, views, url, weeklyViews, baselineRatio }) => ({ title, views, url, weeklyViews, baselineRatio })), [
        { title: "Rio de Janeiro", views: 2100, url: "https://pt.wikipedia.org/wiki/Rio_de_Janeiro", weeklyViews: [100, 100, 100, 100, 400], baselineRatio: 4 },
        { title: "São Paulo", views: 1400, url: "https://pt.wikipedia.org/wiki/S%C3%A3o_Paulo", weeklyViews: [0, 0, 0, 0, 50], baselineRatio: null },
      ]);
      assert.deepEqual(observations.find((row) => row.id === "language:ja:2").weeklyViews, null, "an article without daily views has no series");
      assert.ok(!observations.some((row) => "article" in row), "the raw title used for requests is not stored");
      assert.deepEqual(observations.filter((row) => row.scope === "country").map(({ id, project, title, views }) => ({ id, project, title, views })), [
        { id: "country:BR:1", project: "pt.wikipedia", title: "Pelé", views: 7000 },
        { id: "country:BR:2", project: "en.wikipedia", title: "Brazil", views: 2800 },
      ]);
      assert.deepEqual(await json(`${path}/news.json`), [
        { countryCode: "BR", countryId: observations.find((row) => row.countryCode === "BR").countryId, events: 42000, articles: 84000, averageTone: -1, weeklyArticles: [42000, 42000, 42000, 42000, 84000], baselineRatio: 2 },
        { countryCode: "DE", countryId: (await json("datasets/geography/global-countries/countries.json")).find((country) => country.codes.iso2 === "DE").id, events: 28000, articles: 28000, averageTone: 4, weeklyArticles: [49000, 49000, 49000, 49000, 28000], baselineRatio: 0.57 },
      ]);
      succeeded(validate("weekly-trends.mjs"));
      succeeded(validate("dataset-redistribution.mjs"));
      succeeded(await importFrom("sources/trends/import-weekly-trends.mjs", routes));
      const rerun = await json(`${path}/manifest.json`);
      for (const field of ["datasetVersion", "contentSha256", "newsSha256", "versionHash", "createdAt", ...distributionFields]) assert.deepEqual(rerun[field], manifest[field], field);
    } finally {
      delete process.env.PANORAMA_TRENDS_TODAY;
      delete process.env.PANORAMA_TRENDS_PACE_MS;
    }
  });
});

test("Brazilian area codes: Latin-1 file, codes that cross a state border, stable rerun and a changed header refused", available("sources/anatel/import-area-codes.mjs"), async () => {
  await workspace(async ({ json, importFrom, validate, directory }) => {
    const path = "datasets/geography/br-area-codes";
    await rm(join(directory, path), { recursive: true, force: true });
    // 67 codes over 27 states, 5,100 municipalities; 61 also reaches Goiás, as in Anatel's file.
    const states = ["AC", "AL", "AP", "AM", "BA", "CE", "DF", "ES", "GO", "MA", "MT", "MS", "MG", "PA", "PB", "PR", "PE", "PI", "RJ", "RN", "RS", "RO", "RR", "SC", "SP", "SE", "TO"];
    const codes = Array.from({ length: 67 }, (_, index) => String(11 + index + Math.floor(index / 9)));
    const rows = Array.from({ length: 5100 }, (_, index) => {
      const code = codes[index % codes.length];
      const uf = code === "61" ? (index % 2 ? "DF" : "GO") : states[index % states.length];
      return `${String(1100000 + index).padStart(7, "0")};${uf};MUNICÍPIO ${index};${code}`;
    });
    const file = (header) => Buffer.from([header, ...rows].join("\r\n"), "latin1");
    const routes = [{ match: ["anatel.gov.br/dadosabertos/PDA/Codigo_Nacional/PGCN.csv"], body: file("Código IBGE;UF;MUNICiPIO;CoDIGO_NACIONAL") }];
    succeeded(await importFrom("sources/anatel/import-area-codes.mjs", routes));
    const manifest = await json(`${path}/manifest.json`);
    const areaCodes = await json(`${path}/area-codes.json`);
    assert.equal(areaCodes.length, 67);
    assert.equal(manifest.counts.municipalities, 5100);
    assert.deepEqual(areaCodes.find((row) => row.areaCode === "61").states.map((state) => state.isoCode).sort(), ["BR-DF", "BR-GO"]);
    assert.ok(!JSON.stringify(areaCodes).includes("MUNIC"), "municipality names and codes stay out of the snapshot");
    succeeded(validate("br-area-codes.mjs"));
    succeeded(validate("dataset-redistribution.mjs"));
    succeeded(await importFrom("sources/anatel/import-area-codes.mjs", routes));
    const rerun = await json(`${path}/manifest.json`);
    for (const field of ["datasetVersion", "contentSha256", "createdAt", ...distributionFields]) assert.deepEqual(rerun[field], manifest[field], field);
    const changed = await importFrom("sources/anatel/import-area-codes.mjs", [{ ...routes[0], body: file("IBGE;UF;MUNICIPIO;DDD") }]);
    assert.notEqual(changed.status, 0);
    assert.match(changed.stderr, /changed the columns/);
  });
});

test("baselineRatio compares the last week with the average of the ones before, and refuses gaps", () => {
  assert.equal(baselineRatio([1, 2, 3, 4, 5]), 2);
  assert.equal(baselineRatio([3, 3, 3, 3, 1]), 0.33);
  assert.equal(baselineRatio([10, 10, 10, 10, 0]), 0);
  // A week with no views before is a gap, not a zero: no ratio rather than "2.27×" for an article whose views fell.
  for (const weekly of [[10, 0, 0, 0, 0], [0, 0, 0, 175658, 99571], [0, 0, 0, 0, 0], [0, 0, 0, 0, 9], [5], null, [1, null, 1, 1, 1], [1, 1, 1, 1, null], [1, 1, 1, 1, Number.NaN]]) {
    assert.equal(baselineRatio(weekly), null, JSON.stringify(weekly));
  }
});

test("trend weeks run Monday to Sunday in UTC and cross the year boundary", () => {
  assert.equal(trendWeek(new Date("2026-12-20T23:59:00Z")).to, "2026-12-13", "on Sunday the current week is still incomplete");
  assert.equal(trendWeek(new Date("2026-12-21T00:00:00Z")).to, "2026-12-20");
  const newYear = trendWeek(new Date("2027-01-04T12:00:00Z"));
  assert.deepEqual([newYear.from, newYear.to], ["2026-12-28", "2027-01-03"]);
  const weeks = trendWeeks(trendWeek(new Date("2027-01-06T12:00:00Z")), 5);
  assert.deepEqual([weeks[0][0], weeks.at(-1).at(-1)], ["2026-11-30", "2027-01-03"]);
  assert.ok(weeks.every((days) => days.length === 7));
});

test("reviewed terms compare as a set: importers may list the same sources in another order", () => {
  const source = (name, license) => ({ name, license, licenseUrl: `https://example.org/${name}` });
  const reviewed = { id: "x", sources: [source("A", "CC0"), source("B", "CC BY 4.0")], redistribution: { status: "conditional" }, rightsReview: { status: "conditional" } };
  const reordered = withDistributionMetadata(reviewed, { id: "x", sources: [source("B", "CC BY 4.0"), source("A", "CC0")] });
  assert.deepEqual(reordered.rightsReview, reviewed.rightsReview);
  assert.throws(() => withDistributionMetadata(reviewed, { id: "x", sources: [source("A", "CC0"), source("B", "CC BY-SA 4.0")] }), /source terms differ/);
});
