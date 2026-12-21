# Panorama com Python

Panorama não oferece um SDK Python mantido. O pacote inclui CSVs para uso por qualquer linguagem; este exemplo usa apenas a biblioteca padrão do Python.

Na raiz do repositório, depois de `npm run build`, execute (no pacote instalado, os caminhos ficam em `node_modules/@getpanorama/data/`; sem `--csv`, o script encontra o arquivo sozinho):

```sh
python3 docs/exemplos/python/consultar_paises.py --csv dist-public/downloads/paises-e-territorios.csv --code BR
```

O CSV público inclui nomes, códigos, capital, idiomas, moedas, área e bandeira. Não inclui população por país. Para países diferentes, passe o código ISO-2 em `--code`.

Para ler manualmente em pandas:

```python
import pandas as pd

countries = pd.read_csv("dist-public/downloads/paises-e-territorios.csv", sep=";", decimal=",", encoding="utf-8-sig")
brazil = countries.loc[countries["codigo_iso2"] == "BR"]
print(brazil[["nome", "capital", "idiomas", "moedas"]])
```

Confirme o snapshot, a fonte e as condições de atribuição em [fontes](../../data-sources.md) e [licenças](../../../DATA-LICENSES.md) antes de republicar os dados.
