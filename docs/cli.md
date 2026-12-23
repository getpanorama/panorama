# Panorama CLI

The `@getpanorama/data` package includes a command line tool (`panorama`; without installing, `npx @getpanorama/data`). It works only on the four snapshots in the package. It calls no provider, updates no file, fills in no missing values, and deploys nothing.

## Find datasets

```sh
panorama datasets
panorama datasets --json
panorama datasets global-countries
```

The list shows each dataset's ID, name, record count and review status. `panorama datasets <id>` adds the version, sources and limitations; with `--json` it returns the source, hash, import date, period and limitations.

## Export a dataset

```sh
panorama export global-countries --format csv --output countries.csv
panorama export global-cities --format json --output places.json
panorama export bcb-ptax --format csv
```

Without `--format`, the output is JSON. `--output` writes the records to the given path and also creates a `<file>.meta.json` sidecar. The sidecar has the original manifest, the snapshot's version and hash, the SHA-256 of the exported file, the period, sources and attributions, the rights review, limitations, schema, keys, format and count. Without `--output`, the records go to stdout and the CLI writes a JSON provenance object to stderr.

CSV is UTF-8, comma-separated, with a header and CRLF line endings, and flat: nested fields become their own columns (`codes.iso2`, `names.cldrPortuguese`, `administrativeCodes.level1`), arrays of simple values are joined with `|` (`timeZones`), and a list of small records becomes parallel columns joined with `|` (`currencies.code`, `currencies.name`). Nulls and missing fields are empty cells. The sidecar lists the columns, and `jsonColumns` names any column that still had to hold JSON (none in the current datasets). The spreadsheets attached to each GitHub Release are a different format: they use `;` and Portuguese column names, for spreadsheet apps in Portuguese locales.

Available IDs:

- `global-countries`
- `global-cities`
- `bcb-ptax` (the latest rate for each currency; the last year of history is in the `cotacoes-ptax-historico.csv` spreadsheet, on each version's GitHub Release page)
- `eurostat-nuts3-population`

## Use in automation

`--json` gives objects with provenance and limitations. `panorama --version` prints only the package version.

| Code | Meaning |
|---|---|
| `0` | Done |
| `1` | Read, write or integrity failure |
| `2` | Invalid usage: command, ID, format, unknown or repeated option, missing value or extra argument |

Errors go to stderr; on invalid usage, nothing is written to stdout or to disk. Options take a space (`--format csv`, not `--format=csv`). To write to a file whose name starts with `-`, use `./-name`. `--format` wins over the extension of `--output`; if they differ, the CLI writes the requested format and warns on stderr.

`panorama datasets` loads only the manifests and the lightweight catalog. `panorama export <id>` imports only the requested domain's file, when needed. Exporting `global-cities` or `eurostat-nuts3-population` also loads `global-countries`, which the API needs for territorial relations, but loads no other record snapshot.

To filter by country, currency code or NUTS region, use the TypeScript subpaths documented in [the API reference](public-api.md). The CLI does not replicate every API filter.
