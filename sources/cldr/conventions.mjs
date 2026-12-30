// SPDX-License-Identifier: Apache-2.0
// Country conventions from Unicode CLDR supplemental data: the week, the clock, units, paper, the UN M49 region, the
// most likely locale and the decimal digits of each currency. Kept apart from the importer so the rules can be tested
// without the network.

const weekdays = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];
// 1 is Monday and 7 Sunday, as Intl.Locale.prototype.getWeekInfo() numbers them.
const dayNumber = (day) => {
  const index = weekdays.indexOf(day);
  if (index < 0) throw new Error(`CLDR weekData has an unknown day: ${day}`);
  return index + 1;
};
// CLDR's preferred hour symbol, as the Intl hourCycle names it.
const hourCycles = { h: "h12", H: "h23", K: "h11", k: "h24" };
// The five continental M49 regions (CLDR's region containment of 001 without groupings).
export const continentalRegions = ["002", "009", "019", "142", "150"];

/** A territory's value in a CLDR table keyed by region, or the world default ("001"). */
const byRegion = (table, iso2) => (Object.hasOwn(table, iso2) ? table[iso2] : table["001"]);

/** The week of a territory: first day, weekend days (start to end, wrapping past Sunday) and minimal days. */
export function week(weekData, iso2) {
  const firstDay = dayNumber(byRegion(weekData.firstDay, iso2));
  const start = dayNumber(byRegion(weekData.weekendStart, iso2));
  const end = dayNumber(byRegion(weekData.weekendEnd, iso2));
  const weekend = [];
  for (let day = start; ; day = (day % 7) + 1) {
    weekend.push(day);
    if (day === end) break;
  }
  const minimalDays = Number(byRegion(weekData.minDays, iso2));
  if (!Number.isInteger(minimalDays) || minimalDays < 1 || minimalDays > 7) throw new Error(`CLDR weekData has no valid minDays for ${iso2}`);
  return { firstDay, weekend: weekend.sort((a, b) => a - b), minimalDays };
}

/** The preferred hour cycle of a territory ("h12" or "h23"). */
export function hourCycle(timeData, iso2) {
  const preferred = byRegion(timeData, iso2)?._preferred;
  const cycle = hourCycles[preferred];
  if (!cycle) throw new Error(`CLDR timeData has no known preferred hour symbol for ${iso2}: ${preferred}`);
  return cycle;
}

/**
 * The direct M49 parents of each region and territory, from CLDR's containment without groupings, deprecated or
 * grouping-status entries (so "BR" has "005", South America, and "005" has "019", the Americas).
 */
export function regionParents(territoryContainment) {
  const parents = {};
  for (const [key, value] of Object.entries(territoryContainment)) {
    if (key.includes("-status-") || value._grouping === "true" || !Array.isArray(value._contains)) continue;
    for (const child of value._contains) {
      if (Object.hasOwn(parents, child) && parents[child] !== key) throw new Error(`CLDR containment puts ${child} in both ${parents[child]} and ${key}`);
      parents[child] = key;
    }
  }
  return parents;
}

/** The M49 subregion and continental region of a territory, with their English names; null where CLDR has none. */
export function unRegions(parents, regionNames, iso2) {
  const named = (code) => {
    const name = regionNames[code];
    if (typeof name !== "string" || !name.trim()) throw new Error(`CLDR has no English name for region ${code}`);
    return { code, name };
  };
  const subregion = parents[iso2];
  if (!subregion) return { region: null, subregion: null };
  if (continentalRegions.includes(subregion)) return { region: named(subregion), subregion: null };
  const region = parents[subregion];
  if (!continentalRegions.includes(region)) throw new Error(`CLDR containment puts ${iso2} under ${subregion}, which is in no continental region`);
  return { region: named(region), subregion: named(subregion) };
}

/**
 * The most likely locale of a territory ("pt-BR"; "zh-Hant-TW" where the script is not the language's usual one).
 * As CLDR's add-likely-subtags does, a territory without its own und-<code> entry takes the language and script of
 * "und" (English, Latin) and keeps its region, so "GB" is "en-GB".
 */
export function likelyLocale(likelySubtags, iso2) {
  const full = likelySubtags[`und-${iso2}`] ?? likelySubtags.und;
  if (typeof full !== "string") throw new Error(`CLDR likely subtags have no entry for und-${iso2} or und`);
  const [language, script, region] = full.split("-");
  if (!likelySubtags[`und-${iso2}`]) return `${language}-${iso2}`;
  if (region !== iso2) throw new Error(`CLDR likely subtags for ${iso2} name another region: ${full}`);
  // The script stays only where the language alone would suggest another one (und-RS is sr-Cyrl-RS, sr is Cyrillic, so
  // it drops; und-TW is zh-Hant-TW, zh alone is Hans, so it stays).
  const languageScript = likelySubtags[language]?.split("-")[1];
  return script && script !== languageScript ? `${language}-${script}-${region}` : `${language}-${region}`;
}

/** The decimal digits of a currency (2 unless CLDR says otherwise; JPY 0, BHD 3). */
export function currencyDigits(currencyData, code) {
  const fractions = currencyData.fractions;
  const digits = Number((Object.hasOwn(fractions, code) ? fractions[code] : fractions.DEFAULT)._digits);
  if (!Number.isInteger(digits) || digits < 0 || digits > 4) throw new Error(`CLDR currencyData has no valid digits for ${code}`);
  return digits;
}

/** The conventions of one territory, in the order the snapshot stores them. */
export function conventions({ weekData, timeData, measurementData, likelySubtags, currencyData, parents, regionNames }, iso2, currencyCodes) {
  const measurementSystem = byRegion(measurementData.measurementSystem, iso2);
  const temperature = byRegion(measurementData["measurementSystem-category-temperature"] ?? {}, iso2) ?? measurementSystem;
  const paperSize = byRegion(measurementData.paperSize, iso2);
  if (!["metric", "US", "UK"].includes(measurementSystem)) throw new Error(`CLDR measurementSystem for ${iso2} is unknown: ${measurementSystem}`);
  if (!["A4", "US-Letter"].includes(paperSize)) throw new Error(`CLDR paperSize for ${iso2} is unknown: ${paperSize}`);
  return {
    locale: likelyLocale(likelySubtags, iso2),
    week: week(weekData, iso2),
    hourCycle: hourCycle(timeData, iso2),
    measurementSystem,
    temperatureUnit: temperature === "US" ? "fahrenheit" : "celsius",
    paperSize,
    ...unRegions(parents, regionNames, iso2),
    currencyDigits: Object.fromEntries(currencyCodes.map((code) => [code, currencyDigits(currencyData, code)])),
  };
}
