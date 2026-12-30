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

Countries, states, cities and exchange rates for JavaScript and TypeScript. Offline, typed, and every dataset with its source, date and license.

```sh
npm install @getpanorama/data
```

```js
import { getCountry } from "@getpanorama/data/global/countries";
import { loadCities } from "@getpanorama/data/global/cities/load";
import { getCurrencyQuotes } from "@getpanorama/data/economics/ptax";
import { getCountryName } from "@getpanorama/data/global/names";

const japan = getCountry("JP");
const [usd] = getCurrencyQuotes("USD");
const cities = await loadCities("BR");
const nihon = await getCountryName("JP", "ja");

console.log(japan?.capital, usd?.rateSell, cities.length, nihon);
// Tokyo 5.68 (the latest rate in the snapshot) 5888 日本
```

ES modules with top-level `await`: save as `index.mjs`. Records come frozen; sort a copy.

## What's inside

| Data | Import from |
|---|---|
| 250 countries and territories | `global/countries` |
| Names in 104 languages | `global/names` |
| Capitals, population, neighbors | `global/facts` |
| Week, clock, units, UN regions | `global/conventions` |
| 172,581 places, 3,803 states | `global/cities/load` |
| PTAX rates, 10 currencies | `economics/ptax` |
| Brazilian area codes (DDD) | `brazil/area-codes` |
| Brazilian biomes | `brazil/biomes` |
| 1,338 European regions | `europe` |
| A week of Wikipedia trends | `trends` |

Dated snapshots, not live data. Zero dependencies, no network calls, published with [npm provenance](https://docs.npmjs.com/generating-provenance-statements). Sources and licenses: [data transparency](docs/data-trust.md).

## Without writing code

- **Browse:** [look up any country or Brazilian state](https://getpanorama.github.io/explore/)
- **AI assistants:** `npx -y @getpanorama/data mcp` ([setup](docs/cli.md#use-with-ai-assistants-mcp))
- **Command line:** `npx @getpanorama/data country Brasil` ([CLI](docs/cli.md))
- **Spreadsheets:** [CSV files in Portuguese](https://getpanorama.github.io/docs/start/sheets/)

## Docs

[getpanorama.github.io](https://getpanorama.github.io) · [API](docs/public-api.md) · [Recipes](docs/recipes.md) · [Licenses](DATA-LICENSES.md) · [llms.txt](llms.txt)

## Contributing

Wrong value? [Open a data issue](https://github.com/getpanorama/panorama/issues/new?template=wrong-record.yml) with the official source. Code and docs: [CONTRIBUTING.md](CONTRIBUTING.md).

## License

Code: Apache-2.0. Data keeps each source's terms; `bcb-ptax` is ODbL 1.0, share-alike ([details](DATA-LICENSES.md)). Created and maintained by Thiago Soares; forks must use another name.
