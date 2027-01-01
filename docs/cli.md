# Panorama CLI

`panorama` comes with `@getpanorama/data`. Without installing, type `npx @getpanorama/data` instead. It answers from the data inside the package: no network, no API key, nothing updated or filled in.

## Look things up

```sh
panorama country Brasil
panorama states AR
panorama places BR rio --state RJ --limit 5
panorama ddd 61
panorama rate USD --from 2026-12-01 --to 2026-12-31
```

- `country <name|code>`: key facts about a country or territory. An ISO code (`BR`, `BRA`, `76`) or a name in English or Portuguese (`Brazil`, `Brasil`, `UK`).
- `states <country>`: states, provinces or regions, with ISO 3166-2 codes and capitals (and biomes for Brazil).
- `places <country> [query] [--state X] [--limit N]`: cities and towns over 1,000 inhabitants, largest first, with population, time zone and coordinates. `query` keeps names that contain it. `--state` takes `BR-SP`, `SP` or a name. Names are GeoNames English names ("Munich", "Rome"); the capital also answers to its Portuguese, Spanish, French, German or Italian name ("Roma"). `--limit` is 1 to 200, default 20.
- `ddd <code|phone|state|city>`: Brazilian area codes. A code (`61`) or phone number (`"(21) 99999-0000"`) gives its states; a state (`SP`, `Minas Gerais`) gives its codes. A Brazilian city (`Campinas`) gives its state's codes, with a note: the data does not map cities to codes.
- `rate [currency] [date] [--from YYYY-MM-DD] [--to YYYY-MM-DD]`: Central Bank of Brazil PTAX rates, in reais per unit, for USD, EUR, GBP, JPY, CHF, CAD, AUD, DKK, NOK and SEK. Without dates: the latest closing in the snapshot (all currencies if none is given). With dates: the daily history over the last year, with mean, minimum and maximum. A date after the currency (`rate dólar 2026-03-15`, `15/03/2026` or `15-03-2026`) answers on the first line with the closing in force that day (the previous business day's on a weekend or holiday), then the week up to it. `today` or `hoje` is the latest closing; `ontem` or `yesterday` is the day before.

```text
$ panorama ddd 61
61: Distrito Federal (BR-DF, 1 municipality), Goiás (BR-GO, 12 municipalities)

Data: br-area-codes <version>, imported <date>.
Source: Area codes from Anatel (Agência Nacional de Telecomunicações), Códigos Nacionais open data. Adapted by Panorama.
```

Good to know:

- Every answer ends with the dataset version, import date and line to cite. A rate is the newest in the snapshot, not necessarily today's.
- Guesses lead somewhere: questions work as typed (`panorama populacao do japao`, `estados do brasil`, `ddd de campinas`), `city` and `state` are `places` and `states`, `help rate` is `rate --help`, a mistyped command gets "Did you mean", and a misspelled country is read as the nearest name when only one is close (with a note saying so).
- `--json` (or `--format json`) gives the same object as the matching MCP tool: `data`, an optional `note` and `attribution`. Empty fields are left out.
- `--format csv` (or `--csv`) writes the rows (states, places, area codes, rates), flattened as in `export`. Provenance goes to stderr: one line at a terminal, a JSON object with `"type": "panorama-lookup-provenance"` when redirected.
- Names are in English. `--lang pt-BR` (or any of the 104 languages) translates the country, capital and neighbors in `country`, and states and capitals in `states`.
- No quotes needed: `panorama country united kingdom`, `panorama ddd 21 99999-0000`. In `places`, the first word is the country, the rest is the name to find.
- No match exits with code `2` and says what to pass. `panorama <command> --help` explains one command.
- Each command loads only its own data (`ddd` reads just the area codes, `places BR` just Brazil's places) and resolves names exactly as the MCP server does.

## Use with AI assistants (MCP)

`panorama mcp` runs a [Model Context Protocol](https://modelcontextprotocol.io) server on stdio, so an assistant answers with Panorama's data instead of guessing. No API key, no network.

Claude Code:

```sh
claude mcp add panorama -- npx -y @getpanorama/data mcp
```

Claude Desktop, Cursor, VS Code and other clients, in their MCP settings:

```json
{ "mcpServers": { "panorama": { "command": "npx", "args": ["-y", "@getpanorama/data", "mcp"] } } }
```

On native Windows, wrap `npx` with `cmd /c`: `claude mcp add panorama -- cmd /c npx -y @getpanorama/data mcp`, or:

```json
{ "mcpServers": { "panorama": { "command": "cmd", "args": ["/c", "npx", "-y", "@getpanorama/data", "mcp"] } } }
```

Tools (all read-only):

- `get_country`: one country's codes, capital, currencies, languages, time zones, neighbors, population and conventions (week, clock, units, UN region)
- `search_countries`: countries by part of their name, in English or Portuguese
- `list_countries`: countries by continent, UN region (`unRegion: "005"`), currency, language, calling code, driving side or landlocked (50 per page, `offset` for more)
- `translate_names`: country, currency or language names in 104 languages
- `get_states`: states and provinces with ISO codes, capital, area and population (60 per page)
- `find_places`: cities and towns by name, state or minimum population
- `get_exchange_rates`: PTAX rates in reais, latest or a date range
- `get_trends`: the week's most read Wikipedia articles and news attention by country
- `get_area_codes`: Brazilian area codes (DDD) and their states
- `get_region_population`: population of European NUTS 3 regions
- `list_sources`: datasets, sources, licenses, versions and limitations

Each answer is JSON with `data`, an optional `note` and `attribution` (version, import date and a `cite` line to keep when you publish). "England" or "Scotland" resolve to the whole country, with a note.

Known limits, from the sources:

- `get_trends`: `views` is the source's weekly total and can differ slightly from the last `weeklyViews` value. Country lists have no `weeklyViews` or `baselineRatio`.
- `find_places`: a few places have no municipality in GeoNames (the city of São Paulo among them).
- `get_exchange_rates`: `observationAt` is Brasília local time with no offset; use `referenceDate` for the day.
- `get_region_population`: region names are in the national language ("München"); English names find nothing.

## Datasets and export

```sh
panorama datasets
panorama datasets global-countries
panorama export global-countries --format csv --output countries.csv
panorama export bcb-ptax --format csv
```

`datasets` lists each dataset's ID, name, record count and rights (attribution required or recommended; share-alike for `bcb-ptax`). With an ID it adds version, sources, licenses and limitations; `--json` adds hash, import date and period.

IDs: `global-countries`, `global-cities`, `bcb-ptax` (latest rate per currency; the year of history is the `cotacoes-ptax-historico.csv` spreadsheet on each GitHub Release), `eurostat-nuts3-population`, `weekly-trends`, `br-area-codes`, `br-biomes`.

The export is for programs: English column names, commas, decimal points. For Excel or Google Sheets, use the Portuguese spreadsheets attached to each GitHub Release instead.

- Format: JSON by default, CSV when `--output` ends in `.csv`. `--format` wins over the extension, with a warning.
- `--output` also writes `<file>.meta.json` with the full provenance: manifest, hashes, sources, attributions, limitations and columns. Files are written under temporary names and renamed at the end, so a failed export changes nothing; an existing file is replaced, with a note.
- Without `--output`, records go to stdout and provenance to stderr (one line at a terminal, full JSON when redirected). On Windows PowerShell, use `--output` rather than `>`, which re-encodes the text.
- CSV: UTF-8 without byte-order mark, header, CRLF. Nested fields get their own columns (`codes.iso2`); lists are joined with `|` (`timeZones`, `currencies.code`). Empty values are empty cells. The sidecar lists the columns; `jsonColumns` names any column holding JSON (none today).
- Formula guard: a text cell starting with `=`, tab or carriage return gets a leading `'`, and so does one starting with `+`, `-` or `@` unless it holds only digits, capital letters, spaces and `+ - @ # |`. Numbers and codes (`+55`, `@@ ##`) stay exact, but Excel may still read `+1-684` as `-683`.

Exporting `global-cities` or `eurostat-nuts3-population` also loads `global-countries`, and nothing else. For filters the CLI does not offer, use the [API](public-api.md).

## Scripts and exit codes

| Code | Meaning |
|---|---|
| `0` | Done |
| `1` | Read, write or integrity failure |
| `2` | Invalid usage |

Invalid usage is an unknown command, ID, format or option, a repeated option, a missing value or an extra argument; nothing is written to stdout or disk. Errors go to stderr. Options take a space or `=` (`--format=csv`); formats and IDs ignore case. For a file named `-name`, write `./-name`. `panorama --version` prints only the version.
