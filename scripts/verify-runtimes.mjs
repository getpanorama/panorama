// SPDX-License-Identifier: Apache-2.0
// Installs the public package as a consumer would and runs one query script under other runtimes:
// `node scripts/verify-runtimes.mjs bun deno browser-bundle bun-build node`. Each name must be installed; none is a dependency.
// `node` runs the script with the Node.js that runs this file (CI switches to the oldest supported versions), and from
// Node 20.19 a CommonJS script that loads the package with require().
import { execFileSync } from "node:child_process";
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const runtimes = process.argv.slice(2);
const known = ["bun", "deno", "browser-bundle", "bun-build", "node"];
if (!runtimes.length || runtimes.some((name) => !known.includes(name))) throw new Error(`usage: verify-runtimes.mjs ${known.join(" | ")}...`);

const smoke = `
import { getCountry, searchCountries } from "@getpanorama/data/global/countries";
import { getCitiesByCountry } from "@getpanorama/data/global/cities";
import { loadCities } from "@getpanorama/data/global/cities/load";
import { getCountryBoundary } from "@getpanorama/data/global/boundaries";
import { getCurrencyQuotes, getCurrencyQuoteHistory } from "@getpanorama/data/economics/ptax";
import { getEuropeanRegionalPopulation } from "@getpanorama/data/europe";
import { getCountryName, findCountryCodeByName } from "@getpanorama/data/global/names";
import { getNewsAttention, getWikipediaTrends } from "@getpanorama/data/trends";
import { listDatasets } from "@getpanorama/data";
const check = (condition, message) => { if (!condition) throw new Error(message); };
check(getCountry("BR")?.codes.iso3 === "BRA", "country lookup");
check(searchCountries("brasil", { locale: "pt-BR" }).some((country) => country.codes.iso2 === "BR"), "Portuguese search");
check(getCitiesByCountry("BR").length > 100, "cities");
const portugal = await loadCities("PT");
check(portugal.length > 0 && portugal.length === getCitiesByCountry("PT").length, "cities loaded on demand");
check(getCountryBoundary("BR")?.geometry.type === "Polygon", "country boundary");
check(getCurrencyQuotes("USD").length === 1, "latest PTAX quote");
check(getCurrencyQuoteHistory("USD").length > 200, "PTAX history");
check(getEuropeanRegionalPopulation().length > 0, "Eurostat regions");
check(listDatasets().length >= 5, "catalog");
check(getWikipediaTrends("en").length > 10 && getNewsAttention().length > 100, "weekly trends");
check(await getCountryName("DE", "ja") === "ドイツ" && await findCountryCodeByName("Alemanha", "pt-BR") === "DE", "country names in other languages");
check(Object.isFrozen(getCountry("BR")), "records are frozen");
console.log("panorama smoke ok");
`;

