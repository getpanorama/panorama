# Panorama CLI

The `@getpanorama/data` package includes a command line tool (`panorama`; without installing, `npx @getpanorama/data`). It lists and exports datasets and runs the MCP server; to look up one record, use the library or the MCP tools. It works only on the snapshots in the package. It calls no provider, updates no file, fills in no missing values, and deploys nothing.

## Use with AI assistants (MCP)

`panorama mcp` runs a [Model Context Protocol](https://modelcontextprotocol.io) server on stdio, so an AI assistant can answer with Panorama's data instead of guessing. It needs no API key and makes no network calls, and every answer carries the dataset version, import date and the attribution to keep when you publish.

Claude Code:

```sh
claude mcp add panorama -- npx -y @getpanorama/data mcp
```

Claude Desktop, Cursor, VS Code and other clients take the same command in their MCP settings:

```json
{ "mcpServers": { "panorama": { "command": "npx", "args": ["-y", "@getpanorama/data", "mcp"] } } }
```

On native Windows, `npx` is `npx.cmd`, so wrap it with `cmd /c`: `claude mcp add panorama -- cmd /c npx -y @getpanorama/data mcp`, or in the settings file:

```json
{ "mcpServers": { "panorama": { "command": "cmd", "args": ["/c", "npx", "-y", "@getpanorama/data", "mcp"] } } }
```

Tools, all read-only:

| Tool | Answers |
|---|---|
| `get_country` | facts about one country: codes, capital, currencies, languages, calling codes, postal code format, time zones, neighbors (code and name), population with its year, and its name in another language |
| `search_countries` | countries by part of their name, in English or Portuguese |
| `list_countries` | countries with their capitals, filtered by codes, continent, currency, language or calling code ("which countries use the euro?"); 50 at a time, `offset` for more |
| `translate_names` | country, currency or language names in 104 languages |
| `get_states` | states and provinces with ISO 3166-2 codes, capital, neighbors, coast, area, population, and the biomes of Brazil's states; 60 at a time, `offset` for more |
| `find_places` | cities and towns of a country, by name, state or minimum population, with population, coordinates and IANA time zone |
| `get_exchange_rates` | PTAX rates in reais: the latest closing, or a date range with the date, buy and sell rates of each day and their mean, minimum, maximum, first and last |
| `get_trends` | last week's most read Wikipedia articles, by language or by country, and how much the news covered each country, each with the four weeks before; `sort: "baselineRatio"` puts what stands out first |
| `get_area_codes` | Brazilian area codes (DDD): the states a code covers, or the codes of a state (by abbreviation or name) |
| `get_region_population` | population of European NUTS 3 regions (Eurostat), by code, name or country |
| `list_sources` | datasets, sources, licenses and versions; with `dataset`, the license links, attribution texts and limitations of one |

Ask, for example: "Which cities in São Paulo state have over a million people?", "What did Brazil read on Wikipedia last week, and how much was it in the news?" or "How did the dollar move in reais in January?".

Each answer is one JSON text with `data`, an optional `note`, and `attribution`: per dataset, its version, import date and a `cite` line to keep when you publish the data. Fields with no value are left out rather than sent as `null`. Names that stand for part of a country ("England", "Scotland") resolve to the whole country, with a note.

Known limitations of the answers, which come from the sources:

- `get_trends`: `views` is the source's total for the week and can differ slightly from the last value of `weeklyViews`, which is summed from daily lists.
- `find_places`: GeoNames gives no municipality for a few places, the city of São Paulo among them, so `municipality` is left out there.
- `get_exchange_rates`: `observationAt` is the bulletin time as the Central Bank publishes it, in Brasília local time with no offset; use `referenceDate` for the day.
- `get_region_population`: Eurostat names regions in the national language ("Lisboa", "München"); an English name finds nothing.

## Find datasets

```sh
panorama datasets
panorama datasets --json
panorama datasets global-countries
```

The list shows each dataset's ID, name, record count and review status. `panorama datasets <id>` adds the version, sources and limitations; with `--json` it returns the source, hash, import date, period and limitations.

## Export a dataset

For Excel, LibreOffice or Google Sheets, download the spreadsheets attached to each GitHub Release instead: they are in Portuguese, with semicolons and decimal commas, and include the exchange rate history. The CLI writes CSV for programs: English column names, commas, decimal points.

```sh
panorama export global-countries --format csv --output countries.csv
panorama export global-cities --format json --output places.json
panorama export bcb-ptax --format csv
```

Without `--format`, the output is JSON, or CSV when `--output` ends in `.csv`. `--output` writes the records to the given path and also creates a `<file>.meta.json` sidecar. The sidecar has the original manifest, the snapshot's version and hash, the SHA-256 of the exported file, the period, sources and attributions, the rights review, limitations, schema, keys, format and count. Without `--output`, the records go to stdout; at a terminal the CLI prints a one-line provenance summary to stderr, and when stderr is redirected or piped it writes the full JSON provenance object there instead. Both files are written under temporary names and renamed at the end, so a failed export changes nothing; an existing file is replaced, with a note on stderr. On Windows PowerShell, use `--output` rather than `>`, which re-encodes the text.

CSV is UTF-8, comma-separated, with a header and CRLF line endings, and flat: nested fields become their own columns (`codes.iso2`, `names.cldrPortuguese`, `administrativeCodes.level1`), arrays of simple values are joined with `|` (`timeZones`), and a list of small records becomes parallel columns joined with `|` (`currencies.code`, `currencies.name`). Nulls and missing fields are empty cells. The sidecar lists the columns, and `jsonColumns` names any column that still had to hold JSON (none in the current datasets). The CSV has no byte-order mark and keeps values exactly as in the JSON, so calling codes (`+55`, `+1-684`) and postal formats (`@@ ##`) start with `+` or `@`. A spreadsheet app may read those as numbers or formulas: to open data in Excel or Google Sheets, use the spreadsheets attached to each GitHub Release instead. They use `;`, Portuguese column names, a byte-order mark and calling codes without the plus, for spreadsheet apps in Portuguese locales. In this CSV, a `title` that starts with `=`, `+`, `-`, `@`, a tab or a carriage return gets a leading `'`, so a Wikipedia title anyone can edit never runs as a formula.

Available IDs:

- `global-countries`
- `global-cities`
- `bcb-ptax` (the latest rate for each currency; the last year of history is in the `cotacoes-ptax-historico.csv` spreadsheet, on each version's GitHub Release page)
- `eurostat-nuts3-population`
- `weekly-trends`
- `br-area-codes`
- `br-biomes` (Brazilian states and the biomes each one lies in)

## Use in automation

`panorama datasets --json` gives objects with provenance and limitations. `panorama --version` prints only the package version.

| Code | Meaning |
|---|---|
| `0` | Done |
| `1` | Read, write or integrity failure |
| `2` | Invalid usage: command, ID, format, unknown or repeated option, missing value or extra argument |

Errors go to stderr; on invalid usage, nothing is written to stdout or to disk. Options take a space or an equals sign (`--format csv` or `--format=csv`); format names and dataset IDs ignore case. To write to a file whose name starts with `-`, use `./-name`. `--format` wins over the extension of `--output`; if they differ, the CLI writes the requested format and warns on stderr.

`panorama datasets` loads only the manifests and the lightweight catalog. `panorama export <id>` imports only the requested domain's file, when needed. Exporting `global-cities` or `eurostat-nuts3-population` also loads `global-countries`, which the API needs for territorial relations, but loads no other record snapshot.

To filter by country, currency code or NUTS region, use the TypeScript subpaths documented in [the API reference](public-api.md). The CLI does not replicate every API filter.
