// SPDX-License-Identifier: Apache-2.0
// Weekly trends for the last complete week (Monday to Sunday, UTC): the most read Wikipedia articles per language
// edition and per country (Wikimedia pageviews, CC0), and how much the news covered each country (GDELT events), each
// with the four weeks before so readers can see what is out of the ordinary.
// Run it once a week, after Monday: `npm run data:update:trends`. It makes about 3,600 requests, paced for Wikimedia,
// and downloads 35 daily GDELT files (about 250 MB); it takes about 20 minutes.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { nextDatasetVersion } from "../shared/dataset-version.mjs";
import { withDistributionMetadata } from "../shared/distribution-metadata.mjs";
import { acquireTransactionalResourceLocks, recoverDirectoryFor, withStagedDirectory } from "../shared/transactional-directory.mjs";
import { assertNotShrunk, fetchSource } from "../shared/fetch.mjs";
import { baselineRatio, summarizeResponses, trendLanguages, trendWeek, trendWeeks, weeklyTrendsVersionHash } from "./weekly-trends.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const directory = resolve(root, "datasets/trends/weekly-trends");
const releaseLocks = await acquireTransactionalResourceLocks([directory]);
void releaseLocks;
await recoverDirectoryFor(directory);
const oldManifest = await readFile(resolve(directory, "manifest.json"), "utf8").then(JSON.parse).catch((error) => {
  if (error.code === "ENOENT") return null;
  throw error;
});
const sha256 = (value) => createHash("sha256").update(value).digest("hex");
// Wikimedia asks automated clients for an identifying User-Agent with a contact; the project page is the contact.
const headers = { "user-agent": "PanoramaDataImporter/1.0 (https://github.com/getpanorama/panorama)" };
const pace = Number(process.env.PANORAMA_TRENDS_PACE_MS ?? 250);
const countries = JSON.parse(await readFile(resolve(root, "datasets/geography/global-countries/countries.json"), "utf8"));
const countryByIso2 = new Map(countries.map((country) => [country.codes.iso2, country]));

const week = trendWeek(process.env.PANORAMA_TRENDS_TODAY ? new Date(process.env.PANORAMA_TRENDS_TODAY) : new Date());
// The reference week is the last of these five; the four before it are the baseline.
const weeks = trendWeeks(week, 5);
const weekOfDay = new Map(weeks.flatMap((days, index) => days.map((day) => [day, index])));
const pathDate = (day) => day.replaceAll("-", "/");
const responses = {};
const record = (key, bytes) => { responses[key] = sha256(bytes); };
const json = async (url, key, options = {}) => {
  const response = await fetchSource(url, { headers, attempts: 6, notFoundOk: options.notFoundOk ?? false });
  record(key, response.bytes);
  return response.status === 404 ? undefined : JSON.parse(response.bytes.toString("utf8"));
};

// Main-namespace filter per wiki: drops the main page, special pages, portals, talk pages and the like.
const filters = new Map();
async function mainArticleFilter(project) {
  if (!filters.has(project)) {
    const info = (await json(`https://${project}.org/w/api.php?action=query&meta=siteinfo&siprop=general%7Cnamespaces%7Cnamespacealiases&format=json&formatversion=2`, `siteinfo:${project}`)).query;
    const prefixes = new Set();
    for (const namespace of Object.values(info.namespaces)) if (namespace.id !== 0) for (const name of [namespace.name, namespace.canonical]) if (name) prefixes.add(name.toLowerCase());
    for (const alias of info.namespacealiases) if (alias.id !== 0) prefixes.add(alias.alias.toLowerCase());
    const mainPage = info.general.mainpage.replaceAll(" ", "_");
    // Where the main page lives in the project namespace ("Wikipedia:Hauptseite"), the bare title is a redirect to it
    // that readers type; it is the main page too, not an article.
    const colonAt = mainPage.indexOf(":");
    const bareMainPage = colonAt > 0 && prefixes.has(mainPage.slice(0, colonAt).replaceAll("_", " ").toLowerCase()) ? mainPage.slice(colonAt + 1) : mainPage;
    filters.set(project, (title) => {
      if (title === mainPage || title === bareMainPage || title === "-") return false;
      const colon = title.indexOf(":");
      return colon < 0 || !prefixes.has(title.slice(0, colon).replaceAll("_", " ").toLowerCase());
    });
  }
  return filters.get(project);
}
const articleUrl = (project, title) => `https://${project}.org/wiki/${encodeURIComponent(title.replaceAll(" ", "_"))}`;
const top = (views, limit) => [...views].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).slice(0, limit);

