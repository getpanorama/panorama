# Public API

[Português](public-api.md) · **English**

The exports are offline and deterministic for the same local files.

## Entry points

| Import | Functions/data | Dataset |
|---|---|---|
| `@getpanorama/data` | `listDatasets()`, `getDataset(id)`, `getSchemaCatalog()` and the `PublicDataset` type; loads no record snapshots | catalogue of the four included datasets |
| `@getpanorama/data/all` | Gathers the public exports kept from before the light root | every public domain |
| `@getpanorama/data/global/countries` | `getCountry(id, options?)` by Panorama ID, ISO-2 or ISO-3; `searchCountries(name, options?)`; `countries`, `countriesManifest` | Natural Earth + GeoNames |
| `@getpanorama/data/global` | the same exports as `global/countries` | Natural Earth + GeoNames |
| `@getpanorama/data/global/data` | data only: `countries`, `countriesManifest` | Natural Earth + GeoNames |
| `@getpanorama/data/global/cities/load` | `loadCities(country)` returns a promise of one country's places, and loads only that country; `cityCountryCodes` | GeoNames |
| `@getpanorama/data/global/boundaries` | `getCountryBoundary(id)` returns the country's outline as GeoJSON; `countryBoundaries` | Natural Earth 1:110m |
| `@getpanorama/data/global/cities` | `getCitiesByCountry`, `cities`, `citiesManifest`; first-level divisions: `getAdministrativeDivisions(country)`, `getAdministrativeDivision("BR.27")`, `getCityAdministrativeDivision(city)`, `administrativeDivisions` | GeoNames `cities15000` and `admin1CodesASCII` |
| `@getpanorama/data/economics/ptax` | `getCurrencyQuotes(code?)`, `getCurrencyQuoteHistory(code, { from?, to? })`, `currencyQuotes`, `currencyQuoteHistory`, `currencyQuotesManifest` | Central Bank of Brazil PTAX |
| `@getpanorama/data/europe` | `getEuropeanRegionalPopulation(code?)`, `europeanRegionalPopulation`, `europeanRegionalPopulationManifest` | Eurostat NUTS3 |
| `@getpanorama/data/catalog` | `listDatasets()`, `getDataset(id)`, `getSchemaCatalog()` | metadata of the four included datasets only |

`@getpanorama/data/global/cities` and `@getpanorama/data/europe` use the country catalogue to resolve `countryId`/codes. Those dependencies also load the country snapshot; they do not load PTAX records or other domains. `global/countries` and `economics/ptax` are isolated from other record snapshots. Country outlines live only in `global/boundaries`, and `global/cities/load` loads one country's places on demand: in a browser bundle (Bun, minified, gzipped), `global/countries` takes 57 KB; `global/cities/load`, 64 KB, plus 7 KB for Portugal's places or 99 KB for Brazil's; and `global/cities`, with every place, 1.5 MB.

The subpaths also export the types of their functions and records. Use `CountryOrArea`/`GlobalDatasetManifest` from `global/countries`, `CountryBoundary` from `global/boundaries`, `GlobalCity` and `AdministrativeDivision` from `global/cities`, `CurrencyQuote` from `economics/ptax` and the regional types from `europe`. The package is ESM; it declares no CommonJS `require` condition.

## Results and filters

- `locale: "pt-BR"` uses the Portuguese name from Natural Earth 1:110m (174 countries and territories) and, where there is none, the Brazilian Portuguese name from Unicode CLDR (`names.cldrPortuguese`, 76 more): `SG` becomes "Singapura". Only the retired codes `AN` and `CS`, still listed by GeoNames, keep the source's English name. When the two sources differ, Natural Earth wins; it sometimes uses the European spelling ("Arménia"). Without `locale`, `name` is the English name.
- `searchCountries` ignores case and accents and also searches the CLDR names: "singapura", "SINGAPURA" and "Armênia" find the country, and so does "singapore".
- `timeZones` lists the country's IANA time zones (tzdata 2026f, `zone.tab`), such as `"America/Sao_Paulo"`; use them directly with `Intl.DateTimeFormat`. A zone newer than the runtime's tzdata is refused by its `Intl`: `America/Coyhaique` (tzdata 2025b) throws `RangeError` on Node 22.12.0 (checked in CI) and works with tzdata 2025b or newer (`process.versions.tz`). It is empty where `zone.tab` does not list the code (for example, `XK`).
- `languageNamesPortuguese` holds the Portuguese name of each code in `languages`, in the same order (CLDR; `null` where there is no name).

