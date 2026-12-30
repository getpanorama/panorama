// SPDX-License-Identifier: Apache-2.0
// States, provinces and regions on their own, without the 172,000 places: a browser form that lists a country's
// states imports this subpath (under 1 MB of data) instead of global/cities (about 19 MB).
import divisionsJson from "../../datasets/geography/global-cities/divisions.json" with { type: "json" };
import { aliasedCode } from "./country-aliases.js";
import { countries } from "./country-data.js";
import type { AdministrativeDivision, GlobalCity } from "./types.js";
import { freezeSnapshot, type DeepReadonly } from "../shared/immutable.js";
import { nameMatchRank, normalizeName, requireText } from "../shared/input.js";

/** GeoNames first-level administrative divisions (states, provinces, regions), sorted by code. */
export const administrativeDivisions: DeepReadonly<AdministrativeDivision[]> = /* @__PURE__ */ freezeSnapshot(divisionsJson as AdministrativeDivision[]);
export type { AdministrativeDivision } from "./types.js";
export type { DeepReadonly } from "../shared/immutable.js";

function findCountry(identifier: string) {
  const value = requireText(identifier, "identifier");
  const code = aliasedCode(value) ?? value.toUpperCase();
  return countries.find((candidate) => candidate.id === value || candidate.codes.iso2 === code || candidate.codes.iso3 === code || (/^\d{1,3}$/.test(value) && candidate.codes.isoNumeric === value.padStart(3, "0")));
}

let divisionIndex: Map<string, DeepReadonly<AdministrativeDivision>> | undefined;

/**
 * Returns a first-level division by its GeoNames code (`"BR.27"`) or its ISO 3166-2 code (`"BR-SP"`), case-insensitive.
 * With a country, the code may leave the country out: `getAdministrativeDivision("SP", "BR")`. A short code is read as
 * ISO 3166-2 first, then as GeoNames: in 34 countries they differ (in Japan, ISO "13" is Tokyo and GeoNames "13" is
 * Hyōgo). For a place's division, use `getCityAdministrativeDivision`; otherwise pass a full code (`"JP-13"`, `"JP.13"`).
 * @returns The division; `undefined` when none matches.
 * @throws {TypeError} When `code` (or `country`, if given) is not a string.
 */
export function getAdministrativeDivision(code: string, country?: string): DeepReadonly<AdministrativeDivision> | undefined {
  divisionIndex ??= new Map(administrativeDivisions.flatMap((division) => [[division.code, division], ...(division.isoCode ? [[division.isoCode, division] as const] : [])]));
  const key = requireText(code, "code").trim().toUpperCase();
  const direct = divisionIndex.get(key);
  if (country === undefined) return direct;
  const iso2 = findCountry(country)?.codes.iso2;
  // "BR-SP" with country "US" is not a US state: a qualified code must belong to the country given.
  if (direct) return iso2 && direct.countryCode === iso2 ? direct : undefined;
  return iso2 ? divisionIndex.get(`${iso2}-${key}`) ?? divisionIndex.get(`${iso2}.${key}`) : undefined;
}

/**
 * Returns the first-level divisions of a country (Panorama ID, ISO-2, ISO-3 or numeric code), sorted by code.
 * The order is the GeoNames code, not the name: sort a copy by name for display.
 * @example [...getAdministrativeDivisions("BR")].sort((a, b) => a.name.localeCompare(b.name, "pt-BR")).map((state) => state.name) // ["Acre", "Alagoas", "Amapá", …]
 * @returns Frozen divisions; `[]` when the country is unknown.
 * @throws {TypeError} When `identifier` is not a string.
 */
export function getAdministrativeDivisions(identifier: string): DeepReadonly<AdministrativeDivision[]> {
  const country = findCountry(identifier);
  return freezeSnapshot(country ? administrativeDivisions.filter((division) => division.countryId === country.id) : []) as DeepReadonly<AdministrativeDivision[]>;
}

/**
 * Returns the first-level division a place belongs to, from a place of `loadCities` or `getCitiesByCountry`.
 * Lives here too so a browser form that uses `global/cities/load` can find a city's state without importing every place.
 * @example getCityAdministrativeDivision((await loadCities("BR"))[0])?.name
 * @returns The division; `undefined` when GeoNames gives the place no matching division.
 */
export function getCityAdministrativeDivision(city: DeepReadonly<Pick<GlobalCity, "countryCode" | "administrativeCodes">>): DeepReadonly<AdministrativeDivision> | undefined {
  if (typeof city?.countryCode !== "string" || typeof city.administrativeCodes !== "object" || city.administrativeCodes === null) {
    throw new TypeError("city must be a place from loadCities or getCitiesByCountry");
  }
  const level1 = city.administrativeCodes.level1;
  return level1 ? getAdministrativeDivision(`${city.countryCode}.${level1}`) : undefined;
}

/**
 * Finds first-level divisions by name, ignoring case, accents, apostrophes and hyphens: the exact name first, then names that start with
 * the query, then names with a word that starts with it, then any that contain it.
 * @param query What the user typed: `"sao paulo"`, `"Bavaria"`, `"rio"`.
 * @param country Optional country (Panorama ID, ISO-2, ISO-3 or numeric code) to search in; without it, every country.
 * @returns Frozen matches; `[]` when none match, the query is empty or the country is unknown.
 * @throws {TypeError} When `query` (or `country`, if given) is not a string.
 * @example searchAdministrativeDivisions("sao paulo", "BR")[0]?.isoCode // "BR-SP"
 */
export function searchAdministrativeDivisions(query: string, country?: string): DeepReadonly<AdministrativeDivision[]> {
  const wanted = normalizeName(requireText(query, "query"));
  if (country !== undefined) requireText(country, "country");
  const scope = country === undefined ? administrativeDivisions : getAdministrativeDivisions(country);
  if (!wanted) return freezeSnapshot([]) as DeepReadonly<AdministrativeDivision[]>;
  return freezeSnapshot(scope
    // A typed abbreviation ("SP", "rj") is the state's ISO code and comes before any name match ("SP" is not Espírito Santo).
    .map((division, index) => ({ division, index, score: division.isoCode?.slice(division.isoCode.indexOf("-") + 1).toLowerCase() === wanted ? -1
      : Math.min(nameMatchRank(normalizeName(division.name), wanted), nameMatchRank(normalizeName(division.asciiName), wanted)) }))
    .filter(({ score }) => score < 4)
    .sort((a, b) => a.score - b.score || a.index - b.index)
    .map(({ division }) => division)) as DeepReadonly<AdministrativeDivision[]>;
}