const observations = [];
const editionsByDay = new Map();
// 1. The 50 most read articles of each language edition: daily top lists summed over the week.
for (const language of trendLanguages) {
  const project = `${language}.wikipedia`;
  const keep = await mainArticleFilter(project);
  const views = new Map();
  for (const day of week.days) {
    const data = await json(`https://wikimedia.org/api/rest_v1/metrics/pageviews/top/${project}/all-access/${pathDate(day)}`, `top:${project}:${day}`, { notFoundOk: true });
    await delay(pace);
    if (data) editionsByDay.set(day, (editionsByDay.get(day) ?? 0) + 1);
    for (const article of data?.items?.[0]?.articles ?? []) if (keep(article.article)) views.set(article.article, (views.get(article.article) ?? 0) + article.views);
  }
  top(views, 50).forEach(([title, total], index) => observations.push({
    id: `language:${language}:${index + 1}`, scope: "language", language, project, countryCode: null, countryId: null,
    rank: index + 1, title: title.replaceAll("_", " "), url: articleUrl(project, title), views: total, article: title,
  }));
}
// A day Wikimedia has not published yet (Sunday, early on Monday) would make the week six days long against baselines of
// seven and skew every ratio: stop instead, and run again later.
for (const day of week.days) {
  if ((editionsByDay.get(day) ?? 0) < trendLanguages.length * 0.9) throw new Error(`Wikimedia top lists for ${day} came back for ${editionsByDay.get(day) ?? 0} of ${trendLanguages.length} editions; the day is probably not published yet. Run again later.`);
}
// Five weeks of exact daily views (user traffic) per listed article: the series behind baselineRatio. Days without views
// are absent from the answer and count as zero; an article without any views in the period answers 404.
const compact = (day) => day.replaceAll("-", "");
for (const row of observations) {
  const data = await json(`https://wikimedia.org/api/rest_v1/metrics/pageviews/per-article/${row.project}/all-access/user/${encodeURIComponent(row.article)}/daily/${compact(weeks[0][0])}/${compact(week.to)}`, `article:${row.project}:${row.article}`, { notFoundOk: true });
  await delay(pace);
  const weekly = Array(weeks.length).fill(0);
  for (const item of data?.items ?? []) {
    const index = weekOfDay.get(`${item.timestamp.slice(0, 4)}-${item.timestamp.slice(4, 6)}-${item.timestamp.slice(6, 8)}`);
    if (index !== undefined) weekly[index] += item.views;
  }
  row.weeklyViews = data ? weekly : null;
  row.baselineRatio = baselineRatio(row.weeklyViews);
}
const withoutSeries = observations.filter((row) => row.weeklyViews === null).length;
if (withoutSeries > observations.length * 0.2) throw new Error(`Wikimedia returned no daily views for ${withoutSeries} of ${observations.length} listed articles.`);
for (const row of observations) delete row.article;
// 2. The 20 most read Wikipedia articles from each country, in any language edition. Wikimedia publishes a country
// only when enough people read from it, and rounds its counts up (views_ceil) to protect readers.
for (const country of countries) {
  const views = new Map();
  for (const day of week.days) {
    const data = await json(`https://wikimedia.org/api/rest_v1/metrics/pageviews/top-per-country/${country.codes.iso2}/all-access/${pathDate(day)}`, `country:${country.codes.iso2}:${day}`, { notFoundOk: true });
    await delay(pace);
    for (const article of data?.items?.[0]?.articles ?? []) {
      if (!/^[a-z-]+\.wikipedia$/.test(article.project) || !(await mainArticleFilter(article.project))(article.article)) continue;
      const key = `${article.project}\t${article.article}`;
      views.set(key, (views.get(key) ?? 0) + article.views_ceil);
    }
  }
  top(views, 20).forEach(([key, total], index) => {
    const [project, title] = key.split("\t");
    observations.push({
      id: `country:${country.codes.iso2}:${index + 1}`, scope: "country", language: project.split(".")[0], project, countryCode: country.codes.iso2, countryId: country.id,
      rank: index + 1, title: title.replaceAll("_", " "), url: articleUrl(project, title), views: total,
      // Wikimedia publishes no daily series by country, so country lists have no baseline.
      weeklyViews: null, baselineRatio: null,
    });
  });
}

