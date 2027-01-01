// SPDX-License-Identifier: Apache-2.0
// Common country names and abbreviations ("UK", "USA", "EUA", "Holland") shared by every function that takes a country,
// so each accepts what getCountry accepts. About 1 KB, with no snapshot.

function normalize(value: string): string {
  // Straight and curly apostrophes are the same letter to a reader: "Côte d'Ivoire" finds "Côte d’Ivoire". NFKD folds
  // fullwidth letters ("Ｂｒａｚｉｌ"), and the Turkish dotless "ı" folds to "i", as in global/names.
  return value.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[\u2018\u2019\u02bc`´]/g, "'").trim().toLocaleLowerCase("en").replace(/ı/g, "i");
}
// Common names and abbreviations that are not ISO codes or snapshot names, in English and Portuguese, keyed as
// `aliasKey` writes them. Constituent countries of the United Kingdom resolve to it.
const countryAliases: Readonly<Record<string, string>> = { uae: "AE", drc: "CD", ksa: "SA", scotland: "GB", wales: "GB", "northern ireland": "GB", "holy see": "VA", "the gambia": "GM", "the bahamas": "BS", "czech republic": "CZ", palestine: "PS", holanda: "NL", inglaterra: "GB", escocia: "GB", "pais de gales": "GB", "irlanda do norte": "GB", "gra-bretanha": "GB", "gra bretanha": "GB", eua: "US", "estados unidos da america": "US", "coreia do sul": "KR", "coreia do norte": "KP", birmania: "MM", suazilandia: "SZ", "costa do marfim": "CI", "republica tcheca": "CZ", "republica checa": "CZ", tchequia: "CZ", russia: "RU", uk: "GB", "great britain": "GB", britain: "GB", england: "GB", holland: "NL", usa: "US", burma: "MM", swaziland: "SZ", "cape verde": "CV", "east timor": "TL", "ivory coast": "CI", "cote divoire": "CI", "cote d ivoire": "CI" };
const aliasKey = (value: string): string => normalize(value).replace(/'/g, "");
/** The ISO alpha-2 code a common name or abbreviation stands for, or undefined. */
export function aliasedCode(value: string): string | undefined {
  const key = aliasKey(value);
  return Object.hasOwn(countryAliases, key) ? countryAliases[key] : undefined;
}

type CountryLike = { readonly id: string; readonly name: string; readonly codes: { readonly iso2: string; readonly iso3: string; readonly isoNumeric: string | null }; readonly names: { readonly [name: string]: string | null | undefined } };
/**
 * The country a caller means, as getCountry reads it: Panorama ID, ISO alpha-2, alpha-3 or numeric code, a common name
 * or abbreviation, or an exact English or Portuguese name that only one country has ("Germany", "Alemanha").
 */
export function findCountryRecord<T extends CountryLike>(countries: readonly T[], value: string): T | undefined {
  const code = aliasedCode(value) ?? value.toUpperCase();
  const numeric = /^\d{1,3}$/.test(value) ? value.padStart(3, "0") : undefined;
  const coded = countries.find((country) => country.id === value || country.codes.iso2 === code || country.codes.iso3 === code || (numeric !== undefined && country.codes.isoNumeric === numeric));
  if (coded) return coded;
  const wanted = normalize(value);
  if (!wanted) return undefined;
  const named = countries.filter((country) => [country.name, country.names.geoNames, country.names.naturalEarthEnglish, country.names.cldrEnglish, country.names.naturalEarthPortuguese, country.names.cldrPortuguese]
    .some((name) => typeof name === "string" && normalize(name) === wanted));
  return named.length === 1 ? named[0] : undefined;
}
