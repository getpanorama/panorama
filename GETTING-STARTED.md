# Get started

[Português](COMECE-AQUI.md) · **English**

Pick the path that matches what you need. Install with `npm install @getpanorama/data` (Node.js 22.12 or later).

## 1. Spreadsheet, no code

Download the spreadsheets straight from the [latest release page](https://github.com/getpanorama/panorama/releases/latest), under **Assets**. Nothing to install. They use semicolons and decimal commas, the format Excel, LibreOffice and Google Sheets expect in Portuguese locales; in other locales, choose semicolon as the separator when importing.

The spreadsheets are not in the npm package, to keep it light. With the package installed, the command line writes a CSV of any dataset, offline (see step 2), with commas as separators and English column names.

- `paises-e-territorios.csv`: codes, capital, languages, currencies, area and flags.
- `lugares-povoados-do-mundo.csv`: an extract of GeoNames places, not a register of municipalities.
- `cotacoes-ptax-banco-central.csv`: the latest rate of each currency; a reference, not a retail price.
- `cotacoes-ptax-historico.csv`: the closing rate of every business day of the last year, for ten currencies.
- `populacao-regional-europeia.csv`: NUTS3 population in 2025.
- `LICENCAS.md`: attribution and licence of each file.

## 2. Terminal

```sh
npx @getpanorama/data datasets
npx @getpanorama/data datasets global-countries --json
npx @getpanorama/data export global-countries --format csv --output countries.csv
```

## 3. TypeScript or JavaScript

Save as `example.mjs` and run it with `node example.mjs`:

```js
import { getCountry } from "@getpanorama/data/global/countries";
import { getEuropeanRegionalPopulation } from "@getpanorama/data/europe";

console.log(getCountry("BR")?.name);
console.log(getEuropeanRegionalPopulation("DE").length);
```

## 4. Another language

Read the CSVs, the JSON in `dist-public/datasets/` or the schemas in `dist-public/schemas/`. There is a [Python example](docs/exemplos/python/README.md).

## Before you use the numbers

`importedAt` is the import date; `referencePeriod`, the period represented. Absence means "no observation in this snapshot", never zero. Relate data by codes and IDs, not by names. See [sources](docs/data-sources.md), [licences of the data](DATA-LICENSES.md) and [data transparency](docs/data-trust.en.md).
