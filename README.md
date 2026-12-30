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

Countries, states, cities, time zones and exchange rates for JavaScript and TypeScript, offline. Every dataset ships in the package with its source, date and license: no API, no scraping, and every snapshot dated.

```sh
npm install @getpanorama/data
```

Each dataset has its own import path; the bare `@getpanorama/data` import only lists the datasets (`listDatasets`), it holds no records. The example uses ES modules and top-level `await`: save it as `index.mjs` (`.mts` for TypeScript), or run `npm pkg set type=module` once.

```js
// index.mjs
import { getCountry } from "@getpanorama/data/global/countries";
import { loadCities } from "@getpanorama/data/global/cities/load";
import { getCurrencyQuotes } from "@getpanorama/data/economics/ptax";
import { getCountryName } from "@getpanorama/data/global/names";

// Name, capital, currencies, languages, time zones, flag
const japan = getCountry("JP");
// Latest PTAX closing in this snapshot (usd.referenceDate)
const [usd] = getCurrencyQuotes("USD");
// Brazil only, loaded when you ask
const cities = await loadCities("BR");
// "日本", in any of 104 languages
const nihon = await getCountryName("JP", "ja");

console.log(japan?.capital, usd?.rateSell, cities.length, nihon);
// Tokyo 5.6797 5888 日本
```

Records and lists come frozen: to sort, sort a copy (`[...list].sort(…)`).

## What's inside

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/getpanorama/panorama/main/docs/assets/inside-dark.svg">
  <img src="https://raw.githubusercontent.com/getpanorama/panorama/main/docs/assets/inside-light.svg" alt="250 countries and territories, names in 104 languages, 172,388 places, 3,803 states and provinces, PTAX rates for 10 currencies, 67 Brazilian area codes, 6 Brazilian biomes, 1,338 European regions" width="100%">
</picture>

**Countries** (`global-countries`): 250 countries and territories with codes, capitals, currencies, flags, outlines, population and names in 104 languages.
`global/countries` · `global/facts` · `global/names` — Natural Earth, GeoNames, CLDR, IANA, Wikidata

**Places, states and provinces** (`global-cities`): 172,388 places and 3,803 states and provinces, with capitals, neighbors, coast, area and population.
`global/cities/load` · `global/divisions/load` · `global/facts` — GeoNames, Wikidata, Natural Earth

**Exchange rates** (`bcb-ptax`): official daily rates (PTAX) for 10 currencies over the last year.
`economics/ptax` — Central Bank of Brazil

**Brazilian area codes** (`br-area-codes`): the 67 area codes (DDD) and their states.
`brazil/area-codes` — Anatel

**Brazilian biomes** (`br-biomes`): the six biomes and the states each one lies in.
`brazil/biomes` — compiled by hand from the official map

**European regions** (`eurostat-nuts3-population`): population of 1,338 European regions (NUTS 3).
`europe` — Eurostat

**Trends** (`weekly-trends`): one week's most read Wikipedia articles and news coverage by country (the week in `weeklyTrendsManifest.referencePeriod`).
`trends` — Wikimedia, GDELT

Everything links by ID: a country's `id` is the `countryId` of every other record, a place reaches its state through `administrativeCodes.level1`, and the Brazilian datasets use each state's `divisionCode`.

Dated snapshots, not live data. Node.js 18.20+ with `import`, `require()` on 20.19+ (20.x) or 22.12+, zero dependencies. About 38 KB gzipped for countries in a bundle (each import costs its own size: see [Bundle size](docs/public-api.md#bundle-size)); cities load one country at a time, and names one language at a time (a few KB each). No network calls, no telemetry, and every version is built on GitHub Actions and published with [npm provenance](https://docs.npmjs.com/generating-provenance-statements), a signed record of where the package was built.

## Without writing code

**AI assistants:** `npx -y @getpanorama/data mcp` gives Claude, Cursor and other MCP clients these datasets as tools, with sources ([setup](docs/cli.md#use-with-ai-assistants-mcp)).

**Spreadsheets:** [download them](https://getpanorama.github.io/docs/start/sheets/) for Excel and Google Sheets, in Portuguese, with a guide to opening them.

**Command line:** `npx @getpanorama/data export global-countries --output countries.json` writes any dataset with its provenance, offline, and `npx @getpanorama/data country Brasil` looks one up ([CLI](docs/cli.md)).

## Docs

**[getpanorama.github.io](https://getpanorama.github.io)**: guides, every dataset, search.

[API](docs/public-api.md) · [Recipes](docs/recipes.md) · [CLI](docs/cli.md) · [Data transparency](docs/data-trust.md) · [Data licenses](DATA-LICENSES.md) · [Spreadsheets](https://getpanorama.github.io/docs/start/sheets/) · [Python](docs/examples/python/README.md) · [llms.txt](llms.txt)

Need far more cities or live rates? [Another package may fit better](docs/public-api.md#when-another-package-fits-better).

## Contributing

Spotted a wrong value? [Open a data issue](https://github.com/getpanorama/panorama/issues/new?template=wrong-record.yml) with a link to the official source. For code and docs, see [CONTRIBUTING.md](CONTRIBUTING.md) or a [good first issue](https://github.com/getpanorama/panorama/labels/good%20first%20issue).

## License

Code: Apache-2.0. Data keeps each source's terms; `bcb-ptax` is **ODbL 1.0, share-alike**. Read [DATA-LICENSES.md](DATA-LICENSES.md) before redistributing data, keep the [NOTICE](NOTICE) with the code, and cite with [CITATION.cff](CITATION.cff). Created and maintained by Thiago Soares. The name "Panorama" is not licensed under Apache-2.0, so forks must use another name.
