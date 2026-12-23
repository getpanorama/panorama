<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/getpanorama/panorama/main/docs/assets/panorama-mark-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="https://raw.githubusercontent.com/getpanorama/panorama/main/docs/assets/panorama-mark-light.svg">
  <img src="https://raw.githubusercontent.com/getpanorama/panorama/main/docs/assets/panorama-mark-light.svg" alt="Panorama" width="64">
</picture>

# Panorama

**Reference data you can cite: offline, typed and sourced.**

[![npm](https://img.shields.io/npm/v/@getpanorama/data?style=flat-square&labelColor=14171a&label=npm&color=ff5cb0)](https://www.npmjs.com/package/@getpanorama/data)
[![CI](https://img.shields.io/github/actions/workflow/status/getpanorama/panorama/ci.yml?branch=main&style=flat-square&labelColor=14171a&label=CI)](https://github.com/getpanorama/panorama/actions/workflows/ci.yml)
[![Dependencies: 0](https://img.shields.io/badge/dependencies-0-30363d?style=flat-square&labelColor=14171a)](https://www.npmjs.com/package/@getpanorama/data?activeTab=dependencies)
[![Code: Apache-2.0](https://img.shields.io/badge/code-Apache--2.0-30363d?style=flat-square&labelColor=14171a)](LICENSE)

</div>

Panorama is reference data for JavaScript and TypeScript: countries, states, cities, time zones and exchange rates. It works offline, and every dataset tells you its source, date, license and limitations.

Use it for the lists most apps end up needing, like a country picker, a state dropdown, a city lookup or an exchange rate, instead of scraping a site, copying a stale JSON file or calling an API.

**What's inside:** 252 countries and territories, with Portuguese names and time zones, 34,301 places around the world, the states and provinces of 228 countries, a year of PTAX exchange rates for 10 currencies and the population of 1,338 European regions.

## Install

```sh
npm install @getpanorama/data
```

Or `pnpm add @getpanorama/data`, `yarn add @getpanorama/data`, `bun add @getpanorama/data`.

Node.js 22.12 or later, ESM only, no dependencies. Types work from TypeScript 5.0 with `moduleResolution` set to `NodeNext` or `Bundler`. It also runs on Bun, on Deno and in the browser through a bundler.

## Quick example

Each dataset has its own import path, such as `@getpanorama/data/global/countries` (see the table below). The root, `@getpanorama/data`, holds only the catalog: `listDatasets` and `getDataset`.

```ts
import { getCountry } from "@getpanorama/data/global/countries";
import { loadCities } from "@getpanorama/data/global/cities/load";
import { getCurrencyQuotes } from "@getpanorama/data/economics/ptax";

const japan = getCountry("JP"); // name, capital, currencies, languages, time zones, flag
const [usd] = getCurrencyQuotes("USD"); // the latest PTAX closing rate
const cities = await loadCities("BR"); // Brazil only: places over 15,000 inhabitants, plus capitals

console.log(japan?.capital, usd?.rateSell, cities.length);
```

A lookup that finds nothing returns `undefined` or `[]`, and records are frozen.

For cities, use `global/cities/load`: `loadCities("BR")` loads one country only when you ask, and it is the right choice in the browser. `global/cities` loads every place at once (about 1.5 MB gzipped in a bundle) and returns them without `await`. Use it in scripts and servers that query many countries, or for administrative divisions (`getAdministrativeDivisions`).

No code? The CLI lists the datasets and writes any of them to CSV, offline:

```sh
npx @getpanorama/data datasets
npx @getpanorama/data export global-countries --format csv --output countries.csv
```

Ready-made spreadsheets are also attached to every [GitHub release](https://github.com/getpanorama/panorama/releases/latest), under **Assets**. From Python or another language, read the JSON files in `dist-public/datasets/`; there is a [Python example](docs/exemplos/python/README.md).

## Datasets

| ID | Content | Source | Import |
|---|---|---|---|
| `global-countries` | 252 countries and territories; outlines for 174 in `global/boundaries` | Natural Earth, GeoNames, Unicode CLDR, IANA, Twemoji | `@getpanorama/data/global/countries` |
| `global-cities` | 34,301 places and 3,803 states, provinces and regions | GeoNames | `@getpanorama/data/global/cities` |
| `bcb-ptax` | daily closing rates for 10 currencies over the last year | Central Bank of Brazil | `@getpanorama/data/economics/ptax` |
| `eurostat-nuts3-population` | population of 1,338 NUTS3 regions, 2025 | Eurostat | `@getpanorama/data/europe` |

These are dated snapshots, not live data. Each dataset records its source, import date, license, SHA-256 hash and limitations, and `getDataset(id)` returns them. Exchange rates are refreshed with each release, not in real time.

Install size is about 17 MB, but a bundle only carries the paths you import (minified and gzipped, measured with esbuild):

| Import | Size |
|---|---|
| `global/countries` | about 56 KB |
| `global/boundaries` | about 164 KB |
| `global/cities/load` | about 60 KB, plus one country per call |
| `global/cities` | about 1.5 MB |
| `economics/ptax` | about 48 KB |
| `europe` | about 92 KB |

Every version is built by GitHub Actions from a public tag, with [npm provenance](https://docs.npmjs.com/generating-provenance-statements) that `npm audit signatures` can verify. Nothing leaves your machine: no network calls, no telemetry.

## When another package fits better

- Country names in many languages: [i18n-iso-countries](https://www.npmjs.com/package/i18n-iso-countries). Panorama has English and Portuguese.
- Many more cities: [@countrystatecity/countries](https://www.npmjs.com/package/@countrystatecity/countries). Panorama has places over 15,000 inhabitants, plus capitals.
- Only countries and time zones, in a tiny package: [countries-and-timezones](https://www.npmjs.com/package/countries-and-timezones).
- Live exchange rates, or detailed borders: Panorama's rates are a dated snapshot and its outlines are 1:110m.
- CommonJS `require` or Node.js older than 22.12: Panorama is ESM-only and needs Node.js 22.12 or later.

## Documentation

- [API reference](docs/public-api.md): every import path and function.
- [Recipes](docs/recipes.md): short answers to common tasks, such as a country dropdown or a price conversion.
- [CLI](docs/cli.md): list, inspect and export datasets from the terminal.
- [Data transparency](docs/data-trust.md): source, license, hash and limitations of each dataset.
- [Data licenses](DATA-LICENSES.md): what to do before you redistribute the data.

For AI assistants and other tools, [llms.txt](llms.txt) summarizes the package in plain text.

## Contributing

Found wrong data or a missing source? [Open a data issue](https://github.com/getpanorama/panorama/issues/new?template=wrong-record.yml) with a link to the official source. For code and docs, read [CONTRIBUTING.md](CONTRIBUTING.md) or pick a [good first issue](https://github.com/getpanorama/panorama/labels/good%20first%20issue). Built something with Panorama? Share it in [Show and tell](https://github.com/getpanorama/panorama/discussions/categories/show-and-tell).

## License

The code is Apache-2.0 ([LICENSE](LICENSE)). The data keeps each source's terms:

| Part | License |
|---|---|
| `global-countries` and `global-cities` | Natural Earth and IANA (public domain), GeoNames and Twemoji (CC BY 4.0), Unicode CLDR ([Unicode License v3](LICENSES/Unicode-3.0.txt)) |
| `bcb-ptax` | **ODbL 1.0, share-alike** ([text](LICENSES/ODbL-1.0.txt)): redistributed data stays under ODbL |
| `eurostat-nuts3-population` | Eurostat reuse policy, with attribution and a note of adaptation |

Read [DATA-LICENSES.md](DATA-LICENSES.md) before redistributing data. Keep the [NOTICE](NOTICE) when you redistribute the code, and cite Panorama with [CITATION.cff](CITATION.cff). Created and maintained by Thiago Soares. The name "Panorama" and the `getpanorama` mark are not licensed under Apache-2.0, so forks must use another name.
