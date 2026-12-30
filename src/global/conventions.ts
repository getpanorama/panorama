// SPDX-License-Identifier: Apache-2.0
// Country conventions from Unicode CLDR: the week, the clock, units, paper size, the UN M49 region, the most likely
// locale and currency digits. Importing this module loads the conventions (about 5 KB gzipped) and no country records.
import conventionsJson from "../../datasets/geography/global-countries/conventions.json" with { type: "json" };
import { countryIso2 } from "./country-code.js";
import type { CountryConventions } from "./types.js";
import { freezeSnapshot, type DeepReadonly } from "../shared/immutable.js";
import { requireText } from "../shared/input.js";

export type { CountryConventions, UnRegion } from "./types.js";
export type { DeepReadonly } from "../shared/immutable.js";

const conventions = /* @__PURE__ */ freezeSnapshot(conventionsJson as unknown as Record<string, CountryConventions>);

/**
 * The CLDR conventions of a country or area: first day of the week, weekend, 12- or 24-hour clock, measurement system,
 * temperature unit, paper size, UN region and subregion, most likely locale and the decimal digits of its currencies.
 * @param code ISO alpha-2, alpha-3 or numeric code, case-insensitive (`"BR"`, `"BRA"`, `"076"`); for a Panorama ID, pass `getCountry(id)?.codes.iso2`.
 * @returns The frozen conventions, or `undefined` for an unknown code.
 * @throws {TypeError} When `code` is not a string.
 * @example getCountryConventions("US")?.paperSize // "US-Letter"
 */
export function getCountryConventions(code: string): DeepReadonly<CountryConventions> | undefined {
  const wanted = countryIso2(requireText(code, "code"));
  return Object.hasOwn(conventions, wanted) ? conventions[wanted] : undefined;
}

/**
 * The ISO alpha-2 codes of the countries and areas in a UN M49 region or subregion, in record order.
 * @param code M49 code of a region (`"019"` Americas) or subregion (`"005"` South America).
 * @returns The codes; `[]` for a code no country is in.
 * @throws {TypeError} When `code` is not a string.
 * @example getCountryCodesInRegion("005").length // 16
 */
export function getCountryCodesInRegion(code: string): readonly string[] {
  const text = requireText(code, "code").trim().toUpperCase();
  // M49 codes are three digits; "5" means "005", as numeric country codes do elsewhere.
  const wanted = /^\d{1,2}$/.test(text) ? text.padStart(3, "0") : text;
  return Object.freeze(Object.keys(conventions).filter((iso2) => conventions[iso2]?.region?.code === wanted || conventions[iso2]?.subregion?.code === wanted));
}
