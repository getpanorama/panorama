// SPDX-License-Identifier: Apache-2.0
// Loads one country's states and provinces on demand. Importing this module loads no division file: each country's
// file is its own chunk, so a form that lists Brazil's states does not carry every country's (about 830 KB of JSON).
// An ISO alpha-2 code needs nothing else; the country table (about 270 KB) loads only for other identifiers.
import { divisionLoaders } from "./division-loaders.js";
import type { AdministrativeDivision } from "./types.js";
import { freezeSnapshot, type DeepReadonly } from "../shared/immutable.js";
import { requireText } from "../shared/input.js";

export type { AdministrativeDivision } from "./types.js";
export type { DeepReadonly } from "../shared/immutable.js";

const loaded = new Map<string, Promise<DeepReadonly<AdministrativeDivision[]>>>();

/**
 * Loads the first-level divisions (states, provinces, regions) of one country, without loading the other countries'.
 * The divisions are the same, in the same order (by GeoNames code), as `getAdministrativeDivisions` from
 * `@getpanorama/data/global/divisions` returns: sort a copy by name for display.
 * @param identifier Panorama ID, ISO alpha-2, alpha-3 or numeric code of the country (codes are case-insensitive).
 * @returns A promise of frozen divisions; `[]` for an unknown country or one without divisions.
 * @throws {TypeError} When `identifier` is not a string (the promise is rejected).
 * @example (await loadAdministrativeDivisions("BR")).find((state) => state.isoCode === "BR-SP")?.name // "São Paulo"
 */
export function loadAdministrativeDivisions(identifier: string): Promise<DeepReadonly<AdministrativeDivision[]>> {
  let value: string;
  // A bad argument rejects the promise instead of throwing before it exists, so loadAdministrativeDivisions(x).catch(...) sees it.
  try { value = requireText(identifier, "identifier"); } catch (error) { return Promise.reject(error); }
  const code = value.toUpperCase();
  if (/^[A-Z]{2}$/.test(code)) return loadIso2(code);
  return import("./country-data.js").then(({ countries }) => {
    const country = countries.find((candidate) => candidate.id === value || candidate.codes.iso3 === code || (/^\d{1,3}$/.test(value) && candidate.codes.isoNumeric === value.padStart(3, "0")));
    return country ? loadIso2(country.codes.iso2) : empty();
  });
}

const empty = () => freezeSnapshot([]) as DeepReadonly<AdministrativeDivision[]>;

function loadIso2(code: string): Promise<DeepReadonly<AdministrativeDivision[]>> {
  const load = Object.hasOwn(divisionLoaders, code) ? divisionLoaders[code] : undefined;
  if (!load) return Promise.resolve(empty());
  let pending = loaded.get(code);
  if (!pending) {
    pending = load().then((module) => freezeSnapshot(module.default as AdministrativeDivision[]) as DeepReadonly<AdministrativeDivision[]>);
    pending.catch(() => loaded.delete(code));
    loaded.set(code, pending);
  }
  return pending;
}
