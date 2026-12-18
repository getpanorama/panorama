// SPDX-License-Identifier: Apache-2.0
import { getCountry } from "../global/countries.js";
import { europeanRegionalPopulation, europeanRegionalPopulationManifest } from "./data.js";
import type { EuropeanRegionalPopulationObservation } from "./data.js";
import { freezeSnapshot, type DeepReadonly } from "../shared/immutable.js";
import { requireText } from "../shared/input.js";

/** Returns the included NUTS3 population snapshot, optionally by NUTS3 code or parent country (Panorama ID, ISO or NUTS country code). */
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
