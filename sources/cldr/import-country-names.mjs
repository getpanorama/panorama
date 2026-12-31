// SPDX-License-Identifier: Apache-2.0
// Adds country names from a pinned Unicode CLDR release: Brazilian Portuguese names in the country records, and one
// file of country names per CLDR locale in names/, with the module that loads them on demand.
import { createHash } from "node:crypto";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { nextDatasetVersion } from "../shared/dataset-version.mjs";
import { englishDisplayName, nameKinds, nameLoaderModule, nameLocales, namesSha256 } from "../shared/country-name-files.mjs";
import { countryVersionHash } from "../shared/country-version.mjs";
import { acquireTransactionalResourceLocks, createStagingDirectory, promoteDirectory, recoverDirectoryFor } from "../shared/transactional-directory.mjs";
import { assertNotShrunk, fetchSource } from "../shared/fetch.mjs";
import { conventions, regionParents } from "./conventions.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const datasetDir = resolve(root, "datasets/geography/global-countries");
const releaseLocks = await acquireTransactionalResourceLocks([datasetDir]);
void releaseLocks;
await recoverDirectoryFor(datasetDir);

const cldrVersion = "49.0.0";
const base = `https://raw.githubusercontent.com/unicode-org/cldr-json/${cldrVersion}`;
const namesUrl = `${base}/cldr-json/cldr-localenames-full/main/pt/territories.json`;
const languagesUrl = `${base}/cldr-json/cldr-localenames-full/main/pt/languages.json`;
const aliasesUrl = `${base}/cldr-json/cldr-core/supplemental/aliases.json`;
const licenseUrl = `${base}/LICENSE`;
const sha256 = (value) => createHash("sha256").update(value).digest("hex");

const namesBytes = (await fetchSource(namesUrl)).bytes;
const languagesBytes = (await fetchSource(languagesUrl)).bytes;
const aliasesBytes = (await fetchSource(aliasesUrl)).bytes;
const licenseBytes = (await fetchSource(licenseUrl)).bytes;
if (!licenseBytes.toString("utf8").startsWith("UNICODE LICENSE V3")) throw new Error("CLDR licence is not the Unicode License v3 this import was reviewed under.");
const territories = JSON.parse(namesBytes.toString("utf8"))?.main?.pt?.localeDisplayNames?.territories;
if (!territories || typeof territories !== "object") throw new Error("CLDR pt territories.json has no territory names.");
const languages = JSON.parse(languagesBytes.toString("utf8"))?.main?.pt?.localeDisplayNames?.languages;
if (!languages || typeof languages !== "object") throw new Error("CLDR pt languages.json has no language names.");
const languageAliases = JSON.parse(aliasesBytes.toString("utf8"))?.supplemental?.metadata?.alias?.languageAlias;
if (!languageAliases || typeof languageAliases !== "object") throw new Error("CLDR aliases.json has no language aliases.");
const plainName = (key) => (typeof languages[key] === "string" && languages[key].trim() ? languages[key] : null);
// A code CLDR does not name but replaces with another (cmn with zh) takes the replacement's name. For a member of a
// macrolanguage the menu form names the member ("chinês, mandarim" for cmn), so it comes first.
const aliasName = (key) => {
  const alias = languageAliases[key];
  if (!alias || typeof alias._replacement !== "string" || !/^[a-z]{2,3}$/.test(alias._replacement)) return null;
  return (alias._reason === "macrolanguage" ? plainName(`${alias._replacement}-alt-menu`) : null) ?? plainName(alias._replacement);
};
// The exact tag first (fa-AF is "dari"), then its base language, then CLDR's replacement of it; null when none is named.
const languageName = (code) => plainName(code) ?? plainName(code.split("-")[0]) ?? aliasName(code.split("-")[0]);

