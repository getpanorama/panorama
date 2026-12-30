// SPDX-License-Identifier: Apache-2.0
// What the world read and what the news covered last week. A weekly snapshot: `weeklyTrendsManifest.referencePeriod`
// gives the week.
import { countries } from "../global/country-data.js";
import { aliasedCode } from "../global/country-aliases.js";
import { newsAttention, weeklyTrendsManifest, wikipediaTrends } from "./data.js";
import type { NewsAttention, WikipediaTrend } from "./data.js";
import { freezeSnapshot, type DeepReadonly } from "../shared/immutable.js";
import { requireText } from "../shared/input.js";

function countryIdOf(identifier: string): string | undefined {
  const value = requireText(identifier, "country");
  const code = aliasedCode(value) ?? value.toUpperCase();
  return countries.find((candidate) => candidate.id === value || candidate.codes.iso2 === code || candidate.codes.iso3 === code || (/^\d{1,3}$/.test(value) && candidate.codes.isoNumeric === value.padStart(3, "0")))?.id;
}

const trendLanguageAliases: Readonly<Record<string, string>> = { nb: "no", nn: "no", iw: "he", in: "id", ji: "yi", mo: "ro" };

/**
 * The most read articles of the week in one Wikipedia language edition, most read first.
 * @param language Language code or BCP 47 tag: `"pt"`, `"pt-BR"`, `"en"`, `"ja"`. A tag uses its base language.
 * @returns Frozen articles (up to 50); `[]` for an edition without a list. `wikipediaTrendLanguages` lists the editions.
 * @throws {TypeError} When `language` is not a string.
 * @example getWikipediaTrends("pt")[0]?.title
 */
export function getWikipediaTrends(language: string): DeepReadonly<WikipediaTrend[]> {
  const [first = "", second = ""] = requireText(language, "language").replace(/_/g, "-").split("-").map((part) => part.toLowerCase());
  // Browsers send "nb-NO" for Norwegian (the "no" edition) and a few legacy tags; "zh-yue" is Cantonese, not Chinese.
  // A longer subtag names another edition ("zh-classical", "zh-min-nan", "be-tarask"), not the base language.
  const base = Object.hasOwn(trendLanguageAliases, first) ? trendLanguageAliases[first]! : first;
  if (second && !/^([a-z]{2,4}|\d[a-z\d]{2,7})$/.test(second)) return freezeSnapshot([]);
  const wanted = /^[a-z]{3}$/.test(second) && first === "zh" ? second : base;
  return freezeSnapshot(wikipediaTrends.filter((row) => row.scope === "language" && row.language === wanted));
}

/**
 * The Wikipedia articles people in one country read most during the week, in any language edition.
 * @param country Panorama ID, ISO alpha-2, alpha-3 or numeric code.
 * @returns Frozen articles (up to 20); `[]` for a country Wikimedia publishes no list for.
 * @throws {TypeError} When `country` is not a string.
 * @example getCountryWikipediaTrends("BR").map((article) => article.title)
 */
export function getCountryWikipediaTrends(country: string): DeepReadonly<WikipediaTrend[]> {
  const countryId = countryIdOf(country);
  return freezeSnapshot(countryId ? wikipediaTrends.filter((row) => row.scope === "country" && row.countryId === countryId) : []) as DeepReadonly<WikipediaTrend[]>;
}

/**
 * News attention of the week, from GDELT: for one country, or for every country, most covered first.
 * @param country Panorama ID, ISO alpha-2, alpha-3 or numeric code; omit it for all countries.
 * @returns Frozen rows; `[]` when the country had no coded news events.
 * @throws {TypeError} When `country` is given and is not a string.
 * @example getNewsAttention().slice(0, 5).map((row) => row.countryCode)
 */
export function getNewsAttention(country?: string): DeepReadonly<NewsAttention[]> {
  if (country === undefined) return freezeSnapshot([...newsAttention]);
  const countryId = countryIdOf(country);
  return freezeSnapshot(countryId ? newsAttention.filter((row) => row.countryId === countryId) : []) as DeepReadonly<NewsAttention[]>;
}

/** Language codes of the Wikipedia editions with a weekly list, sorted. */
export const wikipediaTrendLanguages: readonly string[] = /* @__PURE__ */ (() => Object.freeze([...new Set(wikipediaTrends.filter((row) => row.scope === "language").map((row) => row.language))].sort()))();

export { wikipediaTrends, newsAttention, weeklyTrendsManifest };
export type { NewsAttention, WeeklyTrendsManifest, WikipediaTrend } from "./data.js";
export type { DeepReadonly } from "../shared/immutable.js";
