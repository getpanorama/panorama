// SPDX-License-Identifier: Apache-2.0
// Capital, demonym, highest-point and division names in about a hundred languages, from Wikidata labels (CC0). Each
// file is a list per kind aligned with the country or division order (sources/shared/fact-files.mjs); a number in a
// list skips that many records. A regional locale's file holds only what differs from its parent's.
// Country and division names are separate loader tables, each reached only by the functions that read it: a bundle
// with getCountryCapitalNames carries no division-name loaders, and none carries the CLDR name loaders of
// global/names (the locales are the same, so they resolve the same way as resolveCountryNameLocale).
import { countryFactNameLoaders } from "./country-fact-name-loaders.js";
import { divisionNameLoaders } from "./division-name-loaders.js";
import { factLocaleParents } from "./fact-locale-parents.js";
import { geoNamesDivisionCode } from "./division-code.js";
import { countryIso2 } from "./country-code.js";
import { requireText } from "../shared/input.js";
import { resolveLocale } from "../shared/locale.js";

type Loaders = Readonly<Record<string, () => Promise<{ default: unknown }>>>;
type NameValue = string | readonly (string | null)[];
type Expanded = { readonly index: ReadonlyMap<string, number>; readonly kinds: Readonly<Record<string, readonly (NameValue | undefined)[]>> };

const cache = new Map<string, Promise<Expanded>>();

function expand(file: Record<string, unknown[]>, length: number): Record<string, (NameValue | undefined)[]> {
  return Object.fromEntries(Object.entries(file).map(([kind, sparse]) => {
    const values: (NameValue | undefined)[] = [];
    for (const value of sparse) {
      if (typeof value === "number") for (let skip = 0; skip < value; skip += 1) values.push(undefined);
      else values.push(value as NameValue);
    }
    while (values.length < length) values.push(undefined);
    return [kind, values];
  }));
}

function load(group: string, loaders: Loaders, codes: () => Promise<readonly string[]>, locale: string): Promise<Expanded> | undefined {
  const loader = loaders[locale];
  if (!loader) return undefined;
  const key = `${group}:${locale}`;
  let pending = cache.get(key);
  if (!pending) {
    const parent = factLocaleParents[locale];
    pending = Promise.all([codes(), loader(), parent ? load(group, loaders, codes, parent) : undefined]).then(([order, module, base]) => {
      const kinds = expand(module.default as Record<string, unknown[]>, order.length);
      if (base) for (const kind of Object.keys(base.kinds)) kinds[kind] = base.kinds[kind]!.map((value, index) => kinds[kind]?.[index] ?? value);
      return { index: new Map(order.map((code, position) => [code, position])), kinds };
    });
    pending.catch(() => cache.delete(key));
    cache.set(key, pending);
  }
  return pending;
}

const countryCodes = () => import("./country-codes.json", { with: { type: "json" } }).then((module) => module.default as readonly string[]);
const divisionCodes = () => import("./division-codes.json", { with: { type: "json" } }).then((module) => module.default as readonly string[]);

async function lookup(group: string, loaders: Loaders, codes: () => Promise<readonly string[]>, code: string, kind: string, locale: string): Promise<NameValue | undefined> {
  const resolved = resolveLocale(Object.keys(loaders), locale);
  const names = resolved ? load(group, loaders, codes, resolved) : undefined;
  if (!names) return undefined;
  const { index, kinds } = await names;
  const position = index.get(code);
  return position === undefined ? undefined : kinds[kind]?.[position] ?? undefined;
}

const countryLookup = (code: string, kind: string, locale: string) => lookup("country", countryFactNameLoaders, countryCodes, code, kind, locale);
const divisionLookup = (code: string, kind: string, locale: string) => lookup("division", divisionNameLoaders, divisionCodes, code, kind, locale);

const iso2 = (code: string) => countryIso2(requireText(code, "code"));
const asText = (value: NameValue | undefined) => (typeof value === "string" ? value : undefined);

