# Panorama

[Português](README.md) · **English**

[![npm](https://img.shields.io/npm/v/@getpanorama/data)](https://www.npmjs.com/package/@getpanorama/data) [![CI](https://github.com/getpanorama/panorama/actions/workflows/ci.yml/badge.svg)](https://github.com/getpanorama/panorama/actions/workflows/ci.yml) [![License: Apache-2.0](https://img.shields.io/badge/code-Apache--2.0-blue)](LICENSE)

Public data, ready to use, straight from your project.

Panorama gathers official sources (GeoNames, Natural Earth, Unicode CLDR, IANA, Brazil's Central Bank, Eurostat) into consistent, versioned, typed files. Every dataset carries its source, licence, period, hash and limitations. Everything runs offline: no server, no API key, no network call.

**What's inside:** 252 countries and territories, with Portuguese names and time zones, 34,301 places around the world, the states and provinces of 228 countries, a year of PTAX exchange rates for 10 currencies and the population of 1,338 European regions.

It is a TypeScript library, a command line and open files (JSON, CSV and JSON Schema). It is not a hosted service or a dashboard.

## Who it is for

- **People who don't code, journalists and students:** download the spreadsheets from the [latest release](https://github.com/getpanorama/panorama/releases/latest), nothing to install.
- **Developers:** install the package and query with types, without network. See below and the [API](docs/public-api.en.md).
- **Researchers and analysts:** every dataset carries its source, period, hash and limitations. See [Sources and provenance](docs/data-sources.md).
- **AI agents:** see [AI agents](docs/agents.md).

## Install

```sh
npm install @getpanorama/data
```

Requires Node.js 22.12 or later. The package is ESM only and has no dependencies. Types work from TypeScript 5.0, with `"moduleResolution": "NodeNext"` or `"Bundler"`. It also runs on Bun and Deno, and in the browser through a bundler: CI installs the package and runs the same queries on Bun 1.x, Deno 2.x and a browser bundle. The data is part of the bundle, so import only the subpaths you need: `global/countries` is 57 KB gzipped; boundaries live in `global/boundaries`; and `loadCities("BR")`, from `global/cities/load`, loads one country's cities only when you ask.

## First use

```ts
import { getCountry, searchCountries } from "@getpanorama/data/global/countries";
import { getAdministrativeDivisions } from "@getpanorama/data/global/cities";
import { getCurrencyQuotes } from "@getpanorama/data/economics/ptax";

const japan = getCountry("JP");
const [germany] = searchCountries("germany");
const states = getAdministrativeDivisions("US");
const [usd] = getCurrencyQuotes("USD"); // the latest closing rate in Brazilian reais

console.log(japan?.timeZones, germany?.codes.iso3, states.length, usd?.rateSell);
```

Without writing code, from the terminal:

```sh
npx @getpanorama/data datasets
npx @getpanorama/data export global-countries --format csv --output countries.csv
```

## Datasets

| ID | Contents | Source | Import |
|---|---|---|---|
| `global-countries` | 252 countries and territories | Natural Earth, GeoNames, Unicode CLDR, IANA, Twemoji | `@getpanorama/data/global/countries` |
| `global-cities` | 34,301 populated places and 3,803 states, provinces and regions | GeoNames `cities15000` and `admin1CodesASCII` | `@getpanorama/data/global/cities` |
| `bcb-ptax` | daily closing rates of 10 currencies over the last year | Central Bank of Brazil | `@getpanorama/data/economics/ptax` |
| `eurostat-nuts3-population` | 1,338 NUTS3 regions, 2025 | Eurostat | `@getpanorama/data/europe` |

These are snapshots of a date, not real-time data. `getDataset(id)` tells when each dataset was imported and what its limits are.

The main entry, `@getpanorama/data`, only has the catalogue (`listDatasets`, `getDataset` and `getSchemaCatalog`) and loads no records. The `/all` subpath gathers every domain.

## Why you can trust it

- **Published from public code:** every version is built by GitHub Actions from a public tag, with [npm provenance](https://docs.npmjs.com/generating-provenance-statements): the npm page shows the commit and the workflow that produced it, and `npm audit signatures` verifies it.
- **Checked before every release:** more than 240 automated tests, on Node.js 22 and 24, Bun, Deno and a browser bundle; the installed package must match the integrity recorded for the release.
- **Data you can trace:** each dataset records its source, the date it was read, a SHA-256 hash and what it does not cover. Nothing is edited by hand.
- **Licences reviewed source by source**, before a dataset enters the package. See [DATA-LICENSES.md](DATA-LICENSES.md).
- **No dependencies and no network:** installing Panorama adds no other package, and no query leaves your machine.
- **Transparency:** the [Data transparency](docs/data-trust.en.md) page, generated from the manifests, shows each dataset's source, licence, date, counts, hash and limitations, with a snippet to recompute the hash yourself.
- **Predictable versions:** changes are described in the [changelog](CHANGELOG.md), with what to change when something breaks. See [Versions](docs/VERSIONING.md).

## When another package fits better

- You need every town in the world: Panorama has GeoNames `cities15000`, places over 15,000 inhabitants and capitals.
- You need live exchange rates: PTAX here is a dated snapshot, refreshed at each release.
- You need detailed borders: boundaries are Natural Earth 1:110m, made for world maps, not for zooming into a city.
- You need CommonJS `require` or Node.js older than 22.12.

## How the package responds

- An unknown value (a country or currency that does not exist) returns `undefined` or an empty list.
- A missing argument or one of the wrong type throws `TypeError`.
- An optional filter set to `undefined` means "no filter". If you pass `country?.id`, check first that the country exists, or the query returns everything.
- Records are immutable. To edit, work on a copy made with `structuredClone`.

## Licences

The **code** is Apache-2.0 ([LICENSE](LICENSE)). The **data** is not: each source keeps its own terms and attribution, detailed in [DATA-LICENSES.md](DATA-LICENSES.md).

| Part | Licence |
|---|---|
| Panorama code | Apache-2.0 |
| `global-countries` and `global-cities` | Natural Earth (public domain), GeoNames and Twemoji (CC BY 4.0), Portuguese names from Unicode CLDR (Unicode License v3, notice in [LICENSES/Unicode-3.0.txt](LICENSES/Unicode-3.0.txt)), IANA time zones (public domain) |
| `bcb-ptax` (Central Bank of Brazil) | **ODbL 1.0, share-alike**: the PTAX files and the derived CSV, if redistributed, stay under ODbL. The text is in [LICENSES/ODbL-1.0.txt](LICENSES/ODbL-1.0.txt). It does not apply to the code. |
| `eurostat-nuts3-population` | Eurostat reuse policy, with attribution and notice of adaptation |

Read [DATA-LICENSES.md](DATA-LICENSES.md) before redistributing any data.

## Join in

Panorama is built in the open, and every kind of help counts, with or without code:

- **Found wrong data?** [Open a data issue](https://github.com/getpanorama/panorama/issues/new?template=data.md) with the official source that confirms it.
- **Missing a dataset?** Propose a source in the same form, with its terms of use.
- **Built something with Panorama?** Tell us in [Show and tell](https://github.com/getpanorama/panorama/discussions/categories/show-and-tell), in the Discussions. It helps others find the project.
- **Want to write code or documentation?** See [Contributing](CONTRIBUTING.md). Issues marked [good first issue](https://github.com/getpanorama/panorama/labels/good%20first%20issue) are a good start.
- **Liked it?** A star on [GitHub](https://github.com/getpanorama/panorama) helps more people find it.

- **Curious about what comes next?** The [roadmap](https://github.com/getpanorama/panorama/blob/main/ROADMAP.en.md) shows the plan and how a new dataset is evaluated.

Issues and pull requests are welcome in Portuguese or English. Every version thanks its contributors in the release notes.

## Credits and citation

Panorama was created and is maintained by Thiago Soares.

- **In an app, site or product:** Apache-2.0 requires anyone who redistributes Panorama, or a work derived from it, to keep the [NOTICE](NOTICE). Suggested credit: *"Uses Panorama, by Thiago Soares (github.com/getpanorama/panorama), under Apache-2.0."*
- **In papers, reports and research:** cite with [CITATION.cff](CITATION.cff). On GitHub, use the *Cite this repository* button.
- **Data:** crediting Panorama does not replace crediting each source. See [DATA-LICENSES.md](DATA-LICENSES.md).

The name "Panorama" and the `getpanorama` mark are not licensed under Apache-2.0 (section 6). Forks and derivatives must use another name and may not suggest endorsement by the author.

## Documentation

The getting started guide, the API reference and the data transparency page are in English; the other documents are in Portuguese for now, and translations are welcome.

[Get started](GETTING-STARTED.md) · [API](docs/public-api.en.md) · [Data transparency](docs/data-trust.en.md) · [CLI](docs/cli.md) · [Schemas](docs/data-schema.md) · [Sources and provenance](docs/data-sources.md) · [Architecture](docs/ARCHITECTURE.md) · [AI agents](docs/agents.md) · [Versions](docs/VERSIONING.md) · [Changes](CHANGELOG.md) · [Contributing](CONTRIBUTING.md) · [Code of conduct](https://github.com/getpanorama/panorama/blob/main/CODE_OF_CONDUCT.md) · [Governance](GOVERNANCE.md) · [Security](SECURITY.md)
