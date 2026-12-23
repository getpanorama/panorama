// SPDX-License-Identifier: Apache-2.0
// Shared by the weekly trends importer and validator.
import { createHash } from "node:crypto";

/** Wikipedia language editions with a weekly top list: the 30 most read editions. */
export const trendLanguages = Object.freeze(["en", "ja", "de", "es", "ru", "fr", "it", "zh", "pt", "pl", "fa", "ar", "nl", "id", "tr", "uk", "ko", "vi", "he", "sv", "cs", "hu", "th", "fi", "ro", "hi", "bn", "el", "da", "no"]);

/** The last complete week before `today`, Monday to Sunday in UTC: `{ from, to, days }` as YYYY-MM-DD. */
export function trendWeek(today) {
  const day = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate()));
  const sinceSunday = day.getUTCDay() === 0 ? 7 : day.getUTCDay();
  const sunday = new Date(day); sunday.setUTCDate(day.getUTCDate() - sinceSunday);
  const days = Array.from({ length: 7 }, (_, index) => {
    const date = new Date(sunday); date.setUTCDate(sunday.getUTCDate() - 6 + index);
    return date.toISOString().slice(0, 10);
  });
  return { from: days[0], to: days[6], days };
}

/** The dataset version follows both files: the Wikipedia rankings and the news attention. */
export function weeklyTrendsVersionHash({ contentSha256, newsSha256 }) {
  return createHash("sha256").update(JSON.stringify({ contentSha256, newsSha256 })).digest("hex");
}

/**
 * The importer makes about 2,000 requests; the manifest records one hash per kind of request (siteinfo, top, country,
 * geonames, gdelt): the SHA-256 of the JSON of `[key, responseSha256]` pairs in request order, and how many there were.
 */
export function summarizeResponses(responses) {
  const groups = new Map();
  for (const [key, hash] of Object.entries(responses)) {
    const kind = key.split(":")[0];
    groups.set(kind, [...(groups.get(kind) ?? []), [key, hash]]);
  }
  return Object.fromEntries([...groups].map(([kind, entries]) => [kind, { requests: entries.length, sha256: createHash("sha256").update(JSON.stringify(entries)).digest("hex") }]));
}