// Territory names of every listed locale, keyed by the ISO alpha-2 codes of the records, in record order.
const localeUrl = (locale) => `${base}/cldr-json/cldr-localenames-full/main/${locale}/territories.json`;
const localeResponses = {};
const namesByLocale = {};
let englishTerritories = null;
const countries = JSON.parse(await readFile(resolve(datasetDir, "countries.json"), "utf8"));
for (const locale of nameLocales) {
  const bytes = (await fetchSource(localeUrl(locale))).bytes;
  localeResponses[locale] = sha256(bytes);
  const localeTerritories = JSON.parse(bytes.toString("utf8"))?.main?.[locale]?.localeDisplayNames?.territories;
  if (!localeTerritories || typeof localeTerritories !== "object") throw new Error(`CLDR ${locale} territories.json has no territory names.`);
  if (locale === "en") englishTerritories = localeTerritories;
  const names = {};
  for (const country of countries) {
    const name = localeTerritories[country.codes.iso2];
    if (typeof name === "string" && name.trim()) names[country.codes.iso2] = name.trim();
  }
  if (Object.keys(names).length < countries.length * 0.98) throw new Error(`CLDR ${locale} names fewer than 98% of the codes.`);
  namesByLocale[locale] = names;
}
// Currency names (cldr-numbers-full, displayName) of the ISO 4217 codes the records use, and language names of the base
// language codes they use (ISO 639: "pt" for "pt-BR") and of the official languages in facts.json (Wikidata: "kea",
// "cmn"). Languages CLDR does not name are left out.
const currencyCodes = [...new Set(countries.flatMap((country) => country.currencies.map((currency) => currency.code)))].sort();
const factsForLanguages = await readFile(resolve(datasetDir, "facts.json"), "utf8").then(JSON.parse).catch((error) => {
  if (error.code === "ENOENT") return {};
  throw error;
});
const officialCodes = [...new Set(Object.values(factsForLanguages).flatMap((fact) => fact.officialLanguages ?? []))].sort();
const geoNamesLanguageCodes = [...new Set(countries.flatMap((country) => country.languages.map((tag) => tag.split("-")[0].toLowerCase())))].sort();
const languageCodes = [...new Set([...geoNamesLanguageCodes, ...officialCodes])].sort();
// A code a locale does not name but CLDR replaces takes the replacement's name: a macrolanguage member its menu form
// ("Chinese, Mandarin" for cmn), an overlong code its short tag (prs is fa-AF, "Dari"). Other replacements (legacy ones)
// name a different language and are not used.
const localeLanguageName = (localeLanguages, code) => {
  const plain = (key) => (typeof localeLanguages[key] === "string" && localeLanguages[key].trim() ? localeLanguages[key].trim() : undefined);
  if (plain(code)) return plain(code);
  const alias = languageAliases[code];
  const replacement = typeof alias?._replacement === "string" && /^[a-z]{2,3}(?:_[A-Z]{2}|-[A-Z]{2})?$/.test(alias._replacement) ? alias._replacement.replace("_", "-") : null;
  if (!replacement) return undefined;
  if (alias._reason === "macrolanguage") return plain(`${replacement}-alt-menu`) ?? plain(replacement);
  return alias._reason === "overlong" ? plain(replacement) : undefined;
};
const currencyResponses = {};
const languageResponses = {};
const currencyNamesByLocale = {};
const languageNamesByLocale = {};
for (const locale of nameLocales) {
  const currencyBytes = (await fetchSource(`${base}/cldr-json/cldr-numbers-full/main/${locale}/currencies.json`)).bytes;
  currencyResponses[locale] = sha256(currencyBytes);
  const currencies = JSON.parse(currencyBytes.toString("utf8"))?.main?.[locale]?.numbers?.currencies;
  if (!currencies || typeof currencies !== "object") throw new Error(`CLDR ${locale} currencies.json has no currency names.`);
  const currencyNames = {};
  for (const code of currencyCodes) {
    const name = currencies[code]?.displayName;
    if (typeof name === "string" && name.trim()) currencyNames[code] = name.trim();
  }
  if (Object.keys(currencyNames).length < currencyCodes.length * 0.98) throw new Error(`CLDR ${locale} names fewer than 98% of the currencies.`);
  currencyNamesByLocale[locale] = currencyNames;

  const languageBytes = locale === "pt" ? languagesBytes : (await fetchSource(`${base}/cldr-json/cldr-localenames-full/main/${locale}/languages.json`)).bytes;
  languageResponses[locale] = sha256(languageBytes);
  const localeLanguages = JSON.parse(languageBytes.toString("utf8"))?.main?.[locale]?.localeDisplayNames?.languages;
  if (!localeLanguages || typeof localeLanguages !== "object") throw new Error(`CLDR ${locale} languages.json has no language names.`);
  const languageNames = {};
  for (const code of languageCodes) {
    const name = localeLanguageName(localeLanguages, code);
    if (name) languageNames[code] = name;
  }
  // CLDR leaves out rare languages GeoNames lists (about a fifth of the codes in the least covered locales).
  // The share counts GeoNames' codes only: the rarer official ones (sign languages, creoles) would lower it for small locales.
  if (geoNamesLanguageCodes.filter((code) => languageNames[code]).length < geoNamesLanguageCodes.length * 0.4) throw new Error(`CLDR ${locale} names fewer than 40% of the languages.`);
  languageNamesByLocale[locale] = languageNames;
}
// Country conventions from CLDR supplemental data (cldr-core): week, hour cycle, units, paper size, UN M49 region,
// most likely locale and currency digits, keyed by ISO alpha-2 code in record order.
if (!englishTerritories) throw new Error("CLDR en territories are needed for the UN region names.");
const supplementalUrl = (file) => `${base}/cldr-json/cldr-core/supplemental/${file}.json`;
const supplementalFiles = ["weekData", "timeData", "measurementData", "likelySubtags", "currencyData", "territoryContainment"];
const supplementalResponses = {};
const supplemental = {};
for (const file of supplementalFiles) {
  const bytes = (await fetchSource(supplementalUrl(file))).bytes;
  supplementalResponses[file] = { url: supplementalUrl(file), sha256: sha256(bytes) };
  const value = JSON.parse(bytes.toString("utf8"))?.supplemental?.[file];
  if (!value || typeof value !== "object") throw new Error(`CLDR supplemental ${file}.json has no ${file}.`);
  supplemental[file] = value;
}
const conventionTables = { ...supplemental, parents: regionParents(supplemental.territoryContainment), regionNames: englishTerritories };
const countryConventions = Object.fromEntries(countries.map((country) => [country.codes.iso2,
  conventions(conventionTables, country.codes.iso2, [...new Set(country.currencies.map((currency) => currency.code))])]));
