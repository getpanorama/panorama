// SPDX-License-Identifier: Apache-2.0
import observationsJson from "../../datasets/trends/weekly-trends/observations.json" with { type: "json" };
import newsJson from "../../datasets/trends/weekly-trends/news.json" with { type: "json" };
import manifestJson from "../../datasets/trends/weekly-trends/manifest.json" with { type: "json" };
import { freezeSnapshot, type DeepReadonly } from "../shared/immutable.js";

/** One of the most read Wikipedia articles of the week, in a language edition or from a country. */
export interface WikipediaTrend {
  readonly id: string;
  /** `"language"`: ranked within one Wikipedia edition; `"country"`: ranked among what people in one country read, in any edition. */
  readonly scope: "language" | "country";
  /** Language code of the Wikipedia edition (`"pt"` for pt.wikipedia). */
  readonly language: string;
  readonly project: string;
  /** ISO alpha-2 code for `scope: "country"`; `null` otherwise. */
  readonly countryCode: string | null;
  readonly countryId: string | null;
  readonly rank: number;
  readonly title: string;
  readonly url: string;
  /** Views summed over the days the article was in the daily top list (rounded up by Wikimedia for country lists). */
  readonly views: number;
  /**
   * Exact weekly views of the article in its edition (user traffic): the four weeks before the reference week, then the
   * reference week. `null` for country lists (Wikimedia publishes no daily series by country) or without data.
   */
  readonly weeklyViews: readonly number[] | null;
  /**
   * The reference week's views divided by the average of the four weeks before, rounded to two decimals: `3` means
   * three times the usual, `0.5` half. `null` when there is nothing to compare with (a new article, a country list).
   */
  readonly baselineRatio: number | null;
}

/** How much the news covered a country during the week, from GDELT. */
export interface NewsAttention {
  readonly countryCode: string;
  readonly countryId: string;
  /** Machine-coded news events located in the country. */
  readonly events: number;
  /** Articles that reported those events. */
  readonly articles: number;
  /** Average tone of the coverage, weighted by articles: roughly -10 (negative) to +10 (positive). */
  readonly averageTone: number;
  /** Articles in the four weeks before the reference week, then in the reference week (equal to `articles`). */
  readonly weeklyArticles: readonly number[];
  /** `articles` divided by the average of the four weeks before, rounded to two decimals; `null` when any of the four weeks before had no articles. */
  readonly baselineRatio: number | null;
}

export interface WeeklyTrendsManifest {
  readonly id: string;
  readonly datasetVersion: string;
  readonly importedAt: string;
  /** The week, Monday to Sunday (UTC). */
  readonly referencePeriod: { readonly from: string; readonly to: string };
  readonly counts: { readonly observations: number; readonly wikipediaLanguageArticles: number; readonly wikipediaCountryArticles: number; readonly wikipediaLanguages: number; readonly wikipediaCountries: number; readonly newsCountries: number };
  readonly contentSha256: string;
}

export const wikipediaTrends: DeepReadonly<WikipediaTrend[]> = /* @__PURE__ */ freezeSnapshot(observationsJson as WikipediaTrend[]);
export const newsAttention: DeepReadonly<NewsAttention[]> = /* @__PURE__ */ freezeSnapshot(newsJson as NewsAttention[]);
export const weeklyTrendsManifest: DeepReadonly<WeeklyTrendsManifest> = /* @__PURE__ */ freezeSnapshot(manifestJson as WeeklyTrendsManifest);
