// SPDX-License-Identifier: Apache-2.0
// Weekly trends: hashes, the week, ranks, links to the country catalog and the sources' credits.
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { baselineRatio, trendLanguages, weeklyTrendsVersionHash } from "../sources/trends/weekly-trends.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const directory = resolve(root, "datasets/trends/weekly-trends");
const fail = (message) => { throw new Error(`Weekly trends validation failed: ${message}`); };
const sha256 = (value) => createHash("sha256").update(JSON.stringify(value)).digest("hex");
const read = async (name) => JSON.parse(await readFile(resolve(directory, name), "utf8"));
const [manifest, observations, news] = await Promise.all([read("manifest.json"), read("observations.json"), read("news.json")]);
const countries = JSON.parse(await readFile(resolve(root, "datasets/geography/global-countries/countries.json"), "utf8"));
const countryById = new Map(countries.map((country) => [country.id, country]));

if (manifest.id !== "weekly-trends") fail("unexpected manifest id");
if (manifest.contentSha256 !== sha256(observations)) fail("observations hash does not match manifest");
if (manifest.newsSha256 !== sha256(news)) fail("news hash does not match manifest");
if (manifest.versionHash !== weeklyTrendsVersionHash({ contentSha256: manifest.contentSha256, newsSha256: manifest.newsSha256 })) fail("version hash must cover observations and news");
const { from, to } = manifest.referencePeriod ?? {};
const start = new Date(`${from}T00:00:00Z`);
if (!/^\d{4}-\d{2}-\d{2}$/.test(from ?? "") || start.getUTCDay() !== 1 || new Date(`${to}T00:00:00Z`) - start !== 6 * 86_400_000) fail("referencePeriod must be one week, Monday to Sunday");
for (const name of ["Wikimedia pageviews", "GDELT Project", "GeoNames"]) {
  const source = manifest.sources.find((candidate) => candidate.name === name);
  if (!source?.attribution || !source.license) fail(`${name}: source, license and attribution are required`);
}
if (!manifest.sources.find((source) => source.name === "GDELT Project").attribution.includes("https://www.gdeltproject.org/")) fail("the GDELT credit must link to gdeltproject.org");

const series = (values) => Array.isArray(values) && values.length === 5 && values.every((value) => Number.isInteger(value) && value >= 0);
const ids = new Set();
const ranks = new Map();
for (const row of observations) {
  if (ids.has(row.id)) fail(`repeated id ${row.id}`);
  ids.add(row.id);
  if (!["language", "country"].includes(row.scope) || !/^[a-z-]+$/.test(row.language) || row.project !== `${row.language}.wikipedia`) fail(`${row.id}: invalid scope, language or project`);
  if (!row.title || typeof row.title !== "string" || !row.url?.startsWith(`https://${row.project}.org/wiki/`)) fail(`${row.id}: invalid title or url`);
  if (!Number.isInteger(row.views) || row.views <= 0 || !Number.isInteger(row.rank) || row.rank < 1) fail(`${row.id}: invalid views or rank`);
  if (row.scope === "country") {
    const country = countryById.get(row.countryId);
    if (!country || country.codes.iso2 !== row.countryCode) fail(`${row.id}: unknown country`);
  } else if (row.countryCode !== null || row.countryId !== null || !trendLanguages.includes(row.language)) fail(`${row.id}: a language list has no country and uses a listed edition`);
  if (row.scope === "country" ? row.weeklyViews !== null || row.baselineRatio !== null : row.weeklyViews !== null && !series(row.weeklyViews)) fail(`${row.id}: weeklyViews must be five weekly totals (null for country lists)`);
  if (row.baselineRatio !== baselineRatio(row.weeklyViews)) fail(`${row.id}: baselineRatio must follow weeklyViews`);
  const list = row.scope === "language" ? `language:${row.language}` : `country:${row.countryCode}`;
  if (row.id !== `${list}:${row.rank}`) fail(`${row.id}: id must be scope, list and rank`);
  const previous = ranks.get(list);
  if (previous && (row.rank !== previous.rank + 1 || row.views > previous.views)) fail(`${row.id}: ranks must be consecutive and views must not grow`);
  ranks.set(list, row);
}
const seen = new Set();
// getNewsAttention promises most covered first.
if (news.some((row, index) => index > 0 && row.articles > news[index - 1].articles)) fail("news must be sorted by articles, most covered first");
for (const row of news) {
  const country = countryById.get(row.countryId);
  if (!country || country.codes.iso2 !== row.countryCode || seen.has(row.countryCode)) fail(`news ${row.countryCode}: unknown or repeated country`);
  seen.add(row.countryCode);
  if (!Number.isInteger(row.events) || row.events <= 0 || !Number.isInteger(row.articles) || row.articles <= 0 || !(Math.abs(row.averageTone) <= 100)) fail(`news ${row.countryCode}: invalid counts or tone`);
  if (!series(row.weeklyArticles) || row.weeklyArticles[4] !== row.articles || row.baselineRatio !== baselineRatio(row.weeklyArticles)) fail(`news ${row.countryCode}: weeklyArticles must end with this week's articles and baselineRatio must follow it`);
}
const languageRows = observations.filter((row) => row.scope === "language");
const countryRows = observations.filter((row) => row.scope === "country");
const counts = {
  observations: observations.length, wikipediaLanguageArticles: languageRows.length, wikipediaCountryArticles: countryRows.length,
  wikipediaLanguages: new Set(languageRows.map((row) => row.language)).size, wikipediaCountries: new Set(countryRows.map((row) => row.countryCode)).size, newsCountries: news.length,
};
if (JSON.stringify(counts) !== JSON.stringify(manifest.counts)) fail(`counts do not match the records: ${JSON.stringify(counts)}`);
console.log(`Weekly trends valid: ${from} to ${to}, ${counts.wikipediaLanguages} Wikipedia editions, ${counts.wikipediaCountries} countries' reading lists, news for ${counts.newsCountries} countries.`);
