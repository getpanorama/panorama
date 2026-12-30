// SPDX-License-Identifier: Apache-2.0
// Facts from Wikidata and Natural Earth about countries and their first-level divisions, written by
// sources/wikidata/import-facts.mjs:
//
//   global-countries/facts.json                  language-neutral country facts, by ISO alpha-2 code, in countries.json order
//   global-countries/fact-names/<locale>.json    capital, demonym and highest-point names in one language
//   global-cities/division-facts/<ISO2>.json     language-neutral division facts of one country, by GeoNames code
//   global-cities/division-names/<locale>.json   division, capital and demonym names in one language
//
// A name file holds one list per kind, aligned with the records (countries.json order for countries, divisions.json
// order for divisions) and stored sparsely: a number n skips n records that have no name. A regional locale
// ("pt-PT", "en-GB") keeps only the names that differ from its parent locale's; readers lay it over the parent's.
import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { nameLocales } from "./country-name-files.mjs";

export const countryFactsFile = "facts.json";
export const countryFactNamesDirectory = "fact-names";
export const divisionFactsDirectory = "division-facts";
export const divisionNamesDirectory = "division-names";

/** The kinds of names in each name file, in file order. */
export const countryFactNameKinds = Object.freeze(["capital", "demonym", "highestPoint"]);
export const divisionNameKinds = Object.freeze(["name", "capital", "demonym"]);

/** The fact files use the same CLDR locales as the country name files. */
export const factLocales = nameLocales;

/**
 * Wikidata label languages for each CLDR locale, in order of preference; a locale not listed uses its own code.
 * CLDR's "pt" is Brazilian Portuguese (Wikidata "pt-br", then "pt"); Wikidata's "pt" is European Portuguese.
 * Wikidata writes Norwegian Bokmål "nb", Filipino as Tagalog "tl", Serbian Cyrillic "sr-ec" and Latin "sr-el".
 * Valencian and Simplified Cantonese have no labels of their own on Wikidata.
 */
export const wikidataLanguages = Object.freeze({
  pt: ["pt-br", "pt"], "pt-PT": ["pt"], "en-GB": ["en-gb"], "es-419": ["es-419"], "fr-CA": ["fr-ca"], "ca-ES-valencia": [],
  fil: ["tl", "fil"], kok: ["kok", "gom-deva"], no: ["nb", "no"], sr: ["sr-ec", "sr"], "sr-Latn": ["sr-el"],
  zh: ["zh-hans", "zh-cn", "zh"], "zh-Hant": ["zh-hant", "zh-tw", "zh-hk"], "yue-Hans": [],
});

/** Regional locales whose file holds only the names that differ from the parent locale (CLDR parent locales). */
export const factLocaleParents = Object.freeze({ "pt-PT": "pt", "en-GB": "en", "es-419": "es", "fr-CA": "fr", "ca-ES-valencia": "ca" });

/** The Wikidata label languages of a CLDR locale. */
export const languagesOf = (locale) => wikidataLanguages[locale] ?? [locale.toLowerCase()];

/** Every Wikidata label language the fact files read, sorted. */
export const allWikidataLanguages = () => [...new Set(factLocales.flatMap(languagesOf))].sort();

/** A list with `undefined` for missing values, stored with runs of missing values as their count. */
export function toSparse(values) {
  const out = [];
  let skip = 0;
  for (const value of values) {
    if (value === undefined) { skip += 1; continue; }
    if (skip) out.push(skip);
    skip = 0;
    out.push(value);
  }
  return out;
}

/** The full list of `length` values (`undefined` where missing) of a sparse list. */
export function fromSparse(sparse, length) {
  const out = [];
  for (const value of sparse) {
    if (typeof value === "number") out.push(...Array.from({ length: value }, () => undefined));
    else out.push(value);
  }
  if (out.length > length) throw new Error(`a name list has ${out.length} entries for ${length} records`);
  while (out.length < length) out.push(undefined);
  return out;
}

const sha256 = (value) => createHash("sha256").update(JSON.stringify(value)).digest("hex");
const sortedObject = (object) => Object.fromEntries(Object.keys(object).sort().map((key) => [key, object[key]]));

/** SHA-256 the countries manifest records for facts.json and the fact-names files. */
export const countryFactsSha256 = ({ facts, names }) => sha256({ facts, names: sortedObject(names) });

/** SHA-256 the cities manifest records for the division-facts and division-names files. */
export const divisionFactsSha256 = ({ facts, names }) => sha256({ facts: sortedObject(facts), names: sortedObject(names) });

async function readFolder(directory) {
  const files = (await readdir(directory).catch(() => [])).filter((file) => file.endsWith(".json")).sort();
  const result = {};
  for (const file of files) result[file.slice(0, -5)] = JSON.parse(await readFile(join(directory, file), "utf8"));
  return result;
}

