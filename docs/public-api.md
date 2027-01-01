# Public API

The exports are offline and deterministic for the same local files. The root `@getpanorama/data` holds only the catalog (`listDatasets`, `getDataset`, `getSchemaCatalog`); each dataset has its own subpath, so you load only what you import.

## Requirements

- **Node.js:** 18.20 or later, no dependencies. The package is made of ES modules: use `import` from Node.js 18.20, or `require()` from Node.js 20.19 (20.x line) or 22.12 and later, which load ES modules natively (some of those releases print an experimental warning). On Node.js 18.20 and on 20.x before 20.19, importing prints an experimental warning about JSON modules; it is harmless.
- **TypeScript:** 5.0 or later with `moduleResolution` set to `NodeNext` or `Bundler`. A CommonJS TypeScript project (`.cts`, or `"type": "commonjs"`) needs TypeScript 5.8 or later with `module: nodenext`; the old `node10` resolution (`moduleResolution: "node"`, the default for `module: commonjs`) ignores `exports` and finds the subpath types through the `typesVersions` fallback in `package.json`; only the types resolve that way, so running the code still needs Node.js or a bundler that reads `exports`.
- **Bun, Deno and browsers:** through a bundler. The data files use JSON import attributes: Vite, esbuild, webpack and Bun read them as they are; Rollup needs `@rollup/plugin-json`.
- **Jest:** its default CommonJS mode cannot load ES modules; use Vitest or Jest's ES module mode.
- **Cloudflare Workers:** countries, names and divisions fit the free plan's size limit, but importing places bundles every country (about 5 MB gzipped), because Workers does not split code.

```js
const { getCountry } = require("@getpanorama/data/global/countries"); // Node.js 20.19+ (20.x) or 22.12+
```

## Bundle size

Install size is about 33 MB, most of it places and the names of states and provinces in 104 languages, but a bundle only carries the paths you import (minified and gzipped, measured with `bun build --target=browser`):

