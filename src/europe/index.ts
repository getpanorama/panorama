// SPDX-License-Identifier: Apache-2.0
import { getCountry } from "../global/countries.js";
import { europeanRegionalPopulation, europeanRegionalPopulationManifest } from "./data.js";
import type { EuropeanRegionalPopulationObservation } from "./data.js";
import { freezeSnapshot, type DeepReadonly } from "../shared/immutable.js";
import { requireText } from "../shared/input.js";

/**
 * Returns the Eurostat NUTS 3 population observations, optionally for one region or one country.
 * @param identifier A NUTS 3 code (`"PT11A"`), or a country as Panorama ID, ISO code or NUTS country code (`"EL"` for Greece); omit it for all.
 * @returns Frozen observations; `[]` when nothing matches.
 * @throws {TypeError} When `identifier` is given and is not a string.
 * @example getEuropeanRegionalPopulation("PT").length
 */
export function getEuropeanRegionalPopulation(identifier?: string): DeepReadonly<EuropeanRegionalPopulationObservation[]> {
  if (identifier === undefined) return freezeSnapshot([...europeanRegionalPopulation]);
  const value = requireText(identifier, "identifier");
  const code = value.toUpperCase();
  const region = europeanRegionalPopulation.find((row) => row.regionCode === code);
  if (region) return freezeSnapshot([region]);
  // Panorama IDs are case-sensitive, so only codes are upper-cased. NUTS uses EL where ISO uses GR.
  const countryId = getCountry(value)?.id
    ?? europeanRegionalPopulation.find((row) => row.nutsCountryCode === code)?.countryId;
  if (!countryId) return freezeSnapshot([]) as DeepReadonly<EuropeanRegionalPopulationObservation[]>;
  return freezeSnapshot(europeanRegionalPopulation.filter((row) => row.countryId === countryId));
}

export { europeanRegionalPopulation, europeanRegionalPopulationManifest };
export type { EuropeanRegionalPopulationManifest, EuropeanRegionalPopulationObservation } from "./data.js";
export type { DeepReadonly } from "../shared/immutable.js";
