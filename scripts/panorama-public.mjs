#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
import { readFile } from "node:fs/promises";
import { basename, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const runningFromCheckout = basename(import.meta.dirname) === "scripts";
const root = runningFromCheckout ? resolve(import.meta.dirname, "..") : import.meta.dirname;
const apiPath = runningFromCheckout ? resolve(root, "dist-public/src/public.js") : resolve(root, "src/public.js");
const cliPath = runningFromCheckout ? resolve(root, "scripts/panorama-public-cli.mjs") : resolve(root, "panorama-cli.mjs");
const [api, cli] = await Promise.all([import(pathToFileURL(apiPath)), import(pathToFileURL(cliPath))]);
const datasetModules = {
  "global-countries": ["src/global/country-data.js", "countries", "countriesManifest"],
  "global-cities": ["src/global/cities.js", "cities", "citiesManifest"],
  "bcb-ptax": ["src/economics/ptax.js", "currencyQuotes", "currencyQuotesManifest"],
  "eurostat-nuts3-population": ["src/europe/data.js", "europeanRegionalPopulation", "europeanRegionalPopulationManifest"],
};
const loadDataset = async (id) => {
  const entry = datasetModules[id];
  if (!entry) return undefined;
  const [modulePath, recordsName, manifestName] = entry;
  const module = await import(pathToFileURL(resolve(root, modulePath)));
  return { records: module[recordsName], manifest: module[manifestName] };
};
const { version } = JSON.parse(await readFile(resolve(root, runningFromCheckout ? "package.json" : "../package.json"), "utf8"));
// A reader such as `head` may close the pipe early; that is not a CLI failure.
process.stdout.on("error", (error) => {
  if (error.code === "EPIPE") process.exit(0);
  throw error;
});
process.exitCode = await cli.runPublicCli({ args: process.argv.slice(2), api, loadDataset, version });
