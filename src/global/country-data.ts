// SPDX-License-Identifier: Apache-2.0
// country-records.json is countries.json without the values derived below (scripts/generate-city-modules.mjs writes
// it): neighbour IDs were about a fifth of the gzipped bundle. A derived field holds 0 and keeps its key order.
import countryRecordsJson from "./country-records.json" with { type: "json" };
import countriesManifestJson from "../../datasets/geography/global-countries/manifest.json" with { type: "json" };
import type { CountryOrArea, GlobalDatasetManifest } from "./types.js";
import { freezeSnapshot, type DeepReadonly } from "../shared/immutable.js";
export type { DeepReadonly } from "../shared/immutable.js";

function expandCountries(records: CountryOrArea[]): CountryOrArea[] {
  const idByCode = new Map(records.map((country) => [country.codes.iso2, country.id]));
  return records.map((country) => {
    const code = country.codes.iso2;
    return {
      ...country,
      neighbourIds: (country.neighbourIds as unknown) === 0 ? country.neighbourCodes.map((neighbour) => idByCode.get(neighbour) as string) : country.neighbourIds,
      flagEmoji: (country.flagEmoji as unknown) === 0 ? String.fromCodePoint(...[...code].map((letter) => 0x1f1a5 + letter.charCodeAt(0))) : country.flagEmoji,
      flagImage: (country.flagImage as unknown) === 0 ? `flags/${code.toLowerCase()}.svg` : country.flagImage,
    };
  });
}

/** Geography-only country snapshot; it has no dependency on World Bank records. */
export const countries: DeepReadonly<CountryOrArea[]> = /* @__PURE__ */ freezeSnapshot(/* @__PURE__ */ expandCountries(countryRecordsJson as unknown as CountryOrArea[]));
export const countriesManifest: DeepReadonly<GlobalDatasetManifest> = /* @__PURE__ */ freezeSnapshot(countriesManifestJson as GlobalDatasetManifest);
export type { CountryOrArea, GlobalDatasetManifest } from "./types.js";
