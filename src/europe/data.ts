// SPDX-License-Identifier: Apache-2.0
import observationsJson from "../../datasets/demography/eurostat-nuts3-population/observations.json" with { type: "json" };
import manifestJson from "../../datasets/demography/eurostat-nuts3-population/manifest.json" with { type: "json" };
import { freezeSnapshot, type DeepReadonly } from "../shared/immutable.js";

export interface EuropeanRegionalPopulationObservation {
  readonly id: string;
  readonly regionId: string;
  readonly regionCode: string;
  readonly regionName: string;
  readonly nutsCountryCode: string;
  readonly countryCode: string;
  readonly countryId: string;
  readonly nutsLevel: 3;
  readonly referencePeriod: string;
  readonly value: number;
  readonly unit: "people";
  readonly observationStatus: string | null;
}

export interface EuropeanRegionalPopulationManifest {
  readonly id: string;
  readonly datasetVersion: string;
  readonly importedAt: string;
  readonly sourceUpdatedAt: string;
  readonly referencePeriod: { readonly from: string; readonly to: string };
  readonly counts: { readonly observations: number; readonly regions: number; readonly countries: number };
  readonly contentSha256: string;
}

export const europeanRegionalPopulation: DeepReadonly<EuropeanRegionalPopulationObservation[]> = /* @__PURE__ */ freezeSnapshot(observationsJson as EuropeanRegionalPopulationObservation[]);
export const europeanRegionalPopulationManifest: DeepReadonly<EuropeanRegionalPopulationManifest> = /* @__PURE__ */ freezeSnapshot(manifestJson as EuropeanRegionalPopulationManifest);