const conventionsHash = sha256(JSON.stringify(countryConventions));
const withoutRegion = Object.entries(countryConventions).filter(([, entry]) => !entry.region).map(([code]) => code);

const namesByKind = { country: namesByLocale, currency: currencyNamesByLocale, language: languageNamesByLocale };
const nameFilesSha256 = namesSha256(namesByKind);
const oldManifest = JSON.parse(await readFile(resolve(datasetDir, "manifest.json"), "utf8"));
// How many language codes each locale leaves unnamed, stated from the data rather than written by hand.
const unnamedLanguages = Object.values(languageNamesByLocale).map((names) => languageCodes.length - Object.keys(names).length);
const languageGap = `between ${Math.min(...unnamedLanguages)} and ${Math.max(...unnamedLanguages)} of the ${languageCodes.length} codes`;
// Official languages CLDR does not name, by code, in English and Brazilian Portuguese: they stay codes.
const officialGap = ["en", "pt"].map((locale) => `${locale}: ${officialCodes.filter((code) => !languageNamesByLocale[locale]?.[code]).join(", ") || "none"}`).join("; ");
let named = 0;
for (const country of countries) {
  // Only the plain territory key: "-alt-short" and "-alt-variant" forms are not used.
  const name = territories[country.codes.iso2];
  const english = namesByLocale.en?.[country.codes.iso2];
  country.names = { ...country.names, cldrEnglish: typeof english === "string" && english.trim() ? english.trim() : null, cldrPortuguese: typeof name === "string" && name.trim() ? name : null };
  country.name = englishDisplayName(country.names);
  if (country.names.cldrPortuguese) named += 1;
  country.languageNamesPortuguese = country.languages.map(languageName);
}
assertNotShrunk("CLDR Portuguese country names", oldManifest.counts.cldrPortugueseNames ?? 0, named, 0.99);

