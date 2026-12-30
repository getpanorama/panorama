// SPDX-License-Identifier: Apache-2.0
// The curated input of the br-biomes dataset: which of Brazil's six biomes each state lies in, manually compiled by
// Panorama from the official biome map (2019). Each state's list is alphabetical (no area shares are cited).
// Shared by the importer and the validator, so both check the same rules.

/** The reference each state's list cites. */
export const reference = "official biome map (2019)";

/** The six biomes, in alphabetical order, with the Wikidata item whose labels name them in other languages. */
export const biomes = Object.freeze([
  { id: "amazonia", name: "Amazônia", wikidataId: "Q29017821" },
  { id: "caatinga", name: "Caatinga", wikidataId: "Q375816" },
  { id: "cerrado", name: "Cerrado", wikidataId: "Q278512" },
  { id: "mata-atlantica", name: "Mata Atlântica", wikidataId: "Q477047" },
  { id: "pampa", name: "Pampa", wikidataId: "Q184382" },
  { id: "pantanal", name: "Pantanal", wikidataId: "Q157603" },
].map(Object.freeze));

/** Biomes that occur in a few states only: a state outside these lists must not name them. */
export const restrictedBiomes = Object.freeze({
  amazonia: ["BR-AC", "BR-AM", "BR-AP", "BR-MA", "BR-MT", "BR-PA", "BR-RO", "BR-RR", "BR-TO"],
  pampa: ["BR-RS"],
  pantanal: ["BR-MS", "BR-MT"],
});

/** The biomes of each state (ISO 3166-2), by biome id, alphabetical. */
export const stateBiomes = Object.freeze([
  ["BR-AC", ["amazonia"]],
  ["BR-AL", ["caatinga", "mata-atlantica"]],
  ["BR-AM", ["amazonia"]],
  ["BR-AP", ["amazonia"]],
  ["BR-BA", ["caatinga", "cerrado", "mata-atlantica"]],
  ["BR-CE", ["caatinga"]],
  ["BR-DF", ["cerrado"]],
  ["BR-ES", ["mata-atlantica"]],
  ["BR-GO", ["cerrado", "mata-atlantica"]],
  ["BR-MA", ["amazonia", "cerrado"]],
  ["BR-MG", ["caatinga", "cerrado", "mata-atlantica"]],
  ["BR-MS", ["cerrado", "mata-atlantica", "pantanal"]],
  ["BR-MT", ["amazonia", "cerrado", "pantanal"]],
  ["BR-PA", ["amazonia"]],
  ["BR-PB", ["caatinga", "mata-atlantica"]],
  ["BR-PE", ["caatinga", "mata-atlantica"]],
  ["BR-PI", ["caatinga", "cerrado"]],
  ["BR-PR", ["cerrado", "mata-atlantica"]],
  ["BR-RJ", ["mata-atlantica"]],
  ["BR-RN", ["caatinga", "mata-atlantica"]],
  ["BR-RO", ["amazonia", "cerrado"]],
  ["BR-RR", ["amazonia"]],
  ["BR-RS", ["mata-atlantica", "pampa"]],
  ["BR-SC", ["mata-atlantica"]],
  ["BR-SE", ["caatinga", "mata-atlantica"]],
  ["BR-SP", ["cerrado", "mata-atlantica"]],
  ["BR-TO", ["amazonia", "cerrado"]],
].map(([isoCode, list]) => Object.freeze({ isoCode, biomes: Object.freeze(list) })));

/**
 * The rules every state list must meet: exactly the 27 states, only the six biomes, at least one each, alphabetical,
 * no repeats, and Amazônia, Pampa and Pantanal only where they occur. Returns the problems found (empty when valid).
 * @param {readonly {isoCode: string, biomes: readonly string[]}[]} states
 * @param {readonly string[]} stateCodes the ISO codes of Brazil's 27 states in global-cities
 */
export function biomeProblems(states, stateCodes) {
  const problems = [];
  const ids = new Map(biomes.map((biome, index) => [biome.id, index]));
  const codes = states.map((state) => state.isoCode);
  if (states.length !== 27) problems.push(`expected 27 states, found ${states.length}`);
  if (new Set(codes).size !== codes.length) problems.push("a state is listed twice");
  const known = new Set(stateCodes);
  if (known.size !== 27) problems.push(`global-cities has ${known.size} Brazilian states with ISO codes, not 27`);
  for (const code of codes) if (!known.has(code)) problems.push(`${code} is not a Brazilian state of global-cities`);
  for (const code of known) if (!codes.includes(code)) problems.push(`${code} has no biome list`);
  for (const { isoCode, biomes: list } of states) {
    if (!Array.isArray(list) || list.length === 0) { problems.push(`${isoCode} lists no biome`); continue; }
    if (list.some((id) => !ids.has(id))) problems.push(`${isoCode} lists a biome that is not one of the six: ${list.filter((id) => !ids.has(id)).join(", ")}`);
    if (new Set(list).size !== list.length) problems.push(`${isoCode} lists a biome twice`);
    if (list.some((id, index) => index > 0 && ids.get(list[index - 1]) > ids.get(id))) problems.push(`${isoCode} biomes are not in alphabetical order`);
    for (const [id, allowed] of Object.entries(restrictedBiomes)) if (list.includes(id) && !allowed.includes(isoCode)) problems.push(`${isoCode} lists ${id}, which occurs only in ${allowed.join(", ")}`);
  }
  for (const [id, allowed] of Object.entries(restrictedBiomes)) for (const code of allowed) {
    if (!states.find((state) => state.isoCode === code)?.biomes.includes(id)) problems.push(`${code} does not list ${id}`);
  }
  return problems;
}
