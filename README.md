<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/getpanorama/panorama/main/docs/assets/panorama-mark-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="https://raw.githubusercontent.com/getpanorama/panorama/main/docs/assets/panorama-mark-light.svg">
  <img src="https://raw.githubusercontent.com/getpanorama/panorama/main/docs/assets/panorama-mark-light.svg" alt="Panorama" width="64">
</picture>

# Panorama

**The world fits.**

Reference data you can cite: offline, typed and sourced.

[![npm](https://img.shields.io/npm/v/@getpanorama/data?style=flat-square&labelColor=14171a&label=npm&color=df2a87)](https://www.npmjs.com/package/@getpanorama/data)
[![CI](https://img.shields.io/github/actions/workflow/status/getpanorama/panorama/ci.yml?branch=main&style=flat-square&labelColor=14171a&label=CI)](https://github.com/getpanorama/panorama/actions/workflows/ci.yml)
[![Dependencies: 0](https://img.shields.io/badge/dependencies-0-30363d?style=flat-square&labelColor=14171a)](https://www.npmjs.com/package/@getpanorama/data?activeTab=dependencies)
[![Code: Apache-2.0](https://img.shields.io/badge/code-Apache--2.0-30363d?style=flat-square&labelColor=14171a)](LICENSE)

</div>

Countries, states, cities, time zones and exchange rates for JavaScript and TypeScript. No API, no scraping, no stale JSON: every dataset ships in the package with its source, date and license.

**What's inside:** at the core, 250 countries and territories and 172,388 places around the world, with states and provinces, names in 104 languages, flags and time zones. On top of the core, Brazil: a year of PTAX exchange rates for 10 currencies and the 67 area codes. Two extras sit outside the core: the population of 1,338 European regions, and what the world read and what the news covered last week.

```sh
npm install @getpanorama/data
```

Each dataset has its own import path; the root `@getpanorama/data` only lists the datasets. Save the example as `index.mjs` (`.mts` for TypeScript), or run `npm pkg set type=module` once: it uses ES modules and top-level `await`.

```ts
// index.mjs
import { getCountry } from "@getpanorama/data/global/countries";
import { loadCities } from "@getpanorama/data/global/cities/load";
import { getCurrencyQuotes } from "@getpanorama/data/economics/ptax";
import { getCountryName } from "@getpanorama/data/global/names";

const japan = getCountry("JP"); // name, capital, currencies, languages, time zones, flag
const [usd] = getCurrencyQuotes("USD"); // the latest PTAX closing rate
const cities = await loadCities("BR"); // Brazil only, loaded when you ask
const nihon = await getCountryName("JP", "ja"); // "日本", in any of 104 languages

console.log(japan?.capital, usd?.rateSell, cities.length, nihon);
```

Returned records and lists are frozen: to sort, sort a copy (`[...list].sort(…)`).

Using an AI assistant? `npx @getpanorama/data mcp` gives it these datasets as tools, with sources ([setup](docs/cli.md#use-with-ai-assistants-mcp)).

No code? Download the [spreadsheets](https://github.com/getpanorama/panorama/releases/latest) (in Portuguese, ready for Excel and Google Sheets; [how to open them](https://getpanorama.github.io/docs/start/sheets/)), or export any dataset from the terminal, offline:

```sh
npx @getpanorama/data export global-countries --format csv --output countries.csv
```

## Datasets

Panorama is the stable facts about the world that software needs: the things a form, a map, a phone field or an AI answer depends on, and that change in years, not hours. Everything else is measured against that.

**Core: the world.** Reference data that every other dataset links to, by country code or division code.

| ID | Content | Source | Import |
|---|---|---|---|
| `global-countries` | 250 countries and territories, with outlines for 175 (small islands and city-states have none at this scale); country, currency and language names in 104 languages | Natural Earth, GeoNames, Unicode CLDR, IANA | `global/countries`, `global/names` |
| `global-cities` | 172,388 places and 3,803 states and provinces | GeoNames | `global/cities/load`, `global/divisions` |

**Brazil.** Done with extra care, and linked to the core: area codes by state, rates by currency.

| ID | Content | Source | Import |
|---|---|---|---|
| `bcb-ptax` | daily closing rates, 10 currencies, last year | Central Bank of Brazil | `economics/ptax` |
| `br-area-codes` | Brazil's 67 area codes (DDD) and the states each one covers | Anatel | `brazil/area-codes` |

**Extras.** Useful, but not reference data: they do not link to the core states, or they change every week. They stay as they are, and new datasets like them are not planned.

| ID | Content | Source | Import |
|---|---|---|---|
| `eurostat-nuts3-population` | population of 1,338 European regions | Eurostat | `europe` |
| `weekly-trends` | last week's most read Wikipedia articles (30 languages, by country) and news attention by country | Wikimedia, GDELT | `trends` |

Dated snapshots, not live data. Node.js 18.20+ with `import`, `require()` on 20.19+ (20.x) or 22.12+, zero dependencies. About 75 KB gzipped for countries in a bundle; cities load one country at a time, and names one language at a time (about 2 KB each). No network calls, no telemetry, and every version is published with [npm provenance](https://docs.npmjs.com/generating-provenance-statements).

## Docs

**[getpanorama.github.io](https://getpanorama.github.io)**: guides, every dataset, search.

[API](docs/public-api.md) · [Recipes](docs/recipes.md) · [CLI](docs/cli.md) · [Data transparency](docs/data-trust.md) · [Data licenses](DATA-LICENSES.md) · [Spreadsheets](https://github.com/getpanorama/panorama/releases/latest) · [Python](docs/examples/python/README.md) · [llms.txt](llms.txt)

Need far more cities or live rates? [Another package may fit better](docs/public-api.md#when-another-package-fits-better).

## Contributing

Spotted a wrong value? [Open a data issue](https://github.com/getpanorama/panorama/issues/new?template=wrong-record.yml) with a link to the official source. For code and docs, see [CONTRIBUTING.md](CONTRIBUTING.md) or a [good first issue](https://github.com/getpanorama/panorama/labels/good%20first%20issue).

## License

Code: Apache-2.0. Data keeps each source's terms; `bcb-ptax` is **ODbL 1.0, share-alike**. Read [DATA-LICENSES.md](DATA-LICENSES.md) before redistributing data, keep the [NOTICE](NOTICE) with the code, and cite with [CITATION.cff](CITATION.cff). Created and maintained by Thiago Soares. The name "Panorama" is not licensed under Apache-2.0, so forks must use another name.
