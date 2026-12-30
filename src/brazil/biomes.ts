// SPDX-License-Identifier: Apache-2.0
// The six biomes of Brazil and the states each lies in: a short list manually compiled by Panorama from the official
// biome map (2019), with the biome names in other languages from Wikidata. Pairs with the state records of
// `@getpanorama/data/global/cities` through `divisionCode`.
import biomesJson from "../../datasets/geography/br-biomes/biomes.json" with { type: "json" };
import statesJson from "../../datasets/geography/br-biomes/states.json" with { type: "json" };
import manifestJson from "../../datasets/geography/br-biomes/manifest.json" with { type: "json" };
import { freezeSnapshot, type DeepReadonly } from "../shared/immutable.js";
import { requireText } from "../shared/input.js";
import { pickLocale } from "../shared/locale.js";
export type { DeepReadonly } from "../shared/immutable.js";

/** Identifier of one of Brazil's six biomes. */
export type BiomeId = "amazonia" | "caatinga" | "cerrado" | "mata-atlantica" | "pampa" | "pantanal";

/** One of Brazil's six biomes. */
export interface Biome {
  readonly id: BiomeId;
  /** Portuguese name: `"Amazônia"`, `"Caatinga"`, `"Cerrado"`, `"Mata Atlântica"`, `"Pampa"` or `"Pantanal"`. */
  readonly name: string;
  /** The Wikidata item whose labels give `names`. */
  readonly wikidataId: string;
  /** ISO 3166-2 codes of the states with any part of their territory in the biome, sorted. */
  readonly states: readonly string[];
  /** Names by CLDR locale (`"en"`, `"pt"`, `"ja"`, …); a locale is absent where Wikidata has no label. `"pt"` is `name`. */
  readonly names: Readonly<Record<string, string>>;
}

/** A Brazilian state and the biomes it lies in. */
export interface StateBiomes {
  /** ISO 3166-2 code, such as `"BR-SP"`. */
  readonly isoCode: string;
  /** GeoNames division code, as in the divisions of `@getpanorama/data/global/cities` (`"BR.27"`). */
  readonly divisionCode: string;
  readonly name: string;
  readonly countryId: string;
  readonly countryCode: "BR";
  /** The state's biomes in alphabetical order (no area shares are cited), at least one. */
  readonly biomes: readonly BiomeId[];
  /** What the list was compiled from: `"official biome map (2019)"`. */
  readonly reference: string;
}

export interface BiomesManifest {
  readonly id: string;
  readonly datasetVersion: string;
  readonly importedAt: string;
  readonly counts: { readonly states: number; readonly biomes: number; readonly stateBiomePairs: number; readonly nameLocales: number };
  readonly contentSha256: string;
}

/** The six biomes, in alphabetical order. */
export const biomes: DeepReadonly<Biome[]> = /* @__PURE__ */ freezeSnapshot(biomesJson as unknown as Biome[]);
/** The 27 states (26 states and the Federal District) with their biomes, sorted by ISO code. */
export const stateBiomes: DeepReadonly<StateBiomes[]> = /* @__PURE__ */ freezeSnapshot(statesJson as unknown as StateBiomes[]);
export const biomesManifest: DeepReadonly<BiomesManifest> = /* @__PURE__ */ freezeSnapshot(manifestJson as BiomesManifest);

const plain = (value: string) => value.normalize("NFD").replace(/\p{M}/gu, "").trim().toLowerCase().replace(/[\s_]+/g, "-");

/**
 * One biome by id or Portuguese name, ignoring case and accents.
 * @param biome `"cerrado"`, `"mata-atlantica"`, `"Mata Atlântica"`.
 * @returns The frozen record, or `undefined` for anything else.
 * @throws {TypeError} When `biome` is not a string.
 * @example getBiome("Mata Atlântica")?.states.length // 15
 */
export function getBiome(biome: string): DeepReadonly<Biome> | undefined {
  const key = plain(requireText(biome, "biome"));
  return biomes.find((candidate) => candidate.id === key || plain(candidate.name) === key);
}

/**
 * The biomes of a state, in alphabetical order.
 * @param state ISO 3166-2 code (`"BR-MT"`), the two-letter abbreviation (`"MT"`) or the GeoNames division code (`"BR.14"`).
 * @returns Frozen biome records; `[]` for an unknown state.
 * @throws {TypeError} When `state` is not a string.
 * @example getBiomesByState("MT").map((biome) => biome.name) // ["Amazônia", "Cerrado", "Pantanal"]
 */
export function getBiomesByState(state: string): DeepReadonly<Biome[]> {
  const record = getStateBiomes(state);
  return freezeSnapshot(record ? biomes.filter((biome) => record.biomes.includes(biome.id)) : []);
}

/**
 * A state's record with its biome ids and the reference it cites. `getBiomesByState` gives the biome records (names in
 * every language, states) instead of the ids.
 * @param state ISO 3166-2 code, two-letter abbreviation or GeoNames division code.
 * @returns The frozen record, or `undefined` for an unknown state.
 * @throws {TypeError} When `state` is not a string.
 * @example getStateBiomes("MT")?.biomes // ["amazonia", "cerrado", "pantanal"]
 */
export function getStateBiomes(state: string): DeepReadonly<StateBiomes> | undefined {
  const value = requireText(state, "state").trim().toUpperCase();
  const isoCode = value.startsWith("BR-") ? value : `BR-${value}`;
  return stateBiomes.find((record) => record.isoCode === isoCode || record.divisionCode.toUpperCase() === value);
}

/**
 * A biome's name in a language, from Wikidata labels (`"pt"` and `"pt-BR"` give the Portuguese name).
 * @param biome Biome id or Portuguese name.
 * @param locale A BCP 47 tag, resolved like `resolveCountryNameLocale` of `global/names`: `"pt-BR"` and `"en-US"` fall
 * back to their language, `"pt-AO"` to `"pt-PT"`, `"es-MX"` to `"es-419"`, `"zh-TW"` to `"zh-Hant"` (never to the
 * Simplified `"zh"`).
 * @returns The name, or `undefined` for an unknown biome or a locale Wikidata does not name it in.
 * @throws {TypeError} When an argument is not a string.
 * @example getBiomeName("mata-atlantica", "en") // "Atlantic Forest"
 */
export function getBiomeName(biome: string, locale: string): string | undefined {
  const record = getBiome(biome);
  requireText(locale, "locale");
  if (!record) return undefined;
  const key = pickLocale(record.names, locale);
  return key === undefined ? undefined : record.names[key];
}
