<div align="center">

# Panorama

**World reference data for your code.**<br>
Countries, states, cities, time zones and exchange rates. Offline, typed, and every dataset carries its source.

[![npm](https://img.shields.io/npm/v/@getpanorama/data?style=flat-square&labelColor=14171a&label=npm&color=ff5cb0)](https://www.npmjs.com/package/@getpanorama/data)
[![CI](https://img.shields.io/github/actions/workflow/status/getpanorama/panorama/ci.yml?branch=main&style=flat-square&labelColor=14171a&label=CI)](https://github.com/getpanorama/panorama/actions/workflows/ci.yml)
[![Dependencies: 0](https://img.shields.io/badge/dependencies-0-ff5cb0?style=flat-square&labelColor=14171a)](https://www.npmjs.com/package/@getpanorama/data?activeTab=dependencies)
[![Code: Apache-2.0](https://img.shields.io/badge/code-Apache--2.0-ff5cb0?style=flat-square&labelColor=14171a)](LICENSE)

[Português](README.md) · **English**

</div>

**What's inside:** 252 countries and territories, with Portuguese names and time zones, 34,301 places around the world, the states and provinces of 228 countries, a year of PTAX exchange rates for 10 currencies and the population of 1,338 European regions.

Don't code? Download the spreadsheets from the [latest release](https://github.com/getpanorama/panorama/releases/latest), nothing to install.

## Get started

```sh
npm install @getpanorama/data
```

```ts
import { getCountry } from "@getpanorama/data/global/countries";
import { getCitiesByCountry } from "@getpanorama/data/global/cities";
import { getCurrencyQuotes } from "@getpanorama/data/economics/ptax";

const japan = getCountry("JP", { locale: "pt-BR" }); // Portuguese name: Japão
const [usd] = getCurrencyQuotes("USD"); // the latest PTAX closing rate
const cities = getCitiesByCountry("BR"); // places over 15,000 inhabitants, plus capitals

console.log(japan?.name, usd?.rateSell, cities.length);
```

Without writing code, from the terminal:

```sh
npx @getpanorama/data export global-countries --format csv --output countries.csv
```

Node.js 22.12 or later, ESM only, no dependencies; types from TypeScript 5.0 (`moduleResolution` `NodeNext` or `Bundler`). It also runs on Bun, Deno and in the browser, through a bundler. Import only the subpath you need: `global/countries` is 57 KB gzipped, and `loadCities("BR")`, from `global/cities/load`, loads one country's cities only when you ask.

## Datasets

| ID | Content | Source | Import |
|---|---|---|---|
| `global-countries` | 252 countries and territories; outlines for 174 in `global/boundaries` | Natural Earth, GeoNames, Unicode CLDR, IANA, Twemoji | `@getpanorama/data/global/countries` |
| `global-cities` | 34,301 places and 3,803 states, provinces and regions | GeoNames | `@getpanorama/data/global/cities` |
| `bcb-ptax` | daily closing rates for 10 currencies over the last year | Central Bank of Brazil | `@getpanorama/data/economics/ptax` |
| `eurostat-nuts3-population` | population of 1,338 NUTS3 regions, 2025 | Eurostat | `@getpanorama/data/europe` |

These are dated snapshots, not live data: `getDataset(id)` says when each dataset was imported and what it does not cover. A lookup that finds nothing returns `undefined` or `[]`, and records are frozen (see the [API](docs/public-api.en.md)).

## Why you can trust it

- **Every dataset has an origin:** source, date read, licence, SHA-256 hash and limitations, on the [Data transparency](docs/data-trust.en.md) page, generated from the manifests. Nothing is edited by hand.
- **Published from public code:** every version is built by GitHub Actions from a tag, with [npm provenance](https://docs.npmjs.com/generating-provenance-statements) that `npm audit signatures` verifies.
- **Tested where you run it:** more than 120 tests on Node.js 22 and 24; CI installs the package and runs the same queries on Bun, Deno and a browser bundle.
- **Nothing leaves your machine:** no dependencies, no network calls, no telemetry.

## When another package fits better

- You need every town in the world: Panorama has places over 15,000 inhabitants and capitals.
- You need live exchange rates: PTAX here is a dated snapshot, refreshed at each release.
- You need detailed borders: outlines are 1:110m, made for world maps.
- You need CommonJS `require` or Node.js older than 22.12.

## Licences

The **code** is Apache-2.0. The **data** keeps each source's terms:

| Part | Licence |
|---|---|
| Panorama code | Apache-2.0 ([LICENSE](LICENSE)) |
| `global-countries` and `global-cities` | Natural Earth and IANA (public domain), GeoNames and Twemoji (CC BY 4.0), Unicode CLDR ([Unicode License v3](LICENSES/Unicode-3.0.txt)) |
| `bcb-ptax` | **ODbL 1.0, share-alike** ([text](LICENSES/ODbL-1.0.txt)): redistributed data stays under ODbL |
| `eurostat-nuts3-population` | Eurostat reuse policy, with attribution and a note of adaptation |

Read [DATA-LICENSES.md](DATA-LICENSES.md) before redistributing data. When redistributing the code, keep the [NOTICE](NOTICE); in research, cite with [CITATION.cff](CITATION.cff). Created and maintained by Thiago Soares. The name "Panorama" and the `getpanorama` mark are not licensed under Apache-2.0: forks must use another name.

## Join in

- **Wrong data or a missing source?** [Open a data issue](https://github.com/getpanorama/panorama/issues/new?template=data.md) with the official source.
- **Built something with Panorama?** Show it in [Show and tell](https://github.com/getpanorama/panorama/discussions/categories/show-and-tell).
- **Want to contribute code or docs?** See [Contributing](CONTRIBUTING.md) and the issues labelled [good first issue](https://github.com/getpanorama/panorama/labels/good%20first%20issue).
- **Curious about what comes next?** See the [roadmap](https://github.com/getpanorama/panorama/blob/main/ROADMAP.en.md).

Issues and pull requests are welcome in Portuguese or English, and every version thanks its contributors in the release notes.

## Documentation

[Get started](GETTING-STARTED.md) · [Recipes](docs/recipes.en.md) · [API](docs/public-api.en.md) · [Data transparency](docs/data-trust.en.md) · [CLI](docs/cli.md) · [Schemas](docs/data-schema.md) · [Sources and provenance](docs/data-sources.md) · [Architecture](docs/ARCHITECTURE.md) · [AI agents](docs/agents.md) · [Versions](docs/VERSIONING.md) · [Changes](CHANGELOG.md) · [Contributing](CONTRIBUTING.md) · [Code of conduct](https://github.com/getpanorama/panorama/blob/main/CODE_OF_CONDUCT.md) · [Governance](GOVERNANCE.md) · [Security](SECURITY.md)
