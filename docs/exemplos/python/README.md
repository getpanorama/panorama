# Panorama with Python

Panorama has no maintained Python SDK. The CSV spreadsheets work in any language: download them from the [latest release](https://github.com/getpanorama/panorama/releases/latest), under **Assets** (they are not in the npm package). This example uses only the Python standard library.

Once you have the spreadsheet, pass its path with `--csv`. From the repository root, after `npm run build`, the script also finds the file on its own, without `--csv`:

```sh
python3 docs/exemplos/python/consultar_paises.py --csv paises-e-territorios.csv --code BR
```

The public CSV includes names, codes, capital, languages, currencies, area and flag. It does not include population by country. For another country, pass its ISO alpha-2 code with `--code`.

The spreadsheets use `;` as the separator, decimal commas and Portuguese column names. To read one with pandas:

```python
import pandas as pd

countries = pd.read_csv("paises-e-territorios.csv", sep=";", decimal=",", encoding="utf-8-sig")
brazil = countries.loc[countries["codigo_iso2"] == "BR"]
print(brazil[["nome", "capital", "idiomas", "moedas"]])
```

Before republishing the data, check the source and the attribution conditions in [DATA-LICENSES.md](../../../DATA-LICENSES.md).