/**
 * The names of a country's capitals in one language, from Wikidata labels. A few countries have several (South
 * Africa: Pretoria, Cape Town, Bloemfontein), in the order of `getCountryFacts(code).capitalIds`.
 * @param code ISO alpha-2, alpha-3 or numeric code, case-insensitive.
 * @param locale A BCP 47 tag, resolved with `resolveCountryNameLocale`.
 * @returns A promise of the names (a capital without a label in that language is left out); `[]` when none is known.
 * @throws {TypeError} When an argument is not a string.
 * @example await getCountryCapitalNames("BR", "pt-BR") // ["Brasília"]
 */
export async function getCountryCapitalNames(code: string, locale: string): Promise<readonly string[]> {
  const value = await countryLookup(iso2(code), "capital", locale);
  return Object.freeze(typeof value === "string" ? [value] : (value ?? []).filter((name): name is string => typeof name === "string"));
}

/**
 * The demonym of a country or first-level division in one language, from Wikidata (P1549): the plain form, not the
 * feminine or plural one.
 * @param code ISO alpha-2, alpha-3 or numeric code of a country (`"BR"`, `"BRA"`, `"076"`), or GeoNames (`"BR.27"`) or ISO 3166-2 code (`"BR-SP"`) of a division.
 * @param locale A BCP 47 tag, resolved with `resolveCountryNameLocale`.
 * @returns A promise of the demonym, or of `undefined` where Wikidata has none in that language.
 * @throws {TypeError} When an argument is not a string.
 * @example await getDemonym("BR", "en") // "Brazilian"
 */
export async function getDemonym(code: string, locale: string): Promise<string | undefined> {
  const wanted = iso2(code);
  if (/^[A-Z]{2}$/.test(wanted)) return asText(await countryLookup(wanted, "demonym", locale));
  const division = await geoNamesDivisionCode(wanted);
  return division ? asText(await divisionLookup(division, "demonym", locale)) : undefined;
}

/**
 * The name of a country's highest point in one language, from Wikidata labels; its elevation is in `getCountryFacts`.
 * @param code ISO alpha-2, alpha-3 or numeric code, case-insensitive.
 * @param locale A BCP 47 tag, resolved with `resolveCountryNameLocale`.
 * @returns A promise of the name, or of `undefined` where none is known in that language.
 * @throws {TypeError} When an argument is not a string.
 * @example await getHighestPointName("BR", "pt-BR") // "Pico da Neblina"
 */
export async function getHighestPointName(code: string, locale: string): Promise<string | undefined> {
  return asText(await countryLookup(iso2(code), "highestPoint", locale));
}

/**
 * The name of a first-level division in one language, from Wikidata labels (Wikidata's name, which can differ from
 * the GeoNames `name` of the division record and can include a word such as "Province").
 * @param code GeoNames (`"BR.27"`) or ISO 3166-2 code (`"BR-SP"`), case-insensitive.
 * @param locale A BCP 47 tag, resolved with `resolveCountryNameLocale`.
 * @returns A promise of the name, or of `undefined` where Wikidata has none in that language.
 * @throws {TypeError} When an argument is not a string.
 * @example await getDivisionName("DE-BY", "de") // "Bayern"
 */
export async function getDivisionName(code: string, locale: string): Promise<string | undefined> {
  const division = await geoNamesDivisionCode(code);
  return division ? asText(await divisionLookup(division, "name", locale)) : undefined;
}

/**
 * The name of a first-level division's capital or seat in one language, from Wikidata labels.
 * @param code GeoNames (`"BR.27"`) or ISO 3166-2 code (`"BR-SP"`), case-insensitive.
 * @param locale A BCP 47 tag, resolved with `resolveCountryNameLocale`.
 * @returns A promise of the name, or of `undefined` where none is known in that language.
 * @throws {TypeError} When an argument is not a string.
 * @example await getDivisionCapitalName("BR-MG", "pt-BR") // "Belo Horizonte"
 */
export async function getDivisionCapitalName(code: string, locale: string): Promise<string | undefined> {
  const division = await geoNamesDivisionCode(code);
  return division ? asText(await divisionLookup(division, "capital", locale)) : undefined;
}