// 3. News attention per country: GDELT 1.0 daily event files, by the country where each event happened. GDELT uses
// FIPS 10-4 country codes; GeoNames countryInfo maps them to ISO alpha-2.
const countryInfoBytes = (await fetchSource("https://download.geonames.org/export/dump/countryInfo.txt")).bytes;
record("geonames:countryInfo", countryInfoBytes);
const fipsToIso = new Map(countryInfoBytes.toString("utf8").split("\n").filter((line) => line && !line.startsWith("#"))
  .map((line) => line.split("\t")).filter((fields) => fields[3]).map((fields) => [fields[3], fields[0]]));
// GDELT also uses older FIPS codes GeoNames no longer lists: RB for Serbia (GeoNames: RI) and GZ for the Gaza Strip
// (Palestine, GeoNames: WE). Left unmapped, their events were dropped.
// Wake (WQ), Palmyra (LQ) and Johnston (JQ) atolls are part of the United States Minor Outlying Islands.
for (const [fips, iso2] of [["RB", "RS"], ["GZ", "PS"], ["WQ", "UM"], ["LQ", "UM"], ["JQ", "UM"]]) if (!fipsToIso.has(fips)) fipsToIso.set(fips, iso2);
const attention = new Map();
const unmapped = new Map();
const temporary = await mkdtemp(join(tmpdir(), "panorama-gdelt-"));
try {
  for (const day of weeks.flat()) {
    const current = weekOfDay.get(day) === weeks.length - 1;
    const zip = await fetchSource(`https://data.gdeltproject.org/events/${day.replaceAll("-", "")}.export.CSV.zip`, { timeoutMs: 180_000 });
    record(`gdelt:${day}`, zip.bytes);
    const archive = join(temporary, `${day}.zip`);
    await writeFile(archive, zip.bytes);
    const text = execFileSync("unzip", ["-p", archive], { maxBuffer: 512 * 1024 * 1024, encoding: "utf8", timeout: 120_000 });
    let rows = 0;
    for (const line of text.split("\n")) {
      const fields = line.split("\t");
      if (fields.length < 58) continue;
      rows += 1;
      const country = countryByIso2.get(fipsToIso.get(fields[51]));
      const articles = Number(fields[33]);
      // A code no table maps is counted, so a new one shows in the import log instead of vanishing (OS/OC are oceans).
      if (!country && fields[51] && Number.isFinite(articles)) unmapped.set(fields[51], (unmapped.get(fields[51]) ?? 0) + articles);
      const tone = Number(fields[34]);
      if (!country || !Number.isFinite(articles) || articles < 0 || !Number.isFinite(tone)) continue;
      const entry = attention.get(country.codes.iso2) ?? { country, events: 0, articles: 0, toneSum: 0, weeklyArticles: Array(weeks.length).fill(0) };
      entry.weeklyArticles[weekOfDay.get(day)] += articles;
      if (current) {
        entry.events += 1;
        entry.articles += articles;
        entry.toneSum += tone * articles;
      }
      attention.set(country.codes.iso2, entry);
    }
    if (rows < 10_000) throw new Error(`GDELT ${day}: only ${rows} events; the daily file looks truncated.`);
  }
} finally {
  await rm(temporary, { recursive: true, force: true });
}
const unmappedTop = [...unmapped].filter(([code]) => !["OS", "OC"].includes(code)).sort((a, b) => b[1] - a[1]).slice(0, 5);
if (unmappedTop.length) console.warn(`GDELT country codes left out (articles): ${unmappedTop.map(([code, n]) => `${code} ${n}`).join(", ")}`);
const news = [...attention.values()].filter((entry) => entry.articles > 0)
  .map(({ country, events, articles, toneSum, weeklyArticles }) => ({ countryCode: country.codes.iso2, countryId: country.id, events, articles, averageTone: Math.round((toneSum / articles) * 100) / 100, weeklyArticles, baselineRatio: baselineRatio(weeklyArticles) }))
  .sort((a, b) => b.articles - a.articles || (a.countryCode < b.countryCode ? -1 : 1));

