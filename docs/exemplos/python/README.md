# Panorama com Python

Panorama não oferece um SDK Python mantido. As planilhas CSV servem para qualquer linguagem: baixe-as da [versão mais recente](https://github.com/getpanorama/panorama/releases/latest), em **Assets** (elas não vão no pacote npm). Este exemplo usa apenas a biblioteca padrão do Python.

Com a planilha baixada, passe o caminho em `--csv`. Na raiz do repositório, depois de `npm run build`, o script também encontra o arquivo sozinho, sem `--csv`:

```sh
python3 docs/exemplos/python/consultar_paises.py --csv paises-e-territorios.csv --code BR
```

O CSV público inclui nomes, códigos, capital, idiomas, moedas, área e bandeira. Não inclui população por país. Para países diferentes, passe o código ISO-2 em `--code`.

Para ler manualmente em pandas:

```python
import pandas as pd

countries = pd.read_csv("paises-e-territorios.csv", sep=";", decimal=",", encoding="utf-8-sig")
brazil = countries.loc[countries["codigo_iso2"] == "BR"]
print(brazil[["nome", "capital", "idiomas", "moedas"]])
```

Confirme o snapshot, a fonte e as condições de atribuição em [fontes](../../data-sources.md) e [licenças](../../../DATA-LICENSES.md) antes de republicar os dados.
