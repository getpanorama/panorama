// SPDX-License-Identifier: Apache-2.0
// Brazilian area codes: hash, counts, two-digit codes, states linked to the divisions of global-cities, Anatel's credit.
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const fail = (message) => { throw new Error(`Brazilian area codes validation failed: ${message}`); };
const read = async (path) => JSON.parse(await readFile(resolve(root, path), "utf8"));
const [manifest, areaCodes, countries, divisions] = await Promise.all([
  read("datasets/geography/br-area-codes/manifest.json"), read("datasets/geography/br-area-codes/area-codes.json"),
  read("datasets/geography/global-countries/countries.json"), read("datasets/geography/global-cities/divisions.json"),
]);
const brazil = countries.find((country) => country.codes.iso2 === "BR");
const divisionByCode = new Map(divisions.map((division) => [division.code, division]));

if (manifest.id !== "br-area-codes") fail("unexpected manifest id");
if (manifest.contentSha256 !== createHash("sha256").update(JSON.stringify(areaCodes)).digest("hex")) fail("area codes hash does not match manifest");
const anatel = manifest.sources?.find((source) => source.name === "Anatel");
if (!anatel?.attribution?.includes("Anatel") || !anatel.license) fail("the Anatel source, license and attribution are required");
let previous = 0;
let municipalities = 0;
const states = new Set();
for (const row of areaCodes) {
  if (!/^[1-9][1-9]$/.test(row.areaCode) || Number(row.areaCode) <= previous) fail(`${row.areaCode}: codes are two digits from 11 to 99, sorted and unique`);
  previous = Number(row.areaCode);
  if (row.countryId !== brazil.id || row.countryCode !== "BR") fail(`${row.areaCode}: must belong to Brazil`);
  if (!Array.isArray(row.states) || row.states.length === 0) fail(`${row.areaCode}: needs at least one state`);
  let sum = 0;
  for (const state of row.states) {
    const division = divisionByCode.get(state.divisionCode);
    if (!division || division.countryCode !== "BR" || division.isoCode !== state.isoCode || division.name !== state.name) fail(`${row.areaCode}: state ${state.isoCode} does not match the divisions of global-cities`);
    if (!Number.isInteger(state.municipalities) || state.municipalities < 1) fail(`${row.areaCode}: invalid municipality count`);
    sum += state.municipalities;
    states.add(state.isoCode);
  }
  if (sum !== row.municipalities) fail(`${row.areaCode}: municipalities must be the sum of its states`);
  municipalities += sum;
}
const counts = { areaCodes: areaCodes.length, states: states.size, municipalities };
if (JSON.stringify(counts) !== JSON.stringify(manifest.counts)) fail(`counts do not match the records: ${JSON.stringify(counts)}`);
console.log(`Brazilian area codes valid: ${counts.areaCodes} codes, ${counts.states} states, ${counts.municipalities} municipalities.`);
