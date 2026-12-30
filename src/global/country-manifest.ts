// SPDX-License-Identifier: Apache-2.0
// The manifest has its own module so that bundlers which keep every export of a module they include (Turbopack in
// Next.js 16) do not ship its 75 KB with the country records.
import countriesManifestJson from "../../datasets/geography/global-countries/manifest.json" with { type: "json" };
import type { GlobalDatasetManifest } from "./types.js";
import { freezeSnapshot, type DeepReadonly } from "../shared/immutable.js";

export const countriesManifest: DeepReadonly<GlobalDatasetManifest> = /* @__PURE__ */ freezeSnapshot(countriesManifestJson as GlobalDatasetManifest);