/** facts.json and the fact-names files of the countries dataset; `null` when the dataset has no facts. */
export async function readCountryFacts(datasetDirectory) {
  const facts = await readFile(join(datasetDirectory, countryFactsFile), "utf8").then(JSON.parse).catch((error) => {
    if (error.code === "ENOENT") return null;
    throw error;
  });
  return facts && { facts, names: await readFolder(join(datasetDirectory, countryFactNamesDirectory)) };
}

/** The division-facts files (by ISO alpha-2 code) and division-names files of the cities dataset; `null` without facts. */
export async function readDivisionFacts(datasetDirectory) {
  const facts = await readFolder(join(datasetDirectory, divisionFactsDirectory));
  return Object.keys(facts).length ? { facts, names: await readFolder(join(datasetDirectory, divisionNamesDirectory)) } : null;
}

/**
 * The names of one locale as full lists aligned with the records, the parent locale's names under a regional
 * locale's own. `files` maps locales to their stored files.
 */
export function expandNames(files, locale, kinds, length) {
  const parent = factLocaleParents[locale];
  const base = parent ? expandNames(files, parent, kinds, length) : null;
  const own = files[locale] ?? {};
  return Object.fromEntries(kinds.map((kind) => {
    const values = fromSparse(own[kind] ?? [], length);
    return [kind, base ? values.map((value, index) => value ?? base[kind][index]) : values];
  }));
}

/** The generated TypeScript module: lazy loaders for every fact file, so bundlers make each its own chunk. */
export function factLoaderModule(locales, divisionCountryCodes) {
  const header = "// SPDX-License-Identifier: Apache-2.0\n// Generated by scripts/generate-city-modules.mjs from the fact files; do not edit.\n";
  const block = (exportName, keys, path, what) => `/** One lazy loader of ${what}, sorted. */\n`
    + `export const ${exportName}: Readonly<Record<string, () => Promise<{ default: unknown }>>> = {\n`
    + `${[...keys].sort().map((key) => `  ${JSON.stringify(key)}: () => import("../../datasets/geography/${path(key)}", { with: { type: "json" } }),`).join("\n")}\n};\n`;
  const parents = `/** Regional locales whose name files hold only what differs from the parent locale's. */\nexport const factLocaleParents: Readonly<Record<string, string>> = ${JSON.stringify(factLocaleParents)};\n\n`;
  return `${header}${parents}${block("countryFactNameLoaders", locales, (locale) => `global-countries/${countryFactNamesDirectory}/${locale}.json`, "capital, demonym and highest-point names per CLDR locale")}\n`
    + `${block("divisionNameLoaders", locales, (locale) => `global-cities/${divisionNamesDirectory}/${locale}.json`, "division, capital and demonym names per CLDR locale")}\n`
    + `${block("divisionFactLoaders", divisionCountryCodes, (code) => `global-cities/${divisionFactsDirectory}/${code}.json`, "division facts per ISO alpha-2 code")}`;
}

/** The manifest sources the fact importer adds; other importers of the same datasets carry them over. */
export const factSourceNames = Object.freeze(["Wikidata facts", "Natural Earth admin-1 states and provinces"]);
/** Transformations and limitations the fact importer writes start with this, so it can replace them and others keep them. */
export const factNoteMarker = "Wikidata and Natural Earth facts: ";
/** The counts the fact importer writes in each manifest. */
export const countryFactCountKeys = Object.freeze(["countriesWithWikidataId", "countriesWithCapitalIds", "countriesWithOfficialLanguages", "countriesWithDrivingSide", "countriesWithLandlocked", "countriesWithHighestPoint", "countriesWithPopulation", "factNameLocales"]);
export const divisionFactCountKeys = Object.freeze(["divisionsWithWikidataId", "divisionsWithCapitalId", "divisionsWithNeighbours", "divisionsWithCrossBorderNeighbours", "divisionsWithCoastal", "divisionsWithArea", "divisionsWithPopulation", "divisionNameLocales"]);

/**
 * What another importer of the same dataset keeps from the fact importer: its sources, notes, counts and hash. The
 * fact files stay in place (importers stage a copy of the dataset), and the validator checks they still match.
 */
export function carriedFacts(oldManifest, countKeys) {
  if (!oldManifest?.factsSha256) return { sources: [], transformations: [], limitations: [], counts: {}, factsSha256: null, factsImportedAt: null };
  return {
    sources: (oldManifest.sources ?? []).filter((source) => factSourceNames.includes(source.name)),
    transformations: (oldManifest.transformations ?? []).filter((line) => line.startsWith(factNoteMarker)),
    limitations: (oldManifest.limitations ?? []).filter((line) => line.startsWith(factNoteMarker)),
    counts: Object.fromEntries(countKeys.filter((key) => key in (oldManifest.counts ?? {})).map((key) => [key, oldManifest.counts[key]])),
    factsSha256: oldManifest.factsSha256,
    factsImportedAt: oldManifest.factsImportedAt ?? null,
  };
}