const manifest = JSON.parse(await readFile(join(root, "package.json"), "utf8"));
const temporary = await mkdtemp(join(tmpdir(), "panorama-runtimes-"));
try {
  const packageCopy = join(temporary, "package");
  const consumer = join(temporary, "consumer");
  await mkdir(packageCopy, { recursive: true });
  await mkdir(consumer, { recursive: true });
  await cp(join(root, "package.json"), join(packageCopy, "package.json"));
  // Copy what npm would pack: the listed paths, minus the "!"-negated ones.
  for (const path of (manifest.files ?? []).filter((entry) => !entry.startsWith("!"))) await cp(resolve(root, path), resolve(packageCopy, path), { recursive: true });
  for (const path of (manifest.files ?? []).filter((entry) => entry.startsWith("!"))) await rm(resolve(packageCopy, path.slice(1)), { recursive: true, force: true });
  await writeFile(join(consumer, "package.json"), JSON.stringify({ name: "panorama-runtime-check", private: true, type: "module" }));
  execFileSync("npm", ["install", "--offline", "--ignore-scripts", "--no-audit", "--no-fund", packageCopy], { cwd: consumer, stdio: "inherit" });
  await writeFile(join(consumer, "smoke.mjs"), smoke);
  await writeFile(join(consumer, "smoke.cjs"), `const { getCountry } = require("@getpanorama/data/global/countries");
const { getCountryName } = require("@getpanorama/data/global/names");
getCountryName("BR", "fr").then((name) => { if (getCountry("BR")?.codes.iso3 !== "BRA" || name !== "Brésil") throw new Error("require"); console.log("panorama require ok"); });
`);

  const commands = {
    bun: ["bun", ["smoke.mjs"]],
    // Deno reads the package from node_modules, as a project with a package.json does.
    deno: ["deno", ["run", "--allow-read", "--allow-env", "smoke.mjs"]],
  };
  // The bundle check deletes node_modules, so it runs last.
  for (const name of [...runtimes].sort((a, b) => Number(a === "bun-build") - Number(b === "bun-build"))) {
    let output;
    if (name === "browser-bundle") {
      // A front-end bundle: no Node built-ins may leak in, and it must run with Web APIs only (Deno, no permissions).
      execFileSync("bun", ["build", "smoke.mjs", "--target=browser", "--outfile=browser/smoke.js"], { cwd: consumer, stdio: ["ignore", "ignore", "inherit"] });
      const bundle = await readFile(join(consumer, "browser/smoke.js"), "utf8");
      if (/["']node:/.test(bundle)) throw new Error("browser-bundle: the bundle imports a Node built-in");
      output = execFileSync("deno", ["run", "--no-prompt", "--no-config", "browser/smoke.js"], { cwd: consumer, encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] });
      // Tree-shaking ("sideEffects": false): one function from /all must cost what the same import from its subpath costs,
      // not the whole package. Compared against the subpath, so the check needs no byte limit to maintain.
      const bundleSize = async (name, specifier) => {
        await writeFile(join(consumer, `${name}.mjs`), `import { getCountry } from "${specifier}";\nconsole.log(getCountry("BR")?.codes.iso2);\n`);
        execFileSync("bun", ["build", `${name}.mjs`, "--target=browser", "--minify", `--outfile=browser/${name}.js`], { cwd: consumer, stdio: ["ignore", "ignore", "inherit"] });
        return (await readFile(join(consumer, `browser/${name}.js`))).length;
      };
      const viaAll = await bundleSize("shake-all", "@getpanorama/data/all");
      const viaSubpath = await bundleSize("shake-countries", "@getpanorama/data/global/countries");
      if (viaAll > viaSubpath * 1.1) throw new Error(`browser-bundle: getCountry from /all bundles ${viaAll} bytes, from /global/countries ${viaSubpath}; tree-shaking is not working`);
    } else if (name === "node") {
      output = execFileSync(process.execPath, ["smoke.mjs"], { cwd: consumer, encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] });
      const [major, minor] = process.versions.node.split(".").map(Number);
      if (major > 20 || (major === 20 && minor >= 19)) {
        const required = execFileSync(process.execPath, ["--no-warnings", "smoke.cjs"], { cwd: consumer, encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] });
        if (!required.includes("panorama require ok")) throw new Error(`node: the require() script did not finish:\n${required}`);
      }
      const listing = execFileSync(process.execPath, ["node_modules/@getpanorama/data/dist-public/panorama.mjs", "datasets"], { cwd: consumer, encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] });
      if (!listing.includes("global-countries")) throw new Error(`node: the CLI did not list the datasets:\n${listing}`);
      const mcpInput = [{ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "check", version: "0" } } },
        { jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "get_country", arguments: { country: "BR", language: "ja" } } }].map((message) => JSON.stringify(message)).join("\n");
      const mcp = execFileSync(process.execPath, ["node_modules/@getpanorama/data/dist-public/panorama.mjs", "mcp"], { cwd: consumer, encoding: "utf8", input: `${mcpInput}\n` });
      if (!mcp.includes("ブラジル")) throw new Error(`node: the MCP server did not answer:\n${mcp}`);
    } else if (name === "bun-build") {
      // Bun's bundler inlines the JSON snapshots; the bundle must then run on Node without node_modules.
      execFileSync("bun", ["build", "smoke.mjs", "--target=node", "--outfile=bundle/smoke.mjs"], { cwd: consumer, stdio: ["ignore", "ignore", "inherit"] });
      await rm(join(consumer, "node_modules"), { recursive: true, force: true });
      output = execFileSync(process.execPath, ["bundle/smoke.mjs"], { cwd: consumer, encoding: "utf8" });
    } else {
      output = execFileSync(commands[name][0], commands[name][1], { cwd: consumer, encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] });
    }
    if (!output.includes("panorama smoke ok")) throw new Error(`${name}: the smoke script did not finish:\n${output}`);
    console.log(`${name === "node" ? `node ${process.version}` : name}: ok`);
  }
} finally {
  await rm(temporary, { recursive: true, force: true });
}