- Lookups by identifier return `undefined` when there is no country; list functions return `[]` for a filter without results.
- `getCurrencyQuotes` takes an ISO currency code such as `USD` and returns the latest closing rate, in Brazilian reais; without an argument, the latest of each currency.
- `getCurrencyQuoteHistory("USD", { from: "2026-01-01", to: "2026-06-30" })` returns the daily closing rates of the period, oldest first, with inclusive `YYYY-MM-DD` dates. Without `from` and `to`, it returns the whole last year. Dates in another format, or that do not exist (`2026-02-30`), throw `RangeError`; with `from` after `to`, the result is `[]`; days without a bulletin simply do not appear.
- `getEuropeanRegionalPopulation` takes a NUTS3 code or the parent country by Panorama ID, ISO code or NUTS prefix (`EL` is the same as `GR`). A country query returns the NUTS3 regions observed for 2025.
- Filtered lists return `[]` for unknown identifiers or filters without matches. An unknown currency and an unrecognised country return `[]`. The API does not tell these cases apart from a valid filter without data. Single lookups return `undefined` when they find no record; they do not throw for an ordinary absence.
- Missing required text arguments, or ones of another type, throw `TypeError` naming the parameter. In optional filters, only `undefined` means "no filter" (check the result of `getCountry(...)?.id` before passing it on, or the query returns everything); empty text is treated as an unknown value and returns `[]`.
- Snapshots, manifests and returned collections are deeply frozen at runtime and typed read-only. Queries build a new result list but reuse frozen records instead of copying large objects.
- `getCitiesByCountry()` builds a per-country index on demand on the first query; later calls reuse the index, still returning new arrays and frozen records.
- `listDatasets()`, `getDataset()` and `getSchemaCatalog()` return mutable copies of the metadata. Changing them affects neither the internal metadata nor the snapshots.

### If you need to edit a record

Public records and arrays are deeply frozen. Assigning properties, changing nested arrays or editing manifests fails at runtime; the TypeScript types are read-only too. To work on an editable copy, clone the records first:

```ts
import { getCountry } from "@getpanorama/data/global/countries";
import { getCitiesByCountry } from "@getpanorama/data/global/cities";
import type { CountryOrArea, GlobalCity } from "@getpanorama/data/all";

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
editableCities[0].name = "The application's local name";
```

The clone is the application's copy, not an update to the snapshot. For a projection only, prefer picking the fields you need over cloning whole objects.

## Provenance

Use `listDatasets()` for version, import date, period, hash, source, licence links, attribution, limitations and rights review. Records carry source and status codes where the source provides them. Attribution must stay with the exported data; see the [attribution and licence policy](../DATA-LICENSES.md). The [Data transparency](data-trust.en.md) page shows the same metadata for each dataset.

The catalogue also gives fields, observed types, nullability, primary keys, foreign keys, relationship rules and the JSON Schema path. `getSchemaCatalog()` returns the portable schema catalogue; individual files are in `dist-public/schemas/` in the package. The `schema.path` path is relative to `dist-public/`. `downloads` holds the spreadsheet names, which are not in the package: download them from the Release of the installed version, at `https://github.com/getpanorama/panorama/releases/download/v<version>/<file>`.

## Terms

- **Country or territory:** a `global-countries` record. It follows the GeoNames list (252 codes), which includes territories and two retired codes (`AN`, `CS`). It is not a list of recognised states.
- **Place:** a `global-cities` record. It is a populated place from the GeoNames `cities15000` extract (over 15,000 inhabitants, or a capital), not an official municipality nor the complete list of cities.
- **Panorama ID:** the stable identifier of a record (`panorama:global:country:…`). Relate records by it or by code, never by name.
- **Dataset:** a set of data with its `manifest.json`: source, licence, version (`datasetVersion`), hash and limitations.
- **Snapshot:** the copy of a dataset stored in the package. The package never goes to the network; the data changes when a new version is released.
- **Reference date** (`referenceDate`, `referencePeriod`): the date the data refers to, such as the day of a PTAX bulletin.
- **Import date** (`importedAt`): when Panorama downloaded the source. It differs from the reference date and from the date of the update at the source (`sourceUpdatedAt`).
- **Source:** who publishes the original data (GeoNames, Central Bank of Brazil, Eurostat…). Each source keeps its own licence, and the attributions are in the manifest and in `DATA-LICENSES.md`.
