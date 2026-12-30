// SPDX-License-Identifier: Apache-2.0
// Biomes of the Brazilian states: hash, counts, the curated rules (27 states, the six biomes only, at least one each,
// alphabetical, Amazônia, Pampa and Pantanal only where they occur), states linked to global-cities, and the snapshot
// matching the curated list it was built from.
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { biomeProblems, biomes as curatedBiomes, reference, stateBiomes } from "../sources/panorama/br-biomes.mjs";
import { factLocales } from "../sources/shared/fact-files.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const fail = (message) => { throw new Error(`Brazilian biomes validation failed: ${message}`); };
const read = async (path) => JSON.parse(await readFile(resolve(root, path), "utf8"));
const directory = "datasets/geography/br-biomes";
const [manifest, biomes, states, countries, divisions] = await Promise.all([
  read(`${directory}/manifest.json`), read(`${directory}/biomes.json`), read(`${directory}/states.json`),
  read("datasets/geography/global-countries/countries.json"), read("datasets/geography/global-cities/divisions.json"),
]);
const brazil = countries.find((country) => country.codes.iso2 === "BR");
const divisionByCode = new Map(divisions.map((division) => [division.code, division]));

if (manifest.id !== "br-biomes") fail("unexpected manifest id");
const sha256 = (value) => createHash("sha256").update(value).digest("hex");
if (manifest.contentSha256 !== sha256(JSON.stringify(states))) fail("state records hash does not match manifest");
if (manifest.biomesSha256 !== sha256(JSON.stringify(biomes))) fail("biome records hash does not match manifest");
if (manifest.versionHash !== sha256(JSON.stringify({ contentSha256: manifest.contentSha256, biomesSha256: manifest.biomesSha256 }))) fail("version hash does not cover the state and biome records");
if (!manifest.transformations?.some((line) => line.startsWith("Manually compiled"))) fail("the manifest must say the list is manually compiled");
for (const name of ["Panorama biome list", "Wikidata biome names"]) if (!manifest.sources?.some((source) => source.name === name && source.license && source.attribution)) fail(`the source "${name}" with license and attribution is required`);
const problems = biomeProblems(states, divisions.filter((division) => division.countryCode === "BR" && division.isoCode).map((division) => division.isoCode));
if (problems.length) fail(problems.join("; "));
if (JSON.stringify(biomes.map(({ id, name, wikidataId }) => ({ id, name, wikidataId }))) !== JSON.stringify(curatedBiomes)) fail("the biomes differ from the curated list");
const curated = new Map(stateBiomes.map((state) => [state.isoCode, state.biomes]));
for (const state of states) {
  const division = divisionByCode.get(state.divisionCode);
  if (!division || division.countryCode !== "BR" || division.isoCode !== state.isoCode || division.name !== state.name) fail(`${state.isoCode} does not match the divisions of global-cities`);
  if (state.countryId !== brazil.id || state.countryCode !== "BR") fail(`${state.isoCode}: must belong to Brazil`);
  if (state.reference !== reference) fail(`${state.isoCode}: must cite the ${reference}`);
  if (JSON.stringify(state.biomes) !== JSON.stringify(curated.get(state.isoCode))) fail(`${state.isoCode}: biomes differ from the curated list`);
}
if (states.some((state, index) => index > 0 && states[index - 1].isoCode >= state.isoCode)) fail("states must be sorted by ISO code");
for (const biome of biomes) {
  const expected = states.filter((state) => state.biomes.includes(biome.id)).map((state) => state.isoCode);
  if (JSON.stringify(biome.states) !== JSON.stringify(expected)) fail(`${biome.id}: states do not match the state lists`);
  if (biome.names.pt !== biome.name) fail(`${biome.id}: the "pt" name must be the curated name`);
  for (const [locale, name] of Object.entries(biome.names)) if (!factLocales.includes(locale) || typeof name !== "string" || !name.trim()) fail(`${biome.id}: invalid name for ${locale}`);
}
const restricted = /\bibge\b/i;
if (restricted.test(JSON.stringify({ manifest, biomes, states }))) fail("the dataset must not name the statistics office; cite the map as in the reference field");
const counts = { states: states.length, biomes: biomes.length, stateBiomePairs: states.reduce((sum, state) => sum + state.biomes.length, 0), nameLocales: new Set(biomes.flatMap((biome) => Object.keys(biome.names))).size };
if (JSON.stringify(counts) !== JSON.stringify(manifest.counts)) fail(`counts do not match the records: ${JSON.stringify(counts)}`);
console.log(`Brazilian biomes valid: ${counts.states} states, ${counts.biomes} biomes, ${counts.stateBiomePairs} state-biome pairs.`);
