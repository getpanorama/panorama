// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { execFileSync, spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const packageRoot = resolve(root, "package.json");
const packageManifest = JSON.parse(await readFile(packageRoot, "utf8"));
const temporary = await mkdtemp(join(tmpdir(), "panorama-external-consumer-"));
const packageCopy = join(temporary, "package");
const consumer = join(temporary, "consumer");
try {
  await mkdir(packageCopy, { recursive: true });
  await mkdir(consumer, { recursive: true });
  await cp(packageRoot, join(packageCopy, "package.json"));
  // Copy what npm would pack: the listed paths, minus the "!"-negated ones.
  for (const listedPath of packageManifest.files ?? []) {
    if (listedPath.startsWith("!")) continue;
    await cp(resolve(root, listedPath), resolve(packageCopy, listedPath), { recursive: true });
  }
  for (const listedPath of (packageManifest.files ?? []).filter((path) => path.startsWith("!"))) {
    await rm(resolve(packageCopy, listedPath.slice(1)), { recursive: true, force: true });
  }
  await writeFile(join(consumer, "package.json"), JSON.stringify({ name: "panorama-consumer-check", private: true, type: "module" }));

  execFileSync("npm", ["install", "--offline", "--ignore-scripts", "--no-audit", "--no-fund", packageCopy], {
    cwd: consumer, stdio: "inherit",
  });

  const consumerCheck = `
    import assert from "node:assert/strict";
    import * as root from "@getpanorama/data";
    import * as countries from "@getpanorama/data/global/countries";
    import * as cities from "@getpanorama/data/global/cities";
    import * as all from "@getpanorama/data/all";
    assert.deepEqual(Object.keys(root).sort(), ["getDataset", "getSchemaCatalog", "listDatasets"]);
    assert.equal(countries.getCountry("BR")?.codes.iso3, "BRA");
    assert.ok(cities.getCitiesByCountry("BR").length > 0);
    assert.equal(all.getCountry("BR")?.id, countries.getCountry("BR")?.id);
    assert.equal(root.getDataset("global-countries")?.schema.version, root.getSchemaCatalog().schemaVersion);
    assert.equal(Object.keys(JSON.parse(await (await import("node:fs/promises")).readFile(new URL("./node_modules/@getpanorama/data/package.json", import.meta.url), "utf8")).dependencies ?? {}).length, 0);
  `;
  execFileSync(process.execPath, ["--input-type=module", "-e", consumerCheck], { cwd: consumer, stdio: "inherit" });

  const runtimeSubpathCheck = `
    import assert from "node:assert/strict";
    const manifest = JSON.parse(await (await import("node:fs/promises")).readFile(new URL("./node_modules/@getpanorama/data/package.json", import.meta.url), "utf8"));
    // String exports are files (flag images, package.json), not modules: check that they resolve to a real file.
    for (const [key, target] of Object.entries(manifest.exports)) if (typeof target === "string") {
      const file = (await import("node:url")).fileURLToPath(import.meta.resolve("@getpanorama/data" + key.slice(1).replace("*", "br.svg")));
      await (await import("node:fs/promises")).access(file);
    }
    for (const key of Object.keys(manifest.exports).filter((key) => typeof manifest.exports[key] !== "string")) {
      const specifier = key === "." ? "@getpanorama/data" : "@getpanorama/data" + key.slice(1);
      const module = await import(specifier);
      assert.ok(module && typeof module === "object", specifier);
    }
  `;
  execFileSync(process.execPath, ["--input-type=module", "-e", runtimeSubpathCheck], { cwd: consumer, stdio: "inherit" });
  // require() loads the same ES modules through each subpath's "default" condition (Node.js 20.19+ and 22.12+).
  const moduleExports = Object.keys(packageManifest.exports).filter((key) => typeof packageManifest.exports[key] !== "string");
  const requireCheck = `for (const key of ${JSON.stringify(moduleExports)}) require(key === "." ? "@getpanorama/data" : "@getpanorama/data" + key.slice(1));`;
  const commonJs = spawnSync(process.execPath, ["--no-warnings", "-e", requireCheck], { cwd: consumer, encoding: "utf8" });
  assert.equal(commonJs.status, 0, `require() of every subpath must work: ${commonJs.stderr}`);

  const typecheck = `
    import type { PublicDataset, PublicSchemaCatalog } from "@getpanorama/data";
    import type { CountryOrArea } from "@getpanorama/data/global/countries";
    import type { CountryOrArea as CountryDataType } from "@getpanorama/data/global/data";
    import type { GlobalDatasetManifest as CountryManifestType } from "@getpanorama/data/global/data";
    import type { GlobalCity } from "@getpanorama/data/global/cities";
    import type { CurrencyQuote } from "@getpanorama/data/economics/ptax";
    import type { EuropeanRegionalPopulationObservation } from "@getpanorama/data/europe";
    import type { EuropeanRegionalPopulationManifest } from "@getpanorama/data/europe";
    import type { PublicDataset as AggregatedDataset } from "@getpanorama/data/all";
    import { getCountry } from "@getpanorama/data/global/countries";
    import { getCitiesByCountry } from "@getpanorama/data/global/cities";
    import { getCurrencyQuotes } from "@getpanorama/data/economics/ptax";
    import { getEuropeanRegionalPopulation } from "@getpanorama/data/europe";
    import { getDataset, getSchemaCatalog } from "@getpanorama/data";
    type Mutable<T> = T extends readonly (infer Item)[]
      ? Mutable<Item>[]
      : T extends object
        ? { -readonly [Key in keyof T]: Mutable<T[Key]> }
        : T;
    const country: CountryOrArea | undefined = getCountry("BR");
    const city: GlobalCity | undefined = getCitiesByCountry("BR")[0];
    const quote: CurrencyQuote | undefined = getCurrencyQuotes("USD")[0];
    const region: EuropeanRegionalPopulationObservation | undefined = getEuropeanRegionalPopulation("DE")[0];
    const dataset: PublicDataset | undefined = getDataset("global-countries");
    const schema: PublicSchemaCatalog = getSchemaCatalog();
    const aggregateDataset: AggregatedDataset | undefined = dataset;
    const countryDataType: CountryDataType | undefined = country;
    const editableCountry = structuredClone(country!) as Mutable<CountryOrArea>;
    editableCountry.names.geoNames = "Local application label";
    const countryManifest: CountryManifestType = (await import("@getpanorama/data/global/data")).countriesManifest;
    const europeManifest: EuropeanRegionalPopulationManifest = (await import("@getpanorama/data/europe")).europeanRegionalPopulationManifest;
    // Always-present fields need no "!" under strict mode, and any string still reaches getDataset.
    const zone: string | undefined = country?.timeZones[0];
    const cityZone: string | undefined = city?.timezone;
    const anyId: string = String(Math.random());
    const unknownDataset: PublicDataset | undefined = getDataset(anyId);
    void [zone, cityZone, unknownDataset];
    void [country, city, quote, region, dataset, schema, aggregateDataset, countryDataType, countryManifest, europeManifest, editableCountry];
    // @ts-expect-error snapshots are readonly by contract
    country.name = "mutation";
  `;
  const typeImports = moduleExports.map((key, index) => {
    const specifier = key === "." ? "@getpanorama/data" : `@getpanorama/data${key.slice(1)}`;
    return `import * as exportPath${index} from ${JSON.stringify(specifier)}; void exportPath${index};`;
  }).join("\n");
  await writeFile(join(consumer, "consumer.ts"), `${typecheck}\n${typeImports}\n`);
  // The types are emitted by the current compiler but must still work for users on the oldest TypeScript we support.
  const floor = JSON.parse(await readFile(resolve(root, "node_modules/typescript-5.0/package.json"), "utf8")).version;
  assert.match(floor, /^5\.0\./, `the oldest supported compiler must stay TypeScript 5.0, not ${floor}`);
  for (const compiler of ["typescript", "typescript-5.0"]) {
    execFileSync(process.execPath, [resolve(root, `node_modules/${compiler}/bin/tsc`),
      "--noEmit", "--strict", "--target", "ES2022", "--module", "NodeNext", "--moduleResolution", "NodeNext", "consumer.ts"], {
      cwd: consumer, stdio: "inherit",
    });
  }
  // Projects still on TypeScript's legacy "node" (node10) resolution, the default for "module": "commonjs" before
  // TypeScript 5.x node16 configs, ignore "exports"; the "typesVersions" fallback must give every subpath its types.
  // TypeScript 7 removed node10 resolution, so only the 5.0 compiler checks it.
  await writeFile(join(consumer, "consumer-node10.ts"), `${typeImports}
    import { getCountry } from "@getpanorama/data/global/countries";
    import { getCountryName } from "@getpanorama/data/global/names";
    import type { CountryOrArea } from "@getpanorama/data/global/countries";
    import type { PublicDataset } from "@getpanorama/data";
    const country: CountryOrArea | undefined = getCountry("BR");
    const name: Promise<string | undefined> = getCountryName("BR", "pt-BR");
    const dataset: PublicDataset | undefined = undefined;
    void [country, name, dataset];
  `);
  for (const module of ["commonjs", "es2022"]) {
    execFileSync(process.execPath, [resolve(root, "node_modules/typescript-5.0/bin/tsc"),
      "--noEmit", "--strict", "--target", "ES2022", "--module", module, "--moduleResolution", "node", "consumer-node10.ts"], {
      cwd: consumer, stdio: "inherit",
    });
  }

  const exportPath = join(consumer, "countries.json");
  const cli = resolve(consumer, "node_modules/.bin/panorama");
  execFileSync(cli, ["export", "global-countries", "--format", "json", "--output", exportPath], { cwd: consumer, stdio: "inherit" });
  const output = JSON.parse(await readFile(exportPath, "utf8"));
  const provenance = JSON.parse(await readFile(`${exportPath}.meta.json`, "utf8"));
  assert.ok(Array.isArray(output) && output.length > 0);
  assert.equal(provenance.dataset.id, "global-countries");
  console.log("Isolated consumer install, public imports, and CLI provenance export passed.");
} finally {
  await rm(temporary, { recursive: true, force: true });
}