const contentSha256 = sha256(JSON.stringify(countries));
const versionHash = countryVersionHash({ contentSha256, flagImageAssetsSha256: oldManifest.flagImageAssetsSha256 ?? null, boundariesSha256: oldManifest.boundariesSha256 ?? null, namesSha256: nameFilesSha256, factsSha256: oldManifest.factsSha256 ?? null, conventionsSha256: conventionsHash });
const oldVersionManifest = { ...oldManifest, contentSha256: oldManifest.versionHash ?? oldManifest.contentSha256 };
const cldrSource = {
  name: "Unicode CLDR", version: cldrVersion,
  url: `https://github.com/unicode-org/cldr-json/tree/${cldrVersion}/cldr-json/cldr-localenames-full/main`,
  license: "Unicode License v3", licenseUrl: "https://www.unicode.org/license.txt",
  sourceLicenseUrl: `https://github.com/unicode-org/cldr-json/blob/${cldrVersion}/LICENSE`,
  attribution: "Country, currency and language names in many languages, and country conventions, from the Unicode CLDR Project, © Unicode, Inc., under the Unicode License v3.",
  responses: { ...supplementalResponses, territories: { url: namesUrl, sha256: sha256(namesBytes) }, languages: { url: languagesUrl, sha256: sha256(languagesBytes) }, aliases: { url: aliasesUrl, sha256: sha256(aliasesBytes) }, license: { url: licenseUrl, sha256: sha256(licenseBytes) }, territoriesByLocale: localeResponses, currenciesByLocale: currencyResponses, languagesByLocale: languageResponses },
};
const manifest = {
  ...oldManifest,
  datasetVersion: nextDatasetVersion(oldVersionManifest, versionHash),
  importedAt: new Date().toISOString(),
  // Replace the CLDR entry where it is, so a re-import does not reorder the sources.
  sources: (oldManifest.sources ?? []).some((source) => source.name === cldrSource.name)
    ? oldManifest.sources.map((source) => (source.name === cldrSource.name ? cldrSource : source))
    : [...(oldManifest.sources ?? []), cldrSource],
  transformations: [...new Set([...(oldManifest.transformations ?? []).filter((line) => !line.startsWith("Added languageNamesPortuguese") && !line.startsWith(`Wrote ${nameKinds.currency}/`)), "Added names.cldrPortuguese from the Unicode CLDR \"pt\" (Brazilian Portuguese) territory names, matched by ISO alpha-2 code; alternative short and variant forms are not used.", "Added names.cldrEnglish from the Unicode CLDR \"en\" territory names and set name from it (see the name rule above).", "Added languageNamesPortuguese, aligned with languages: the CLDR \"pt\" name of each language tag, or of its base language, or of the language CLDR's languageAlias replaces it with (the menu form for a macrolanguage member: \"chinês, mandarim\" for cmn).", `Wrote ${nameKinds.country}/<locale>.json for ${nameLocales.length} CLDR locales with modern coverage: the plain territory name of each ISO alpha-2 code the records use; alternative short and variant forms are not used.`, `Wrote ${nameKinds.currency}/<locale>.json (CLDR currency display names of the ISO 4217 codes the records use) and ${nameKinds.language}/<locale>.json (CLDR names of the base ISO 639 language codes the records use and of the official languages in facts.json; a code the locale does not name takes the name of CLDR's replacement for it, the menu form for a macrolanguage member, "Chinese, Mandarin" for cmn, or the short tag of an overlong code, "Dari" for prs) for the same locales.`, "Wrote conventions.json from CLDR supplemental data, one entry per ISO alpha-2 code in record order, each value the territory's own or else CLDR's world default (001): locale is the likely subtags of und-<code> without the script where it is the language's usual one; week is weekData as Intl.Locale.prototype.getWeekInfo numbers it (1 Monday to 7 Sunday; weekend from weekendStart to weekendEnd); hourCycle is timeData's preferred symbol as an Intl hourCycle (h h12, H h23); measurementSystem and paperSize are measurementData's; temperatureUnit is fahrenheit where the temperature category (or else the measurement system) is US; region and subregion are the UN M49 continental region and subregion from territoryContainment without groupings, named in CLDR English; currencyDigits are currencyData's digits of each currency the record lists."])],
  limitations: [...new Set([...(oldManifest.limitations ?? []).filter((line) => !line.includes("retired AN and CS") && !line.startsWith("Language name files leave out") && !line.startsWith("Official languages CLDR does not name")), "names.cldrPortuguese and names.cldrEnglish are null for codes CLDR does not name.", "languageNamesPortuguese holds null for language codes CLDR does not name.", "Name files leave out codes the locale does not name; names are CLDR's, not official short or long forms.", `Language name files leave out rare languages CLDR does not name in that locale (${languageGap}).`, `Official languages CLDR does not name stay codes in the spreadsheets and have no getLanguageName (${officialGap}).`, `conventions.json gives CLDR's conventions for each territory, which describe common usage, not law. locale is CLDR's single most likely locale, not a list of the languages used. ${withoutRegion.length} codes have no UN region (${withoutRegion.join(", ") || "none"}); Antarctica's subregion is CLDR's QO (Outlying Oceania), which is not a UN M49 code.`])],
  counts: { ...oldManifest.counts, cldrPortugueseNames: named, nameLocales: nameLocales.length, currencyNameCodes: currencyCodes.length, languageNameCodes: languageCodes.length, countriesWithConventions: Object.keys(countryConventions).length },
  namesSha256: nameFilesSha256,
  conventionsSha256: conventionsHash,
  packageFiles: [...new Set([...(oldManifest.packageFiles ?? []), ...Object.values(nameKinds).map((folder) => `${folder}/*.json`), "conventions.json"])],
  versionHash,
  contentSha256,
};