- `@getpanorama/data` (the catalog): about 12 KB
- `global/countries`: about 38 KB
- `global/names`: about 6 KB, plus about 2 to 4 KB for each kind (countries, currencies, languages) and language you load
- `global/boundaries`: about 144 KB
- `global/cities/load`: about 7 KB with `loadCities`, 11 KB with `searchCities` too, plus one country per call (Brazil: about 190 KB)
- `global/divisions/load`: about 6 KB, plus one country per call (Brazil: about 1 KB)
- `global/divisions`: about 140 KB: every country's states and provinces
- `global/cities`: about 5.1 MB: every place at once, for scripts and servers
- `economics/ptax`: under 1 KB for the latest quotes; about 48 KB with `getCurrencyQuoteHistory`
- `europe`: about 71 KB
- `trends`: about 125 KB for Wikipedia trends, about 50 KB for news attention alone; the country catalog included
- `brazil/area-codes`: about 2 KB
- `global/facts`: about 10 KB for country facts (`getCountryFacts`); division facts add one country per call (Brazil: about 1 KB, the United States: about 2 KB)
- `loadDivisionFacts` alone: about 9 KB without the country facts, plus one country per call (Brazil: about 1 KB)
- `global/names` facts: `getCountryCapitalNames` or `getHighestPointName`: about 6 KB, plus about 4 KB per language; `getDivisionName` or `getDivisionCapitalName`: about 7 KB, plus about 35 to 45 KB per language (every country's divisions at once); `getDemonym` (countries and divisions): about 11 KB, plus the files of what you ask for
- `brazil/biomes`: about 4 KB, names in every language included
- `global/conventions`: about 5 KB

A bundler emits the per-country files of `global/cities/load` and `global/divisions/load` as separate chunks (about 475 files); the browser downloads only the countries you load, and warnings about large chunks refer to those lazy files. esbuild with `--splitting` also emits a chunk for every name file `global/names` can load (about 750 files, every language), even when you import only `getCountryName`; they stay on disk, and the browser downloads only the languages you call.

For cities, use `global/cities/load`: `loadCities("BR")` loads one country only when you ask, and it is the right choice in the browser. `global/cities` loads every place at once (about 19 MB of JSON before compression) and returns them without `await`; use it in scripts and servers that query many countries. For states and provinces alone, `global/divisions` loads no places; in the browser, `loadAdministrativeDivisions("BR")` from `global/divisions/load` loads only the country you ask for.

`global/cities`, `global/divisions`, `europe` and `trends` also load the country catalog, to resolve `countryId` and codes; no subpath loads another domain's records. On Node.js, `@getpanorama/data/all` loads every dataset; in a bundler, the package declares `"sideEffects": false`, so only what you use from `all` is included.

## Frameworks

Checked with minimal projects on Next.js 16.5 and Vite 8.4, no configuration beyond what is shown.

### Next.js (App Router)

- A server component with `getCountry`, `await loadCities("BR")` and `await getCountryName("DE", "pt")`, a route handler with `loadCities`, and a client component that lists `countries` all build with `next build` (Turbopack, the default, and `--webpack`) and answer at runtime, with `next start` and with the standalone `server.js`.
- Client: the page that lists `countries` loads about 38 KB gzipped more than an empty page. Only `global/countries` reaches the browser; places stay on the server.
- Server: Next.js bundles the package by default, and each country's places becomes its own server chunk (246 files); a request reads only the country it asks for. With Turbopack, the page and the route handler each got their own copy: `.next` in the standalone output was 42 MB, 35 MB of it per-country chunks. With `--webpack` they share one copy (23 MB).
- To keep one copy however many routes use places, leave the package out of the bundle:

```js
// next.config.mjs
export default { output: "standalone", serverExternalPackages: ["@getpanorama/data"] };
```

- With that, the standalone output copies the package once (30 MB, every country's places file included, since `loadCities` can load any of them) and `.next` falls to about 2 MB; the whole standalone folder went from 77 MB to 66 MB. Do not exclude country files with `outputFileTracingExcludes`: `loadCities` would reject for those countries.

### Vite

- `vite build` with `getCountry` and `loadCities("BR")` emits 247 JavaScript files: the entry, about 44 KB gzipped, and one chunk per country (Brazil: about 190 KB gzipped). The browser downloads only the entry and Brazil; the other 18 MB on disk are never requested.
- The warning about chunks over 500 kB refers to the largest countries' lazy chunks (the United States: about 1.7 MB, 550 KB gzipped).
- The dev server (`vite`) pre-bundles the package and serves each country's chunk on demand; no `optimizeDeps` setting is needed.

## When another package fits better

- Only a country's name in the user's language: `new Intl.DisplayNames(["pt-BR"], { type: "region" }).of("DE")` is built into browsers and Node.js and costs nothing. `global/names` gives the same names on every runtime, pinned to one CLDR release, and finds a code from a name.
- Many more cities: [@countrystatecity/countries](https://www.npmjs.com/package/@countrystatecity/countries). Panorama has places over 1,000 inhabitants, plus division seats.
- Only countries and time zones, in a tiny package: [countries-and-timezones](https://www.npmjs.com/package/countries-and-timezones).
- Live exchange rates, or detailed borders: Panorama's rates are a dated snapshot and its outlines are 1:110m.
- Node.js older than 18.20, or `require()` on Node.js older than 20.19 (or 22.0 to 22.11): Panorama ships ES modules only, with no separate CommonJS build.

### Coming from another package

- `countries.getName("DE", "pt")` (i18n-iso-countries) becomes `await getCountryName("DE", "pt")` from `global/names`
- `countries.getAlpha2Code("Alemanha", "pt")` becomes `await findCountryCodeByName("Alemanha", "pt")`
- `countries.alpha3ToAlpha2("DEU")` becomes `getCountry("DEU")?.codes.iso2` from `global/countries`
- `State.getStatesOfCountry("BR")` (country-state-city) becomes `await loadAdministrativeDivisions("BR")` from `global/divisions/load`
- `City.getCitiesOfState("BR", "SP")` becomes `(await loadCities("BR")).filter((city) => city.administrativeCodes.level1 === "27")`, or `searchCities("BR", query, { division: "SP" })`
- `ct.getCountry("BR").timezones` (countries-and-timezones) becomes `getCountry("BR")?.timeZones`

## Entry points

#### `@getpanorama/data`

`listDatasets()`, `getDataset(id)`, `getSchemaCatalog()` and the `PublicDataset` type; loads no record snapshots. Data: catalog of the seven included datasets.

#### `@getpanorama/data/all`

Gathers the public exports kept from before the light root. Data: every public domain.

#### `@getpanorama/data/global/countries`

`getCountry(id, options?)` by Panorama ID, ISO-2, ISO-3 or numeric code (`"076"` or `"76"`), a common alias (`"UK"`, `"EUA"`) or an exact English or Portuguese name (`"Germany"`, `"Alemanha"`, from 1.21.0; every function that takes a country takes the same); `searchCountries(name, options?)`; `getCountriesByCallingCode("+351")`; `getCountriesByCurrency("EUR")`; `countries`, `countriesManifest`. Data: Natural Earth + GeoNames.

#### `@getpanorama/data/global`

The same exports as `global/countries`, kept for compatibility; prefer `global/countries`. Data: Natural Earth + GeoNames.

#### `@getpanorama/data/global/data`

Data only: `countries`, `countriesManifest`. Data: Natural Earth + GeoNames.

#### `@getpanorama/data/global/names`

Countries: `getCountryName(iso2, locale)`, `findCountryCodeByName(name, locale)`, `loadCountryNames(locale)`. Currencies: `getCurrencyName(code, locale)`, `loadCurrencyNames(locale)`. Languages: `getLanguageName(code, locale)`, `loadLanguageNames(locale)`. Facts (Wikidata labels): `getCountryCapitalNames(iso2, locale)`, `getDemonym(iso2OrDivisionCode, locale)`, `getHighestPointName(iso2, locale)`, `getDivisionName(code, locale)`, `getDivisionCapitalName(code, locale)`. Country functions take the ISO alpha-2, alpha-3 or numeric code (`"BR"`, `"BRA"`, `"076"` or `"76"`, case-insensitive), through a code table of about 2 KB (gzipped) instead of the country records. Also `resolveCountryNameLocale(locale)`, `countryNameLocales`; loads one file per kind and language, and the country records only when an English name is not in CLDR. Data: Unicode CLDR.

#### `@getpanorama/data/global/cities/load`

`loadCities(country)` returns a promise of one country's places, and loads only that country (with an ISO alpha-2 code it loads nothing else; other codes also load the country catalog); `searchCities(country, query, { division? })` finds them by name; `cityCountryCodes`. Data: GeoNames.

#### `@getpanorama/data/global/divisions/load`

`loadAdministrativeDivisions(country)` returns a promise of one country's states and provinces, equal to `getAdministrativeDivisions` (equal values, not the same objects: compare by `code`), and loads only that country; with an ISO alpha-2 code it loads nothing else. Data: GeoNames `admin1CodesASCII`, Wikidata ISO 3166-2.

#### `@getpanorama/data/global/divisions`

`getAdministrativeDivisions(country)`, `getAdministrativeDivision("BR-SP")` or `("SP", "BR")`, `getCityAdministrativeDivision(city)` for a place from `loadCities`, `searchAdministrativeDivisions(query, country?)` by name, `administrativeDivisions`: states and provinces without the places. Data: GeoNames `admin1CodesASCII`, Wikidata ISO 3166-2.

#### `@getpanorama/data/global/boundaries`

`getCountryBoundary(id)` returns a record whose `geometry` is the country's outline as a GeoJSON Polygon or MultiPolygon; `countryBoundaries`. Data: Natural Earth 1:110m. Some territories are drawn inside their sovereign's outline and have no boundary of their own: France's includes French Guiana, Norway's includes Svalbard, so a point-in-polygon test puts Cayenne in FR.

#### `@getpanorama/data/global/cities`

`getCitiesByCountry`, `cities`, `citiesManifest` (every place at once); first-level divisions as in `global/divisions` (`getAdministrativeDivisions`, `getAdministrativeDivision`, `searchAdministrativeDivisions`, `administrativeDivisions`), plus `getCityAdministrativeDivision(city)`. Data: GeoNames `cities1000`, `admin1CodesASCII` and `admin2Codes`.

#### `@getpanorama/data/economics/ptax`

`getCurrencyQuotes(code?)`, `getCurrencyQuote(code, date)` (the closing in force on a date: that day's, or the previous business day's on a weekend or holiday), `getCurrencyQuoteHistory(code, { from?, to? })`, `currencyQuotes`, `currencyQuoteHistory`, `currencyQuotesManifest`. Data: Central Bank of Brazil PTAX.

#### `@getpanorama/data/europe`

`getEuropeanRegionalPopulation(code?)`, `europeanRegionalPopulation`, `europeanRegionalPopulationManifest`. Data: Eurostat NUTS 3.

#### `@getpanorama/data/trends`

`getWikipediaTrends(language)`, `getCountryWikipediaTrends(country)`, `getNewsAttention(country?)`, `wikipediaTrendLanguages`, `wikipediaTrends`, `newsAttention`, `weeklyTrendsManifest`. Data: Wikimedia pageviews + GDELT.

#### `@getpanorama/data/brazil/area-codes`

`getAreaCode(code)`, `getStatesByAreaCode(code)`, `getAreaCodesByState(state)`, `areaCodes`, `areaCodesManifest`. Data: Anatel.

#### `@getpanorama/data/global/facts`

`getCountryFacts(iso2)`: official languages, driving side, landlocked, highest point and elevation, population with its year, capital and Wikidata IDs (synchronous); `loadCountryDivisionFacts(iso2)` and `loadDivisionFacts(code)` (`"BR.27"` or `"BR-SP"`): capital, bordering divisions and their source, cross-border neighbours, coastal, area, population with its year (promises, one country per file). Country functions take the ISO alpha-2, alpha-3 or numeric code, like `global/names`. Names are in `global/names`. Data: Wikidata (CC0), Natural Earth admin-1.

#### `@getpanorama/data/global/conventions`

`getCountryConventions(iso2)`: UN M49 region and subregion, most likely locale, first day of the week and weekend, 12- or 24-hour clock, measurement system, temperature unit, paper size and the decimal digits of each currency; `getCountryCodesInRegion(m49)`: the countries in a region or subregion (`"005"` or `"5"`). Both synchronous; codes as in `global/facts`. Data: Unicode CLDR.

#### `@getpanorama/data/brazil/biomes`

`getBiomesByState(state)`, `getBiome(idOrName)`, `getStateBiomes(state)`, `getBiomeName(biome, locale)`, `biomes`, `stateBiomes`, `biomesManifest`: the six biomes and the states each lies in. Data: Panorama (manually compiled, CC0), Wikidata names.

#### `@getpanorama/data/catalog`

`listDatasets()`, `getDataset(id)`, `getSchemaCatalog()`. Data: metadata of the seven included datasets only.

`@getpanorama/data/package.json` is exported too, for tools that read the installed version. Each subpath also has a `default` condition, so `require()` resolves the same ES modules.

### Types

The subpaths export the types of their functions and records: `CountryOrArea`/`GlobalDatasetManifest` from `global/countries`, `CountryBoundary` from `global/boundaries`, `GlobalCity` from `global/cities` or `global/cities/load`, `AdministrativeDivision` from `global/divisions` or `global/divisions/load`, `CurrencyQuote` from `economics/ptax`, `CountryNames` from `global/names`, the regional types from `europe`, `WikipediaTrend`/`NewsAttention` from `trends`, `AreaCode`/`AreaCodeState` from `brazil/area-codes`, `CountryFacts`/`DivisionFacts`/`DatedFigure` from `global/facts`, `CountryConventions`/`UnRegion` from `global/conventions` and `Biome`/`BiomeId`/`StateBiomes` from `brazil/biomes`.

Every subpath that returns records (all but the root, `catalog` and `global/names`) also exports `DeepReadonly`, so you can annotate frozen records: `const city: DeepReadonly<GlobalCity> = …`. Fields that are always present are typed as such: `timeZones` and `languageNamesPortuguese` on countries are arrays (possibly empty), and `timezone` on places is a string. `getDataset` suggests the dataset IDs (`PublicDatasetId`) and still accepts any string.

## Common behavior

- **Nothing found:** single lookups return `undefined`; they do not throw for an ordinary absence. Filtered lists return `[]` for unknown identifiers or filters without matches: an unknown currency and an unrecognized country return `[]`, and the API does not tell these cases apart from a valid filter without data. Empty text is treated as an unknown value.
- **Wrong arguments:** missing required text arguments, or ones of another type, throw `TypeError` naming the parameter; the `load*` functions, `searchCities` and the promise-returning functions of `global/names` reject their promise instead. Malformed dates throw `RangeError`.
- **Optional filters** (`getCurrencyQuotes(code?)`, `getNewsAttention(country?)`, `getEuropeanRegionalPopulation(code?)`): only `undefined` means "no filter". `getNewsAttention(getCountry("XX")?.codes.iso2)` returns every country, so check a lookup before passing it on.
- **Promises:** every `load*` function, `searchCities`, and every function in `global/names` except `resolveCountryNameLocale` returns a promise; the rest answer synchronously (`getCountryFacts` and the `brazil/biomes` functions included).
- **Frozen data:** snapshots, manifests and returned collections are deeply frozen at runtime and typed read-only. Queries build a new result list but reuse frozen records instead of copying large objects. `getCitiesByCountry()` builds a per-country index on the first query and reuses it, still returning new arrays.
- **Catalog copies:** `listDatasets()`, `getDataset()` and `getSchemaCatalog()` return mutable copies of the metadata. Changing them affects neither the internal metadata nor the snapshots.

### If you need to edit a record

Public records and arrays are deeply frozen. Assigning properties, changing nested arrays or editing manifests fails at runtime; the TypeScript types are read-only too.

Most of the time you only need to sort or pass a list along. Sort a copy, and type your own parameters as read-only:

```ts
const byName = [...searchCountries("a")].sort((a, b) => a.name.localeCompare(b.name)); // or .toSorted(…) on Node.js 20+
function show(zones: readonly string[]) { /* … */ }
show(getCountry("BR")!.timeZones);
```

To edit records themselves, clone them first:

```ts
import { getCountry } from "@getpanorama/data/global/countries";
import { getCitiesByCountry } from "@getpanorama/data/global/cities";
import type { CountryOrArea } from "@getpanorama/data/global/countries";
import type { GlobalCity } from "@getpanorama/data/global/cities";

type Mutable<T> = T extends readonly (infer Item)[]
  ? Mutable<Item>[]
  : T extends object
    ? { -readonly [Key in keyof T]: Mutable<T[Key]> }
    : T;

const country = getCountry("BR");
if (!country) throw new Error("Country not found");
const editableCountry = structuredClone(country) as Mutable<CountryOrArea>;
editableCountry.names.geoNames = "The application's local name";

const editableCities = getCitiesByCountry("BR")
  .map((city) => structuredClone(city) as Mutable<GlobalCity>);
editableCities[0]!.name = "The application's local name";
```

The clone is the application's copy, not an update to the snapshot. For a projection only, prefer picking the fields you need over cloning whole objects.

## Countries

```jsonc
// getCountry("BR"), trimmed; the TypeScript types list every field
{ "id": "panorama:global:country:cef00b15-…", "name": "Brazil", "codes": { "iso2": "BR", "iso3": "BRA", "isoNumeric": "076" },
  "names": { "geoNames": "Brazil", "naturalEarthPortuguese": "Brasil", "cldrPortuguese": "Brasil", … },
  "capital": "Brasilia", "currencies": [{ "code": "BRL", "name": "Real" }], "flagEmoji": "🇧🇷", "timeZones": ["America/Noronha", …, "America/Sao_Paulo", …] }
```

Countries also carry `callingCodes` (`["+55"]`), `topLevelDomain` (`".br"`) and `postalCode` (`{ format: "#####-###", pattern: "^(?:\\d{5}-\\d{3})$" }`, or `null`), all from GeoNames.

- **Names:** without `locale`, `name` is the modern English name from CLDR (`names.cldrEnglish`: "Türkiye", "Czechia", "Côte d’Ivoire"), or Natural Earth's where CLDR uses a disambiguation form. The older forms stay in `names` and in search ("Turkey" still finds Türkiye).
- **`locale: "pt-BR"`** uses the Brazilian Portuguese name from Unicode CLDR (`names.cldrPortuguese`, 250 countries and territories): `AM` is "Armênia", `SG` "Singapura". Where CLDR has no name, or uses a disambiguation form ("Congo - Kinshasa", "Mianmar (Birmânia)"), the Natural Earth 1:110m name is used instead (`names.naturalEarthPortuguese`). `locale` changes only `name`: other fields stay as the source has them (`capital` is still "Brasilia"). `"pt-br"`, `"pt_BR"` and `"pt"` work too. Any other `locale` string (`"fr"`, `"en-US"`, `"pt-PT"`) gives the English name without an error, so code that passes the user's locale (`navigator.language`) keeps working, in TypeScript too. For other languages, including European Portuguese, use [`global/names`](#country-names-in-other-languages).
- **Search:** `searchCountries` ignores case and accents and also searches the CLDR names: "singapura", "SINGAPURA" and "Armênia" find the country, and so does "singapore". Exact names and exact ISO codes (`"US"`, `"USA"`) come first, then names that start with the query, then any match.
- **Aliases:** `getCountry` and `searchCountries` also know a short list of common abbreviations and alternative names that are not ISO codes, in English and Portuguese: `"UK"`, `"Great Britain"`, `"EUA"`, `"UAE"`, `"DRC"`, `"Holland"`, `"Burma"`, `"Ivory Coast"`, `"Czech Republic"`, `"Coreia do Sul"` and others. `getCountry("UK")` returns the United Kingdom, and `searchCountries("eua")` puts the United States first. England, Scotland, Wales and Northern Ireland (also in Portuguese) give the United Kingdom, not a record of their own. ISO codes always win, and a plain country name is still not a `getCountry` identifier: search for it. The MCP server resolves countries with the same list.
- **Time zones:** `timeZones` lists the country's IANA time zones (tzdata 2026f, `zone.tab`), such as `"America/Sao_Paulo"`, in `zone.tab` order: the first is not the main one (Brazil's starts with `America/Noronha`); use them directly with `Intl.DateTimeFormat`. A zone newer than the runtime's tzdata is refused by its `Intl`: `America/Coyhaique` (tzdata 2025b) throws `RangeError` on Node.js 22.12.0 (checked in CI) and works with tzdata 2025b or newer (`process.versions.tz`). It is empty where `zone.tab` does not list the code (for example, `XK`).
- **Languages:** `languageNamesPortuguese` holds the Portuguese name of each code in `languages`, in the same order (CLDR; `null` where there is no name).

### Flag images

Every country has an SVG flag from Twemoji (CC BY 4.0; the credit line is in [DATA-LICENSES.md](../DATA-LICENSES.md)). `flagImage` is its name inside the package (`"flags/br.svg"`); import it as `@getpanorama/data/flags/br.svg`. With Vite or webpack: `new URL("@getpanorama/data/flags/br.svg", import.meta.url)`, or Vite's `?url` suffix. esbuild, Rollup and Bun leave that line as it is, which points to a missing file in the browser: there, `import flag from "@getpanorama/data/flags/br.svg"` with a file loader (esbuild `--loader:.svg=file`). Next to the visible country name, give the image an empty `alt=""`; on its own, `alt` should be the country name. `flagEmoji` is plain text: Windows does not draw flag emoji and shows the two letters ("BR"), and a screen reader reads it aloud, so keep it out of the start of an option label.

## Country names in other languages

`@getpanorama/data/global/names` has the names of countries, currencies and languages in 104 languages from Unicode CLDR (the locales CLDR maintains with modern coverage). Importing it loads no data; each kind and language is a separate file of about 2 KB gzipped (2 to 4 KB once a bundler wraps it), loaded the first time you ask for it and cached.

```ts
import { getCountryName, findCountryCodeByName, loadCountryNames, getCurrencyName, getLanguageName } from "@getpanorama/data/global/names";

await getCountryName("DE", "ja"); // "ドイツ"
await getCountryName("AM", "pt-PT"); // "Arménia"
await findCountryCodeByName("alemanha", "pt-BR"); // "DE": case and accents are ignored
const names = await loadCountryNames(navigator.language); // { AD: "Andorra", AE: "Emirados Árabes Unidos", … }

await getCurrencyName("BRL", "ja"); // "ブラジル レアル"
await getLanguageName("pt-BR", "es"); // "portugués": a tag uses its base language
```

- Pass any BCP 47 tag. `resolveCountryNameLocale` shows which file it uses, following CLDR: `"pt-BR"` uses `pt` (CLDR's Brazilian Portuguese), `"pt-AO"` uses `pt-PT`, `"es-MX"` uses `es-419`, `"zh-TW"` uses `zh-Hant`, `"de-AT"` uses `de`. A language without names returns `undefined`.
- `getCountryName` takes the ISO alpha-2, alpha-3 or numeric code (`"DE"`, `"DEU"`, `"276"`) and loads no country records. For a Panorama ID or a name, pass `getCountry(id)?.codes.iso2` or use `findCountryCodeByName`.
- `findCountryCodeByName` matches the whole name, not a prefix. In English it also knows the older names GeoNames and Natural Earth use (`"Turkey"`, `"Ivory Coast"`, `"Czech Republic"`) and the alpha-3 code (`"USA"`); those load the country catalog on the first miss. To search as people type, use `searchCountries` (English and Portuguese) or filter the object from `loadCountryNames`.
- Names are CLDR's everyday names, not official long forms. Some languages lack a few rare territories. Missing names are `undefined`, never English.
- Currency names cover every currency the countries use, in every language. Language names cover the base codes the countries list (280); CLDR does not name rare ones such as `abx` or `cbk`, from 51 to 152 of them depending on the language, and those return `undefined`.
- To sort a list for people, use `Intl.Collator` with the same locale: `Object.entries(names).sort(([, a], [, b]) => collator.compare(a, b))`.

## States and places

```jsonc
// getAdministrativeDivision("BR.29")
{ "code": "BR.29", "countryCode": "BR", "admin1Code": "29", "name": "Goiás", "asciiName": "Goias", "geoNamesId": "3462372" }

// a place from getCitiesByCountry("BR")
{ "id": "panorama:global:place:geonames:3467865", "name": "Campinas", "countryCode": "BR",
  "administrativeCodes": { "level1": "27", "level2": "3509502" }, "featureCode": "PPL", "population": 1031554,
  "latitude": -22.90556, "longitude": -47.06083, "timezone": "America/Sao_Paulo" }
```

- A "city" in the API (`loadCities`, `GlobalCity`) is a GeoNames populated place: towns, district seats and, with `featureCode` `PPLX`, neighborhoods.
- `featureCode` is the [GeoNames feature code](https://www.geonames.org/export/codes.html): mostly `PPLC` (capital), `PPLA` to `PPLA5` (seat of an administrative division), `PPL` (populated place) and `PPLX` (a section of a larger place, such as a district of São Paulo). Leave out `PPLX` in a city list: `.filter((city) => city.featureCode !== "PPLX")`.
- Places come from GeoNames as they are: some names have no accents (`"Agua Rasa"`), as GeoNames records them, and `population` can be `null`.
- Brazilian places carry their municipality: `administrativeCodes.level2` is the 7-digit IBGE municipality code and `administrativeLevel2Name` its name. GeoNames leaves it out for a few places, the city of São Paulo among them (6 in this release), and links 5,524 of Brazil's 5,570 municipalities, so counting distinct codes gives fewer than IBGE's total.
- `getCityAdministrativeDivision(city)` returns the state or province of a place; `getAdministrativeDivision` takes the ISO 3166-2 code (`"BR-SP"`), the abbreviation with the country (`"SP", "BR"`) or the GeoNames code (`"BR.27"`).
- **Search by name:** `searchAdministrativeDivisions("sao paulo", "BR")` and `await searchCities("BR", "campinas")` ignore case, accents and apostrophes, put a state typed by its abbreviation first ("SP" is São Paulo, not Espírito Santo), and read a hyphen or extra spaces as one space ("saint denis" finds Saint-Denis). Divisions rank like `searchCountries`: the exact name, then names that start with the query, then a word that starts with it, then any match. Places rank the exact name first, then a word that starts with the query ("paulo" finds São Paulo), then any match; within each, larger places first and neighborhoods (`PPLX`) last. Names are GeoNames' English or local names as GeoNames has them: "Munich" finds München, "munchen" does not.
- `searchCities` takes `{ division }` as the division's GeoNames `code` (`"BR.27"`, or `"27"` within that country), its ISO 3166-2 code (`"BR-SP"`) or the ISO code without the country (`"SP"`). Another country's code, an unknown code, or a short code that is GeoNames' for one division and ISO's for another (in Japan, `"13"` is GeoNames' Hyōgo and ISO's Tokyo) rejects with `RangeError`: pass the full code.

## Conventions from Unicode CLDR

`@getpanorama/data/global/conventions` tells how people in a country usually write dates, times, numbers and measures, from the Unicode CLDR supplemental data, the same data browsers use for `Intl`. Use it to set a date picker's first day, a form's default units or paper size, or to group a country list by UN region, without a locale string.

```ts
import { getCountryCodesInRegion, getCountryConventions } from "@getpanorama/data/global/conventions";

getCountryConventions("BR");
// { locale: "pt-BR", week: { firstDay: 7, weekend: [6, 7], minimalDays: 1 }, hourCycle: "h23",
//   measurementSystem: "metric", temperatureUnit: "celsius", paperSize: "A4",
//   region: { code: "019", name: "Americas" }, subregion: { code: "005", name: "South America" }, currencyDigits: { BRL: 2 } }
getCountryConventions("US")?.paperSize; // "US-Letter"
getCountryConventions("JP")?.currencyDigits; // { JPY: 0 }
getCountryCodesInRegion("005"); // ["AR", "BO", "BR", ...] (16 codes)
new Intl.NumberFormat(getCountryConventions("CH")?.locale, { style: "currency", currency: "CHF" }).format(5); // "CHF 5.00"
```

- **Days** are numbered as `Intl.Locale.prototype.getWeekInfo()` numbers them: 1 is Monday, 7 Sunday. `weekend` is [6, 7] in most countries, [5, 6] in Israel and [7] in India.
- **`hourCycle`** is an Intl value: "h12" (1:00 PM) or "h23" (13:00). Pass it to `Intl.DateTimeFormat`.
- **Regions** are the UN M49 continental regions (Africa 002, Americas 019, Asia 142, Europe 150, Oceania 009) and their subregions, named in English. Groupings such as Latin America (419) or the European Union are not used. Antarctica's subregion is CLDR's "QO" (Outlying Oceania), not an M49 code.
- **`locale`** is CLDR's single most likely locale, not the list of languages spoken (that is `languages` in `global/countries`, and official languages are in `global/facts`). Where CLDR has no entry for the country, it is English with the country's code, as CLDR's own rule does ("en-GB", "en-AQ").
- **Versus `Intl`:** the values are CLDR 49's. Browsers and Node.js ship their own CLDR release, often an older one, so a few can differ: CLDR 49 moved Argentina, Chile, Paraguay, Uruguay and Zambia to the 24-hour clock, while Node.js 26 (CLDR 48) still says 12-hour. Panorama's answer is the same on every runtime.
- These are common usage, not law: many people in the United Kingdom use metric units, and many offices in Brazil use other paper sizes.

## Facts from Wikidata and Natural Earth

`@getpanorama/data/global/facts` adds the stable facts of countries and their states and provinces, from Wikidata (CC0) and the Natural Earth admin-1 map (public domain). Their names in 104 languages are in `global/names`.

```ts
import { getCountryFacts, loadDivisionFacts } from "@getpanorama/data/global/facts";
import { getCountryCapitalNames, getDemonym, getDivisionCapitalName } from "@getpanorama/data/global/names";

getCountryFacts("BR");
// { wikidataId: "Q155", capitalIds: ["Q2844"], officialLanguages: ["pt"], drivingSide: "right", landlocked: false,
//   highestPoint: { wikidataId: "Q739484", elevationM: 2994 }, population: { value: 214211951, year: 2026 } }
await loadDivisionFacts("BR-SP");
// { wikidataId: "Q175", capitalId: "Q174", neighbours: ["BR.11", "BR.15", "BR.18", "BR.21"], neighboursSource: "wikidata",
//   crossBorderNeighbours: [], coastal: true, areaKm2: 248219.49, population: { value: 46179008, year: 2026 } }
await getCountryCapitalNames("ZA", "en"); // ["Pretoria", "Cape Town", "Bloemfontein"]
await getDemonym("BR-RJ", "pt-BR"); // "fluminense"
await getDivisionCapitalName("BR-SP", "ja"); // "サンパウロ"
```

- **Codes:** countries take the ISO alpha-2, alpha-3 or numeric code (`"BR"`, `"BRA"`, `"076"`); divisions take the ISO 3166-2 code (`"BR-SP"`) or the GeoNames code (`"BR.27"`), not the abbreviation alone (`"SP"` is not found).
- **What is there:** for countries, current capitals (as Wikidata IDs, named through `getCountryCapitalNames`), official languages as ISO 639 codes, driving side, whether landlocked, the highest point with its elevation in meters, and population with its year. For divisions, the capital, the bordering divisions of the same country (GeoNames codes, as `code` in `global/divisions`) and of other countries, whether it is coastal (at least 1 km of coastline on the 1:10m map), area in km² and population with its year.
- **Missing is `null`:** a fact Wikidata does not have, or has in conflicting statements, is `null`, never guessed. `neighbours: null` means the borders could not be worked out; `[]` means none (an island).
- **Where neighbours come from:** `neighboursSource` is `"wikidata"` when Wikidata's shared-border statements (P47) are complete for the country (they hold every pair the map shows), otherwise `"natural-earth"`, from shared edges on the map. Cross-border neighbours always come from the map.
- **Capitals of divisions:** `capitalId` is Wikidata's. `global/divisions` has no capital of its own; the states spreadsheet falls back on the GeoNames seat (the division's one `PPLA` place) where Wikidata has none, and says which in `fonte_da_capital`.
- **Populations and areas** are the latest Wikidata figures, preferred rank first; years differ between countries, so compare with care. They are not the World Bank or UN figures.
- **Names:** in each language's Wikidata labels (`"pt-BR"` uses Brazilian Portuguese labels, then Portuguese; `"zh"` uses Simplified Chinese labels, then Wikidata's plain Chinese label, which is sometimes in Traditional script: about 470 division and fact names). A name Wikidata does not have in that language is `undefined`; coverage varies, from nearly complete in English to a few names in some languages. `getDivisionName` loads every country's division names for that language at once (about 35 to 45 KB gzipped).

## Exchange rates (PTAX)

```jsonc
// getCurrencyQuotes("USD")[0]: one closing, as an example (each release brings the latest closing at its import)
{ "baseCurrency": "USD", "quoteCurrency": "BRL", "referenceDate": "2026-12-29", "rateBuy": 5.6791, "rateSell": 5.6797,
  "observationAt": "2026-12-29 13:07:21.339198", "bulletinType": "Fechamento" }
```

- `getCurrencyQuotes` takes an ISO currency code such as `USD` and returns the latest closing rate in this version's snapshot, in Brazilian reais; without an argument, the latest of each currency. It is not today's rate: `referenceDate` gives its day, and `currencyQuotesManifest.referencePeriod.to` the end of the snapshot. A newer rate arrives only with a new release.
- `getCurrencyQuoteHistory("USD", { from: "2026-01-01", to: "2026-06-30" })` returns the daily closing rates of the period, oldest first, with inclusive `YYYY-MM-DD` dates. Without `from` and `to`, it returns the whole last year. Dates in another format, or that do not exist (`2026-02-30`), throw `RangeError`; with `from` after `to`, the result is `[]`; days without a bulletin simply do not appear.
- `observationAt` is the time of the bulletin as the Central Bank publishes it: `YYYY-MM-DD HH:mm:ss` with fractional seconds, Brasília local time, with no offset (not ISO 8601). Use `referenceDate` for the day.
- `bulletinType` keeps the source's Portuguese term; the package ships only closing bulletins, `"Fechamento"`.

## Brazilian area codes

`@getpanorama/data/brazil/area-codes` has Brazil's 67 area codes (DDD) and the states each one covers, from Anatel. It pairs with the calling codes of `global/countries`: `getCountriesByCallingCode("+55")` is Brazil, and the area code narrows it to a state.

```ts
import { getAreaCode, getStatesByAreaCode, getAreaCodesByState } from "@getpanorama/data/brazil/area-codes";

getStatesByAreaCode("21")[0]?.isoCode; // "BR-RJ"
getAreaCode("(61)")?.states.map((state) => state.isoCode); // ["BR-DF", "BR-GO"]: 61 also covers the Goiás towns around Brasília
getAreaCodesByState("SP").map((row) => row.areaCode); // ["11", "12", …, "19"]
```

- Codes are accepted as people write them: `"11"`, `"(11)"`, `"011"`, `"+55 11"`, or inside a whole phone number (`"(21) 99999-0000"`, `"+55 21 3333-4444"`, with an extension such as `"ramal 12"` or a carrier code such as `"0 21 11 …"`). A number with another country code (`"+1 212…"`, `"00351…"`) gives `undefined`; a number without `+` or `00` is read as Brazilian, so pass only numbers you know are from Brazil. States take the abbreviation (`"SP"`), the ISO 3166-2 code (`"BR-SP"`) or the GeoNames division code (`"BR.27"`, each state's `divisionCode`).
- Four codes cover two states: 61 (the Federal District and Goiás) and 42, 47 and 49 (Paraná and Santa Catarina, for towns on the border). `states` lists the code's main state first, the one with the largest share of its own municipalities in the code (all of the Federal District, 12 of Goiás's 246), with `municipalities` for each.
- Each state carries `divisionCode`, the key of `getAdministrativeDivision` in `global/divisions`.
- Anatel's file is dated (`areaCodesManifest.sourceUpdatedAt`); the codes themselves rarely change. The `ddd-por-estado.csv` spreadsheet is attached to each GitHub Release.

## Brazilian biomes

`@getpanorama/data/brazil/biomes` lists Brazil's six biomes (Amazônia, Caatinga, Cerrado, Mata Atlântica, Pampa, Pantanal) and the states each one lies in. Panorama compiled the list by hand from IBGE's official biome map of 2019 (Biomas e Sistema Costeiro-Marinho do Brasil, 1:250,000); the names in other languages are Wikidata labels.

```ts
import { getBiomesByState, getBiome, getBiomeName } from "@getpanorama/data/brazil/biomes";

getBiomesByState("MT").map((biome) => biome.name); // ["Amazônia", "Cerrado", "Pantanal"]
getBiome("Mata Atlântica")?.states.length; // 15
getBiomeName("mata-atlantica", "en"); // "Atlantic Forest"
```

- A state lists a biome when any part of it lies there, however small. Each state's biomes are in alphabetical order, not by area: the list cites no shares.
- States take the abbreviation (`"SP"`), the ISO 3166-2 code (`"BR-SP"`) or the GeoNames code (`"BR.27"`); each record carries `divisionCode` for `global/divisions`.
- The list follows the 2019 map: small enclaves inside another biome are not listed, and the legal area of the Atlantic Forest law (which includes parts of Ceará and Piauí) is wider than the biome. A 2025 revision of the map moved the Atlantic Forest and Cerrado boundary in parts of Minas Gerais and São Paulo; the list does not follow it yet.
- Wikidata names some biomes in few languages (Amazônia in about ten); `getBiomeName` returns `undefined` where there is no name. Locales resolve as in `global/names` (`"zh-TW"` reads `"zh-Hant"`, `"pt-AO"` reads `"pt-PT"`), and a Traditional Chinese request never falls back to the Simplified name. Wikidata's Chinese label for Caatinga is wrong ("植物图鉴", "plant field guide") and is kept as published.
- The states spreadsheet `estados-e-provincias.csv` has the `biomas` and `quantidade_de_biomas` columns for Brazil.

## European regional population

`@getpanorama/data/europe` has the population of 1,338 NUTS 3 regions (Eurostat's small statistical areas: provinces, counties and similar), on January 1, 2025.

```jsonc
// getEuropeanRegionalPopulation("PT111")[0]
{ "regionCode": "PT111", "regionName": "Alto Minho", "countryCode": "PT", "countryId": "panorama:global:country:08f7b9c4-…",
  "nutsLevel": 3, "referencePeriod": "2025", "value": 243852, "unit": "people", "observationStatus": null }
```

- `getEuropeanRegionalPopulation` takes a NUTS 3 code or the parent country by Panorama ID, ISO code or NUTS prefix (`EL` is the same as `GR`). A country query returns the NUTS 3 regions observed for 2025.
- `countryId` links each region to its country record. NUTS regions are statistical areas and do not always match a country's states or provinces.
- Overseas regions count under their parent country, as Eurostat files them: Guadeloupe, Martinique, Guyane, La Réunion and Mayotte (`FRY1` to `FRY5`) link to France, and Jan Mayen and Svalbard (`NO0B1`, `NO0B2`) to Norway, though `global/countries` has separate records for them (GP, MQ, GF, RE, YT, SJ). Eurostat gives 0 people for Jan Mayen and Svalbard (Svalbard has about 2,500 residents); the value is kept as published.

## Weekly trends

`@getpanorama/data/trends` holds one week, Monday to Sunday (UTC): what people read on Wikipedia and how much the news covered each country. Each release carries the week stated in `weeklyTrendsManifest.referencePeriod`, which is not always the last complete week before the release; read it before saying "last week". Newer weeks arrive only with new releases, with no fixed schedule.

```ts
import { getWikipediaTrends, getCountryWikipediaTrends, getNewsAttention, weeklyTrendsManifest } from "@getpanorama/data/trends";

weeklyTrendsManifest.referencePeriod; // { from: "2026-12-14", to: "2026-12-20" }
getWikipediaTrends("pt").slice(0, 3); // the most read articles on pt.wikipedia: { rank, title, url, views, … }
getCountryWikipediaTrends("BR"); // what readers in Brazil read most, in any language edition
getNewsAttention().slice(0, 5); // the countries the news covered most: { countryCode, events, articles, averageTone, … }

// What stands out, rather than what is always big: sort by baselineRatio (rows without one go last).
const unusual = [...getWikipediaTrends("pt")].sort((a, b) => (b.baselineRatio ?? -1) - (a.baselineRatio ?? -1));
unusual[3]; // { title: "Raoni Metuktire", weeklyViews: [3896, 545, 302, 253, 42073], baselineRatio: 33.69, … }
```

- **Wikipedia by language:** the 50 most read articles of each of 30 editions (`wikipediaTrendLanguages`), from Wikimedia's daily top lists summed over the week. Main page, special pages and other non-article pages are left out.
- **Wikipedia by country:** up to 20 of the most read articles from each country where Wikimedia publishes a list (about 75 countries; a country needs enough readers to be shared safely). Counts are rounded up by Wikimedia.
- **News attention:** from GDELT's machine-coded news events, by the country where they happened: `events`, `articles` (how many articles reported them) and `averageTone`, from about -10 (negative) to +10 (positive), weighted by articles. It measures coverage, not importance.
- **Compared with the usual:** each language-list article has `weeklyViews`, its exact views in the four weeks before and in the reference week (oldest first), and `baselineRatio`, the reference week divided by the average of the four before: `3` is three times the usual, `0.5` half. News rows have `weeklyArticles` and `baselineRatio` the same way. `baselineRatio` is `null` when there is nothing to compare with: any of the four weeks before has no views (an article created or renamed in that time); country reading lists have no daily series, so both fields are `null` there. `weeklyViews` counts the title only, not its redirects.
- The lists show what people read, including adult, violent and crime topics, and can hold some automated traffic. The same topic can appear twice under redirect titles.
- **Spreadsheets:** each GitHub Release attaches `em-alta-na-wikipedia.csv` and `atencao-do-noticiario-por-pais.csv`, with the five weeks as five columns, oldest first.
- Using the news data? GDELT's terms require a citation; the exact text is in [DATA-LICENSES.md](../DATA-LICENSES.md).

## Provenance

Use `listDatasets()` for version, import date, period, hash, source, license links, attribution, limitations and rights review. Records carry source and status codes where the source provides them. Attribution must stay with the exported data; see [DATA-LICENSES.md](../DATA-LICENSES.md). The [Data transparency](data-trust.md) page shows the same metadata for each dataset.

Each dataset's `downloads` field (from `getDataset`) lists its spreadsheets. They are not in the package: download them from the Release of the installed version, at `https://github.com/getpanorama/panorama/releases/download/v<version>/<file>`.

## Reading the data files directly

From Python or another language, read `dist-public/datasets/`. Countries, boundaries, divisions and rates are plain JSON arrays of records. Places are stored compactly, one file per country in `global-cities/by-country/` (format `panorama-places/1`): `fields` names the columns of each row in `rows`, `countryId` and `countryCode` apply to every row, a `0` in `asciiName` means "same as `name`", and `timezone` is an index into `timezones`. The place's `id` is `panorama:global:place:geonames:<sourceId>`. The CSV files attached to each GitHub Release are already flat.

## Schemas

The package includes `dist-public/schemas/catalog.json` and a JSON Schema 2020-12 for each dataset. You can read the catalog without loading any records:

```ts
import { getDataset, getSchemaCatalog } from "@getpanorama/data";

const catalog = getSchemaCatalog();
const countries = getDataset("global-countries");
console.log(catalog.resources.length, countries?.schema.path, countries?.fields);
```

`schema.path` is relative to `dist-public/`. The `global-cities` schema describes the expanded place records that `loadCities` returns; the per-country files on disk are a compact format (`storage` in the catalog) that the package expands. Secondary files (divisions, the PTAX history, news attention, boundaries, names) have no schema of their own. Each catalog resource gives its path (relative to the catalog), format (JSON, UTF-8), schema, `primaryKey`, `fields` and `foreignKeys`. `fields` shows each field's observed type, nullability and presence, plus the unit when the manifest declares one. Foreign keys were checked against the IDs in the shipped snapshot; the country catalog also describes neighbors by Panorama ID. Python, SQL and other tools can read the catalog and schemas directly, without the TypeScript package. The catalog has its own `schemaVersion`, separate from `datasetVersion` and the package version.

What a schema does and doesn't promise:

- **Inferred from the snapshot:** types, nullability and fields describe the records it was generated from (`npm run schemas:build`), not every future snapshot. `npm run schemas:check` compares them byte for byte.
- **Checked by the validators:** hashes, counts, unique keys, and the relations and constraints implemented in `validators/` and the tests. Don't assume a constraint that isn't there.
- **Documented by the source:** units, periods, definitions, status codes and methodological limits, as described in the manifests. This is provenance, not an automatic check of every value.
- **Not promised:** completeness against the source, semantic validity, undeclared formats, comparability between concepts, or the future validity of codes. Nothing is inferred from a field's type alone.

A change of shape may need a new schema version; a change of meaning needs a contract review and a new dataset version. Schemas do not decide redistribution rights.

## Terms

- **Country or territory:** a `global-countries` record. It follows the GeoNames list (250 codes, leaving out the retired `AN` and `CS`), which includes territories. It is not a list of recognized states.
- **Place:** a `global-cities` record. It is a populated place from the GeoNames `cities1000` extract (over 1,000 inhabitants, or a division seat), not an official municipality nor the complete list of cities.
- **Panorama ID:** the stable identifier of a record (`panorama:global:country:…`). Relate records by it or by code, never by name.
- **Dataset:** a set of data with its `manifest.json`: source, license, version (`datasetVersion`), hash and limitations.
- **Snapshot:** the copy of a dataset stored in the package. The package never goes to the network; the data changes when a new version is released.
- **Reference date** (`referenceDate`, `referencePeriod`): the date the data refers to, such as the day of a PTAX bulletin.
- **Import date** (`importedAt`): when Panorama downloaded the source. It differs from the reference date and from the date of the update at the source (`sourceUpdatedAt`).
- **Source:** who publishes the original data (GeoNames, Central Bank of Brazil, Eurostat…). Each source keeps its own license, and the attributions are in the manifest and in `DATA-LICENSES.md`.
