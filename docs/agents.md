# Panorama for AI agents

Panorama is local snapshots of public data, each with its source, date and license. No HTTP endpoints, no real-time data. Agents can use the local MCP server (`npx -y @getpanorama/data mcp`, [setup](cli.md#use-with-ai-assistants-mcp)) or call the functions directly.

## How to query

Import paths and fields: [llms.txt](../llms.txt). Full contracts: [API reference](public-api.md). Without code: the [CLI](cli.md) or the spreadsheets on each GitHub Release. A country, a state and its places:

```ts
import { getCountry } from "@getpanorama/data/global/countries";
import { getAdministrativeDivision } from "@getpanorama/data/global/divisions";
import { loadCities } from "@getpanorama/data/global/cities/load";

const country = getCountry("BR", { locale: "pt-BR" }); // codes only; for a name use searchCountries
const state = getAdministrativeDivision("SP", "BR");
const cities = (await loadCities("BR")).filter((place) => place.administrativeCodes.level1 === state?.admin1Code);
console.log(country?.name, state?.name, cities.length);
```

Records and arrays come frozen: copy before sorting (`[...cities].sort(…)`).

## Rules for reliable answers

1. Give the source, reference period and limitations with the result.
2. Don't present a snapshot as real-time data.
3. A missing field is not zero. Relate records by ID, never by similar names.
4. The Eurostat subset only has NUTS 3 population for 2025: it is not a time series, a map, or global coverage.
5. Don't invent values or redistribution permissions; check [DATA-LICENSES.md](../DATA-LICENSES.md).