const languageRows = observations.filter((row) => row.scope === "language");
const countryRows = observations.filter((row) => row.scope === "country");
if (new Set(languageRows.map((row) => row.language)).size < trendLanguages.length * 0.9) throw new Error("Wikimedia returned top lists for fewer than 90% of the language editions.");
assertNotShrunk("Wikipedia country lists", oldManifest?.counts.wikipediaCountries ?? 0, new Set(countryRows.map((row) => row.countryCode)).size, 0.7);
assertNotShrunk("GDELT countries", oldManifest?.counts.newsCountries ?? 0, news.length, 0.9);

const contentSha256 = sha256(JSON.stringify(observations));
const newsSha256 = sha256(JSON.stringify(news));
const versionHash = weeklyTrendsVersionHash({ contentSha256, newsSha256 });
const sources = [
  {
    name: "Wikimedia pageviews", url: "https://doc.wikimedia.org/analytics-api/", datasetUrl: "https://wikimedia.org/api/rest_v1/metrics/pageviews/",
    license: "CC0 1.0 (public domain dedication)", licenseUrl: "https://creativecommons.org/publicdomain/zero/1.0/", termsUrl: "https://dumps.wikimedia.org/legal.html",
    attribution: "Pageview data from the Wikimedia Foundation (CC0).",
  },
  {
    name: "GDELT Project", url: "https://www.gdeltproject.org/", datasetUrl: "https://data.gdeltproject.org/events/",
    license: "GDELT terms of use: unlimited and unrestricted use, citation required", licenseUrl: "https://www.gdeltproject.org/about.html#termsofuse",
    attribution: "News event data from the GDELT Project, https://www.gdeltproject.org/.",
  },
  {
    name: "GeoNames", url: "https://www.geonames.org/", datasetUrl: "https://download.geonames.org/export/dump/countryInfo.txt",
    license: "Creative Commons Attribution 4.0 International (CC BY 4.0)", licenseUrl: "https://creativecommons.org/licenses/by/4.0/", termsUrl: "https://www.geonames.org/export/",
    attribution: "FIPS to ISO country codes from the GeoNames geographical database, https://www.geonames.org/.",
  },
];
const manifest = withDistributionMetadata(oldManifest, {
  id: "weekly-trends",
  name: "Weekly trends: most read Wikipedia articles and news attention by country",
  datasetVersion: nextDatasetVersion(oldManifest && { ...oldManifest, contentSha256: oldManifest.versionHash }, versionHash),
  createdAt: oldManifest?.createdAt ?? new Date().toISOString(),
  importedAt: new Date().toISOString(),
  sourceUpdatedAt: null,
  referencePeriod: { from: week.from, to: week.to },
  sources,
  sourceResponses: summarizeResponses(responses),
  transformations: [
    "observations.json, scope \"language\": for each of the listed Wikipedia language editions, the daily top-1000 lists (all access methods, user traffic) of the seven days are summed per article; the 50 articles with most views are kept.",
    "observations.json, scope \"country\": for each country, the daily top lists by country of the seven days are summed per article (views_ceil), keeping Wikipedia editions only; the 20 articles with most views are kept.",
    "Both lists leave out the main page and pages outside the main namespace (special pages, portals, talk and project pages), using each wiki's namespace names and aliases.",
    "observations.json, scope \"language\": weeklyViews holds each article's exact views (all access methods, user traffic, from the per-article pageviews endpoint) in the four weeks before the reference week and in the reference week, oldest first; baselineRatio is the last of them divided by the average of the four before, rounded to two decimals. Country lists have no daily series, so both are null there.",
    "news.json: GDELT 1.0 daily event files of the seven days, grouped by ActionGeo_CountryCode (FIPS 10-4, mapped to ISO alpha-2 with GeoNames countryInfo, plus RB for Serbia, GZ for the Gaza Strip and WQ, LQ, JQ for atolls of the United States Minor Outlying Islands, codes GDELT still uses): events counts event records, articles sums NumArticles, and averageTone is AvgTone weighted by NumArticles, rounded to two decimals. weeklyArticles sums NumArticles for the four weeks before and the reference week, oldest first, and baselineRatio divides the last by the average of the four before, rounded to two decimals.",
  ],
  limitations: [
    "A dated weekly snapshot, not live data; referencePeriod gives the week (Monday to Sunday, UTC).",
    "Weekly views are the sum of the days an article was in the daily top list; an article read a lot on days it missed the list is undercounted.",
    "Wikipedia lists show what people read, including adult, violent and crime topics, and can still hold automated traffic Wikimedia did not filter out. The same topic can appear twice under redirect titles.",
    "Country lists exist only for countries where Wikimedia publishes them (enough readers); their counts are rounded up by Wikimedia for privacy.",
    "GDELT counts machine-coded news events by where they happened: it measures coverage, not importance, and its coding has errors. Tone ranges roughly from -10 (negative) to +10 (positive).",
    "baselineRatio is null when there is nothing to compare with: a week among the four previous ones with no views or articles (a new or renamed article, for example), or no daily series. weeklyViews counts one title only; views through redirects are not included, and an article renamed during the five weeks loses its older views.",
    "views ranks the articles and can differ from the last value of weeklyViews: views sums only the days in the daily top lists.",
    "Countries GDELT codes without an ISO match (FIPS codes GeoNames does not map) are left out.",
  ],
  counts: {
    observations: observations.length, wikipediaLanguageArticles: languageRows.length, wikipediaCountryArticles: countryRows.length,
    wikipediaLanguages: new Set(languageRows.map((row) => row.language)).size, wikipediaCountries: new Set(countryRows.map((row) => row.countryCode)).size,
    newsCountries: news.length,
  },
  contentSha256,
  newsSha256,
  versionHash,
  // First import only; later imports keep the reviewed values (withDistributionMetadata).
  redistribution: {
    status: "confirmed-with-conditions", localUse: "allowed", sourceAccess: "public-no-auth", redistributeOriginal: "allowed-with-conditions", redistributeAdapted: "allowed-with-conditions",
    commercialUse: "allowed-with-conditions", attribution: "required", shareAlike: "not-required", fieldRestrictions: [], termsUrl: "https://www.gdeltproject.org/about.html#termsofuse",
    assessmentNote: "Wikimedia pageviews are CC0. GDELT allows redistribution and commercial use with a citation and a link to gdeltproject.org. The FIPS mapping comes from GeoNames (CC BY 4.0).",
  },
  rightsReview: {
    status: "conditional", reviewedAt: "2026-12-23", evidence: ["https://dumps.wikimedia.org/legal.html", "https://dumps.wikimedia.org/other/pageviews/readme.html", "https://www.gdeltproject.org/about.html#termsofuse", "https://www.geonames.org/export/"],
    reviewMethod: "Documented desk review of the cited source terms; not a legal opinion.",
    scope: "observations.json (Wikimedia pageview rankings) and news.json (GDELT event counts and tone by country) as distributed.",
    note: "Pageview data are CC0. GDELT requires a citation and a link to https://www.gdeltproject.org/ with any use or redistribution; GeoNames requires credit.",
  },
  packageFiles: ["observations.json", "news.json"],
});

await withStagedDirectory(directory, {
  async build(stage) {
    await writeFile(resolve(stage, "observations.json"), `${JSON.stringify(observations)}\n`);
    await writeFile(resolve(stage, "news.json"), `${JSON.stringify(news)}\n`);
    await writeFile(resolve(stage, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`);
  },
  async validate(stage) {
    const staged = JSON.parse(await readFile(resolve(stage, "manifest.json"), "utf8"));
    const stagedObservations = JSON.parse(await readFile(resolve(stage, "observations.json"), "utf8"));
    const stagedNews = JSON.parse(await readFile(resolve(stage, "news.json"), "utf8"));
    if (staged.contentSha256 !== sha256(JSON.stringify(stagedObservations)) || staged.newsSha256 !== sha256(JSON.stringify(stagedNews))) throw new Error("Staged weekly trends and manifest are inconsistent.");
  },
});
console.log(`Weekly trends ${week.from} to ${week.to}: ${languageRows.length} articles in ${manifest.counts.wikipediaLanguages} languages, ${countryRows.length} in ${manifest.counts.wikipediaCountries} countries, news for ${news.length} countries (dataset ${manifest.datasetVersion}).`);
