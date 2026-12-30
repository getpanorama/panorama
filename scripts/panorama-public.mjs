#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
import { readFile } from "node:fs/promises";
import { basename, dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

// The data modules use JSON import attributes, which older Node.js cannot even parse ("Unexpected token 'with'"):
// say what to do before loading any of them. This file itself stays parseable on old versions.
const [major, minor] = process.versions.node.split(".").map(Number);
if (major < 18 || (major === 18 && minor < 20)) {
  process.stderr.write(`Panorama needs Node.js 18.20 or later; this is ${process.versions.node}. Install the LTS version from https://nodejs.org\n`);
  process.exit(1);
}
// Not import.meta.dirname: it needs Node 20.11, and the package supports Node 18.20.
const here = dirname(fileURLToPath(import.meta.url));
const runningFromCheckout = basename(here) === "scripts";
const root = runningFromCheckout ? resolve(here, "..") : here;
const apiPath = runningFromCheckout ? resolve(root, "dist-public/src/public.js") : resolve(root, "src/public.js");
const cliPath = runningFromCheckout ? resolve(root, "scripts/panorama-public-cli.mjs") : resolve(root, "panorama-cli.mjs");
const mcpPath = runningFromCheckout ? resolve(root, "scripts/panorama-public-mcp.mjs") : resolve(root, "panorama-mcp.mjs");
const moduleRoot = runningFromCheckout ? resolve(root, "dist-public") : root;
const loadModule = (path) => import(pathToFileURL(resolve(moduleRoot, path)));
const { version } = JSON.parse(await readFile(resolve(root, runningFromCheckout ? "package.json" : "../package.json"), "utf8"));
// `panorama mcp`: the MCP server owns stdin and stdout, so it starts before anything else writes to them.
if (process.argv[2] === "mcp" && process.argv.length > 3) {
  // Anything after "mcp" would otherwise be ignored while the server waits on stdin and the terminal looks frozen.
  const extra = process.argv[3];
  if (extra === "--help" || extra === "-h") process.stdout.write("Usage: panorama mcp\nStarts the Panorama MCP server on stdin and stdout, for AI assistants. It takes no options.\nSetup: https://getpanorama.github.io/docs/start/ai/\n");
  else { process.stderr.write(`Error: panorama mcp takes no arguments (got ${JSON.stringify(extra)}). Run panorama mcp --help.\n`); process.exitCode = 2; }
} else if (process.argv[2] === "mcp") {
  if (process.stdin.isTTY) process.stderr.write("panorama mcp: waiting for an MCP client on stdin (Ctrl+C to quit).\n");
  const { runPublicMcp } = await import(pathToFileURL(mcpPath));
  process.exitCode = await runPublicMcp({ load: loadModule, version });
} else {
  const [api, cli] = await Promise.all([import(pathToFileURL(apiPath)), import(pathToFileURL(cliPath))]);
  const datasetModules = {
    "global-countries": ["src/global/country-data.js", "countries", "countriesManifest", "geography"],
    "global-cities": ["src/global/cities.js", "cities", "citiesManifest", "geography"],
    "bcb-ptax": ["src/economics/ptax.js", "currencyQuotes", "currencyQuotesManifest", "economics"],
    "eurostat-nuts3-population": ["src/europe/data.js", "europeanRegionalPopulation", "europeanRegionalPopulationManifest", "demography"],
    "weekly-trends": ["src/trends/data.js", "wikipediaTrends", "weeklyTrendsManifest", "trends"],
    "br-area-codes": ["src/brazil/area-codes.js", "areaCodes", "areaCodesManifest", "geography"],
    "br-biomes": ["src/brazil/biomes.js", "stateBiomes", "biomesManifest", "geography"],
  };
  const loadDataset = async (id) => {
    const entry = datasetModules[id];
    if (!entry) return undefined;
    const [modulePath, recordsName, manifestName] = entry;
    const module = await loadModule(modulePath);
    return { records: module[recordsName], manifest: module[manifestName] };
  };
  // The manifest file alone, for the rights summary of `panorama datasets`, without loading any records.
  const readManifest = async (id) => {
    const entry = datasetModules[id];
    if (!entry) return undefined;
    const path = resolve(moduleRoot, "datasets", entry[3], id, "manifest.json");
    return JSON.parse(await readFile(path, "utf8"));
  };
  // The lookup commands use the MCP server's tools, with only the modules each one reads (see createToolApi).
  const loadLookup = async (eager) => {
    const { callTool, createToolApi } = await import(pathToFileURL(mcpPath));
    return { callTool, api: await createToolApi(loadModule, eager) };
  };
  // A reader such as `head` may close the pipe early; that is not a CLI failure.
  process.stdout.on("error", (error) => {
    if (error.code === "EPIPE") process.exit(0);
    process.stderr.write(`Error: could not write the output: ${error.message}\n`);
    process.exit(1);
  });
  // A closed stderr (the provenance line) must not turn a finished export into a failure.
  process.stderr.on("error", (error) => { if (error.code !== "EPIPE") throw error; });
  process.exitCode = await cli.runPublicCli({ args: process.argv.slice(2), api, loadDataset, readManifest, loadLookup, version });
}
