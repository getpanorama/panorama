# Panorama with Python

Panorama has no maintained Python SDK. The CSV spreadsheets work in any language: download them from the [latest release](https://github.com/getpanorama/panorama/releases/latest), under **Assets** (they are not in the npm package). These examples use only the Python standard library.

Once you have a spreadsheet, pass its path with `--csv`. From the repository root, the scripts also find the file on their own, without `--csv`.

## Query a country

```sh
python3 docs/examples/python/query_countries.py --csv paises-e-territorios.csv --code BR
```

The countries CSV includes names, codes, capital, languages, currencies, area and flag. It does not include population by country. For another country, pass its ISO alpha-2 code with `--code`.

## List a country's most populous places

The populated-places spreadsheet (`lugares-povoados-do-mundo.csv`) lists cities, towns and other places worldwide. This script prints a country's 10 most populous places, skipping neighborhoods (`PPLX` in the `tipo_geonames` column) and rows without an informed population:

```sh
python3 docs/examples/python/list_cities.py --csv lugares-povoados-do-mundo.csv --code BR
```

Pass another ISO alpha-2 code with `--code`. An unknown code exits with an error message.

### Look up a Brazilian area code (DDD)

The area-code spreadsheet (`ddd-por-estado.csv`) lists each Brazilian DDD with the states it covers and how many municipalities use it. When a code spans more than one state, every state is listed with the total count:

```sh
python3 docs/examples/python/ddd_lookup.py --csv ddd-por-estado.csv --ddd 11
```

Pass another DDD with `--ddd`. An unknown code exits with an error message.

### PTAX closing rates for one month

The PTAX spreadsheet (`cotacoes-ptax-historico.csv`) has one year of closing buy and sell rates for 10 currencies. This script prints one line per business day for a month and the month's average selling rate:

```sh
python3 docs/examples/python/ptax_month.py --csv cotacoes-ptax-historico.csv --currency USD --month 2026-11
```

Days without a bulletin are left out. A month outside the file's range exits with a message.

The spreadsheets use `;` as the separator, decimal commas and Portuguese column names. To read one with pandas:

```python
import pandas as pd

# Read codes as text, and only empty cells as missing: Namibia's code "NA" is not a missing value, and "076" keeps its zero.
countries = pd.read_csv("paises-e-territorios.csv", sep=";", decimal=",", encoding="utf-8-sig",
                        dtype={"codigo_iso2": str, "codigo_iso_numerico": str}, keep_default_na=False, na_values=[""])
brazil = countries.loc[countries["codigo_iso2"] == "BR"]
print(brazil[["nome", "capital", "idiomas", "moedas"]])
```

Before republishing the data, check the source and the attribution conditions in [DATA-LICENSES.md](../../../DATA-LICENSES.md).
