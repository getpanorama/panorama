// SPDX-License-Identifier: Apache-2.0
// Facts about countries and their first-level divisions from Wikidata (CC0) and Natural Earth: capitals, official
// languages, driving side, landlocked, highest point, population, area, bordering divisions and coasts. Importing
// this module loads the country facts (about 8 KB gzipped) and no country records; each country's division facts are a
// separate file, loaded by the first call that asks for that country.
import countryFactsJson from "../../datasets/geography/global-countries/facts.json" with { type: "json" };
import { divisionFactLoaders } from "./division-fact-loaders.js";
import { geoNamesDivisionCode } from "./division-code.js";
import { countryIso2 } from "./country-code.js";
import type { CountryFacts, DivisionFacts } from "./types.js";
import { freezeSnapshot, type DeepReadonly } from "../shared/immutable.js";
import { requireText } from "../shared/input.js";

export type { CountryFacts, DatedFigure, DivisionFacts } from "./types.js";
export type { DeepReadonly } from "../shared/immutable.js";

const countryFacts = /* @__PURE__ */ freezeSnapshot(countryFactsJson as unknown as Record<string, CountryFacts>);

/**
 * The Wikidata and Natural Earth facts of a country or area.
 * @param code ISO alpha-2, alpha-3 or numeric code, case-insensitive (`"BR"`, `"BRA"`, `"076"`); for a Panorama ID, pass `getCountry(id)?.codes.iso2`.
 * @returns The frozen facts, or `undefined` for an unknown code.
 * @throws {TypeError} When `code` is not a string.
 * @example getCountryFacts("BR")?.drivingSide // "right"
 */
export function getCountryFacts(code: string): DeepReadonly<CountryFacts> | undefined {
  const wanted = countryIso2(requireText(code, "code"));
  return Object.hasOwn(countryFacts, wanted) ? countryFacts[wanted] : undefined;
}

const loaded = new Map<string, Promise<DeepReadonly<Record<string, DivisionFacts>>>>();
const empty = () => freezeSnapshot({}) as DeepReadonly<Record<string, DivisionFacts>>;

/**
 * Loads the facts of every first-level division of one country, by GeoNames code, in GeoNames code order.
 * @param code ISO alpha-2, alpha-3 or numeric code of the country, case-insensitive.
 * @returns A promise of frozen facts by GeoNames code (`"BR.27"`); `{}` for an unknown country or one without divisions.
 * @throws {TypeError} When `code` is not a string (the promise is rejected).
 * @example Object.keys(await loadCountryDivisionFacts("BR")).length // 27
 */
export function loadCountryDivisionFacts(code: string): Promise<DeepReadonly<Record<string, DivisionFacts>>> {
  let wanted: string;
  try { wanted = countryIso2(requireText(code, "code")); } catch (error) { return Promise.reject(error); }
  return loadByIso2(wanted);
}

// loadDivisionFacts already has the alpha-2 code, so a bundle with it alone carries no code table.
function loadByIso2(wanted: string): Promise<DeepReadonly<Record<string, DivisionFacts>>> {
  const load = Object.hasOwn(divisionFactLoaders, wanted) ? divisionFactLoaders[wanted] : undefined;
  if (!load) return Promise.resolve(empty());
  let pending = loaded.get(wanted);
  if (!pending) {
    pending = load().then((module) => freezeSnapshot(module.default as Record<string, DivisionFacts>) as DeepReadonly<Record<string, DivisionFacts>>);
    pending.catch(() => loaded.delete(wanted));
    loaded.set(wanted, pending);
  }
  return pending;
}

/**
 * Loads the Wikidata and Natural Earth facts of one first-level division, loading only its country's file.
 * @param code GeoNames code (`"BR.27"`) or ISO 3166-2 code (`"BR-SP"`), case-insensitive.
 * @returns A promise of the frozen facts, or of `undefined` for an unknown code.
 * @throws {TypeError} When `code` is not a string (the promise is rejected).
 * @example (await loadDivisionFacts("BR-SP"))?.neighbours // ["BR.11", "BR.15", "BR.18", "BR.21"]
 */
export async function loadDivisionFacts(code: string): Promise<DeepReadonly<DivisionFacts> | undefined> {
  const geoNames = await geoNamesDivisionCode(code);
  if (!geoNames) return undefined;
  const facts = await loadByIso2(geoNames.slice(0, 2));
  return Object.hasOwn(facts, geoNames) ? facts[geoNames] : undefined;
}
