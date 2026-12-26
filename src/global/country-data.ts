// SPDX-License-Identifier: Apache-2.0
import countriesJson from "../../datasets/geography/global-countries/countries.json" with { type: "json" };
import countriesManifestJson from "../../datasets/geography/global-countries/manifest.json" with { type: "json" };
import type { CountryOrArea, GlobalDatasetManifest } from "./types.js";
import { freezeSnapshot, type DeepReadonly } from "../shared/immutable.js";
export type { DeepReadonly } from "../shared/immutable.js";

/** Geography-only country snapshot; it has no dependency on World Bank records. */
export const countries: DeepReadonly<CountryOrArea[]> = freezeSnapshot(countriesJson as CountryOrArea[]);
export const countriesManifest: DeepReadonly<GlobalDatasetManifest> = freezeSnapshot(countriesManifestJson as GlobalDatasetManifest);
export type { CountryOrArea, GlobalDatasetManifest } from "./types.js";
