# Comece aqui

**Português** · [English](GETTING-STARTED.md)

Escolha o caminho que combina com o que você precisa. Instale com `npm install @getpanorama/data` (Node.js 22.12 ou superior).

## 1. Planilha, sem programar

Baixe as planilhas direto da [página da versão mais recente](https://github.com/getpanorama/panorama/releases/latest), em **Assets**. Não precisa instalar nada. Elas usam ponto e vírgula e vírgula decimal, prontas para Excel, LibreOffice ou Google Planilhas em português.

As planilhas não vão no pacote npm, para ele ficar leve. Com o pacote instalado, a linha de comando gera um CSV de qualquer conjunto, offline (veja o passo 2), com vírgula como separador e colunas em inglês.

- `paises-e-territorios.csv`: códigos, capital, idiomas, moedas, área e bandeiras.
- `lugares-povoados-do-mundo.csv`: recorte de lugares do GeoNames, não um cadastro de municípios.
- `cotacoes-ptax-banco-central.csv`: a cotação mais recente de cada moeda; referência, não preço de varejo.
- `cotacoes-ptax-historico.csv`: o fechamento de cada dia útil do último ano, para dez moedas.
- `populacao-regional-europeia.csv`: população NUTS3 em 2025.
- `LICENCAS.md`: atribuição e licença de cada arquivo.

## 2. Terminal

```sh
npx @getpanorama/data datasets
npx @getpanorama/data datasets global-countries --json
npx @getpanorama/data export global-countries --format csv --output paises.csv
```

## 3. TypeScript ou JavaScript

Salve como `exemplo.mjs` e rode com `node exemplo.mjs`:

```js
import { getCountry } from "@getpanorama/data/global/countries";
import { getEuropeanRegionalPopulation } from "@getpanorama/data/europe";

console.log(getCountry("BR", { locale: "pt-BR" })?.name);
console.log(getEuropeanRegionalPopulation("DE").length);
```

## 4. Outra linguagem

Leia os CSVs, os JSON em `dist-public/datasets/` ou os schemas em `dist-public/schemas/`. Há um [exemplo em Python](docs/exemplos/python/README.md).

## Antes de usar os números

`importedAt` é a data de importação; `referencePeriod`, o período representado. Ausência significa “sem observação neste snapshot”, nunca zero. Relacione dados por códigos e IDs, não por nomes. Veja [fontes](docs/data-sources.md), [licenças dos dados](DATA-LICENSES.md) e [transparência dos dados](docs/data-trust.md).