const staged = await createStagingDirectory(datasetDir, { copyExisting: true });
try {
  await writeFile(resolve(staged.stage, "countries.json"), `${JSON.stringify(countries)}\n`);
  for (const [kind, folder] of Object.entries(nameKinds)) {
    await rm(resolve(staged.stage, folder), { recursive: true, force: true });
    await mkdir(resolve(staged.stage, folder), { recursive: true });
    for (const [locale, names] of Object.entries(namesByKind[kind])) await writeFile(resolve(staged.stage, folder, `${locale}.json`), `${JSON.stringify(names)}\n`);
  }
  await writeFile(resolve(staged.stage, "conventions.json"), `${JSON.stringify(countryConventions)}\n`);
  await writeFile(resolve(staged.stage, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`);
  if (sha256((await readFile(resolve(staged.stage, "conventions.json"), "utf8")).trimEnd()) !== conventionsHash) throw new Error("Staged CLDR conventions do not match their hash.");
  const checked = JSON.parse(await readFile(resolve(staged.stage, "countries.json"), "utf8"));
  const checkedManifest = JSON.parse(await readFile(resolve(staged.stage, "manifest.json"), "utf8"));
  if (checkedManifest.contentSha256 !== sha256(JSON.stringify(checked)) || checked.filter((country) => country.names.cldrPortuguese).length !== checkedManifest.counts.cldrPortugueseNames) {
    throw new Error("Staged country records and CLDR manifest are inconsistent.");
  }
  await promoteDirectory(staged.stage, datasetDir);
} finally {
  await rm(staged.stage, { recursive: true, force: true });
}
await mkdir(resolve(root, "LICENSES"), { recursive: true });
await writeFile(resolve(root, "LICENSES/Unicode-3.0.txt"), licenseBytes);
await writeFile(resolve(root, "src/global/country-name-loaders.ts"), nameLoaderModule(nameLocales));
console.log(`Added ${named} CLDR ${cldrVersion} Portuguese country names; ${countries.length - named} codes have none. Wrote names for ${nameLocales.length} locales.`);
