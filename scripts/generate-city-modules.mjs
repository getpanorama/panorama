// SPDX-License-Identifier: Apache-2.0
// Writes src/global/city-files.ts and src/global/city-loaders.ts from the place files, and the per-country division
// files with src/global/division-loaders.ts from divisions.json, src/global/country-records.json from countries.json, and
// the fact loaders (src/global/fact-loaders.ts) with the record orders their name files follow.
// With --check, only compares.
import { readFile, readdir, rm, writeFile, mkdir } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { cityFileCodes, cityModules, divisionDirectory, divisionGroups, divisionLoaderModule } from "../sources/shared/city-files.mjs";
import { divisionFactsDirectory, factLoaderModule, factLocales } from "../sources/shared/fact-files.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const check = process.argv.includes("--check");
const dataset = resolve(root, "datasets/geography/global-cities");
const modules = cityModules(await cityFileCodes(dataset));
const groups = divisionGroups(JSON.parse(await readFile(join(dataset, "divisions.json"), "utf8")));
const countries = JSON.parse(await readFile(resolve(root, "datasets/geography/global-countries/countries.json"), "utf8"));
const targets = {
  "src/global/country-records.json": `${JSON.stringify(compactCountries(countries))}\n`,
  "src/global/city-files.ts": modules.files,
  "src/global/city-loaders.ts": modules.loaders,
  "src/global/division-loaders.ts": divisionLoaderModule([...groups.keys()]),
  // The fact name files are lists aligned with these orders; the loaders read them to know which record is which.
  "src/global/country-codes.json": `${JSON.stringify(countries.map((country) => country.codes.iso2))}\n`,
  "src/global/division-codes.json": `${JSON.stringify([...groups.values()].flat().map((division) => division.code))}\n`,
  "src/global/fact-loaders.ts": factLoaderModule(factLocales, (await readdir(join(dataset, divisionFactsDirectory)).catch(() => [])).filter((name) => name.endsWith(".json")).map((name) => name.slice(0, -5))),
  ...Object.fromEntries([...groups].map(([code, rows]) => [`datasets/geography/global-cities/${divisionDirectory}/${code}.json`, `${JSON.stringify(rows)}\n`])),
};
const stale = [];

/**
 * countries.json without the values src/global/country-data.ts derives at load: neighbour IDs (from neighbourCodes),
 * flag emoji and flag file name (from the ISO alpha-2 code). A derived field keeps its key with the value 0, so the
 * records keep their key order; a value that does not follow the rule is kept as it is.
 */
function compactCountries(records) {
  const idByCode = new Map(records.map((country) => [country.codes.iso2, country.id]));
  const derived = (country) => ({
    neighbourIds: country.neighbourCodes.map((code) => idByCode.get(code)),
    flagEmoji: String.fromCodePoint(...[...country.codes.iso2].map((letter) => 0x1f1a5 + letter.charCodeAt(0))),
    flagImage: `flags/${country.codes.iso2.toLowerCase()}.svg`,
  });
  return records.map((country) => Object.fromEntries(Object.entries(country).map(([key, value]) => {
    const expected = derived(country)[key];
    return [key, expected !== undefined && JSON.stringify(expected) === JSON.stringify(value) ? 0 : value];
  })));
}
const existing = (await readdir(join(dataset, divisionDirectory)).catch(() => [])).map((name) => `datasets/geography/global-cities/${divisionDirectory}/${name}`);
const extra = existing.filter((path) => !(path in targets));
if (check) stale.push(...extra);
else {
  await mkdir(join(dataset, divisionDirectory), { recursive: true });
  for (const path of extra) await rm(resolve(root, path), { recursive: true, force: true });
}
for (const [path, content] of Object.entries(targets)) {
  const current = await readFile(resolve(root, path), "utf8").catch(() => null);
  if (current === content) continue;
  if (check) stale.push(path);
  else await writeFile(resolve(root, path), content);
}
if (stale.length) {
  console.error(`Out of date: ${stale.slice(0, 5).join(", ")}${stale.length > 5 ? ` and ${stale.length - 5} more` : ""}. Run node scripts/generate-city-modules.mjs.`);
  process.exit(1);
}
console.log(check ? "City and division modules match the snapshot." : "City and division modules written.");
