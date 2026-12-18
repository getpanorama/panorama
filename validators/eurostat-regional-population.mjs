// SPDX-License-Identifier: Apache-2.0
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const directory = resolve(root, "datasets/demography/eurostat-nuts3-population");
const [observations, manifest, countries, sourceCatalog] = await Promise.all([
  readFile(resolve(directory, "observations.json"), "utf8").then(JSON.parse),
  readFile(resolve(directory, "manifest.json"), "utf8").then(JSON.parse),
  readFile(resolve(root, "datasets/geography/global-countries/countries.json"), "utf8").then(JSON.parse),
  readFile(resolve(root, "metadata/sources/catalog.json"), "utf8").then(JSON.parse),
]);
const fail = (message) => { throw new Error(`Eurostat regional-population validation failed: ${message}`); };
if (!Array.isArray(observations) || observations.length < 1000) fail("expected at least 1,000 regional observations");
if (manifest.id !== "eurostat-nuts3-population") fail("manifest ID mismatch");
if (manifest.referencePeriod?.from !== "2025" || manifest.referencePeriod?.to !== "2025") fail("unexpected reference period");
if (manifest.counts.observations !== observations.length || manifest.counts.regions !== observations.length) fail("manifest counts mismatch");
if (manifest.contentSha256 !== createHash("sha256").update(JSON.stringify(observations)).digest("hex")) fail("normalized content hash mismatch");
if (!/^[a-f0-9]{64}$/.test(manifest.source?.responseSha256 ?? "")) fail("source response hash is invalid");
if (manifest.source?.licenseStatus !== "confirmed-with-conditions" || manifest.source?.licenseUrl !== "https://ec.europa.eu/eurostat/help/copyright-notice") fail("dataset-specific reuse conditions are missing");
if (!manifest.source?.modificationNotice || !manifest.source?.disclaimer || !manifest.source?.attribution) fail("reuse attribution, modification notice or disclaimer is missing");
const sourceEntry = sourceCatalog.sources.find(({ id }) => id === "eurostat");
if (sourceEntry?.status !== "integrated-nuts3-population" || !sourceEntry.datasets.includes(manifest.id)) fail("source catalog does not reference the dataset");
const countriesById = new Map(countries.map((country) => [country.id, country]));
const seen = new Set();
for (const row of observations) {
  if (!/^EUROSTAT\.NUTS3\.[A-Z]{2}[A-Z0-9]{3}$/.test(row.regionId) || !/^[A-Z]{2}[A-Z0-9]{3}$/.test(row.regionCode)) fail(`invalid NUTS3 identity ${row.regionCode}`);
  if (row.regionId !== `EUROSTAT.NUTS3.${row.regionCode}` || row.nutsCountryCode !== row.regionCode.slice(0, 2)) fail(`region key mismatch for ${row.regionCode}`);
  if (row.referencePeriod !== "2025" || row.unit !== "people" || row.nutsLevel !== 3 || !Number.isSafeInteger(row.value) || row.value < 0) fail(`invalid observation for ${row.regionCode}`);
  const country = countriesById.get(row.countryId);
  if (!country || country.codes.iso2 !== row.countryCode) fail(`invalid parent country for ${row.regionCode}`);
  if (seen.has(row.regionCode)) fail(`duplicate region ${row.regionCode}`);
  seen.add(row.regionCode);
}
if (manifest.counts.countries !== new Set(observations.map((row) => row.countryId)).size) fail("country count mismatch");
if (observations.some((row, index) => index > 0 && observations[index - 1].regionCode.localeCompare(row.regionCode) >= 0)) fail("rows are not uniquely sorted by NUTS code");
// Eurostat allows commercial reuse only for data of EU, EFTA and official candidate countries; data for any other
// country is limited to non-commercial reuse (https://ec.europa.eu/eurostat/help/copyright-notice). This list is
// maintained by hand: confirm candidate status against the European Commission's enlargement page on every import.
const commercialReuseCountries = new Set([
  // European Union
  "AT", "BE", "BG", "HR", "CY", "CZ", "DK", "EE", "FI", "FR", "DE", "GR", "HU", "IE", "IT", "LV", "LT", "LU", "MT", "NL", "PL", "PT", "RO", "SK", "SI", "ES", "SE",
  // EFTA
  "IS", "LI", "NO", "CH",
  // Official candidate countries
  "AL", "BA", "GE", "MD", "ME", "MK", "RS", "TR", "UA",
]);
const outside = [...new Set(observations.map((row) => row.countryCode))].filter((code) => !commercialReuseCountries.has(code)).sort();
if (outside.length) fail(`data for countries outside the EU, EFTA and candidate list cannot be redistributed commercially: ${outside.join(", ")}`);
console.log(`Eurostat regional population valid: ${observations.length} NUTS3 regions across ${manifest.counts.countries} countries; attribution and hashes verified.`);
