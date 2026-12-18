// SPDX-License-Identifier: Apache-2.0
import countriesJson from "../../datasets/geography/global-countries/countries.json" with { type: "json" };
import countriesManifestJson from "../../datasets/geography/global-countries/manifest.json" with { type: "json" };
import type { CountryOrArea, GlobalDatasetManifest } from "./types.js";
import { freezeSnapshot } from "../shared/immutable.js";

/** Geography-only country snapshot; it has no dependency on World Bank records. */
export const countries = freezeSnapshot(countriesJson as CountryOrArea[]);
export const countriesManifest = freezeSnapshot(countriesManifestJson as GlobalDatasetManifest);
export type { CountryOrArea, GlobalDatasetManifest } from "./types.js";
