# Panorama for AI agents

Panorama provides local snapshots of public data, with sources, reference dates and conditions of use. It is not a hosted service: it has no HTTP endpoints and no real-time data. It includes a local MCP server (`npx -y @getpanorama/data mcp`, see the [CLI](cli.md#use-with-ai-assistants-mcp)); otherwise the application that integrates the agent decides which functions to expose as tools.

## How to query

The datasets, their import paths and record fields are listed in [llms.txt](../llms.txt); full contracts are in the [API reference](public-api.md). Without code, use the [CLI](cli.md) or the spreadsheets attached to each GitHub Release. A country, one of its states and that state's places:

```ts
import { getCountry } from "@getpanorama/data/global/countries";
import { getAdministrativeDivision } from "@getpanorama/data/global/divisions";
import { loadCities } from "@getpanorama/data/global/cities/load";

const country = getCountry("BR", { locale: "pt-BR" }); // codes only; for a name use searchCountries
const state = getAdministrativeDivision("SP", "BR");
const cities = (await loadCities("BR")).filter((place) => place.administrativeCodes.level1 === state?.admin1Code);
console.log(country?.name, state?.name, cities.length);
```

Records and arrays come frozen: copy before sorting (`[...cities].sort(...)`).

## Rules for reliable answers

1. Return the result together with the source, the reference period and the limitations from the manifest.
2. Don't present a snapshot as real-time data.
3. A missing field is not zero. Relate records by ID, never by similar names.
4. The Eurostat subset only has NUTS 3 population for 2025: it is not a time series, a map, or global coverage.
5. Don't invent values or redistribution permissions; check [DATA-LICENSES.md](../DATA-LICENSES.md).
