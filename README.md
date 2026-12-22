<div align="center">

# Panorama

**Dados de referência do mundo para o seu código.**<br>
Países, estados, cidades, fusos e câmbio. Offline, tipados e com a fonte de cada conjunto.

[![npm](https://img.shields.io/npm/v/@getpanorama/data?style=flat-square&labelColor=14171a&label=npm&color=ff5cb0)](https://www.npmjs.com/package/@getpanorama/data)
[![CI](https://img.shields.io/github/actions/workflow/status/getpanorama/panorama/ci.yml?branch=main&style=flat-square&labelColor=14171a&label=CI)](https://github.com/getpanorama/panorama/actions/workflows/ci.yml)
[![Dependências: 0](https://img.shields.io/badge/depend%C3%AAncias-0-ff5cb0?style=flat-square&labelColor=14171a)](https://www.npmjs.com/package/@getpanorama/data?activeTab=dependencies)
[![Código: Apache-2.0](https://img.shields.io/badge/c%C3%B3digo-Apache--2.0-ff5cb0?style=flat-square&labelColor=14171a)](LICENSE)

**Português** · [English](README.en.md)

</div>

**O que vem dentro:** 252 países e territórios, com nomes em português e fusos horários, 34.301 lugares do mundo, os estados e províncias de 228 países, um ano de câmbio PTAX para 10 moedas e a população de 1.338 regiões europeias.

Não programa? Baixe as planilhas na [versão mais recente](https://github.com/getpanorama/panorama/releases/latest), sem instalar nada.

## Comece

```sh
npm install @getpanorama/data
```

```ts
import { getCountry } from "@getpanorama/data/global/countries";
import { getCitiesByCountry } from "@getpanorama/data/global/cities";
import { getCurrencyQuotes } from "@getpanorama/data/economics/ptax";

const japan = getCountry("JP", { locale: "pt-BR" }); // nome em português: Japão
const [usd] = getCurrencyQuotes("USD"); // o fechamento PTAX mais recente
const cities = getCitiesByCountry("BR"); // lugares com mais de 15 mil habitantes e capitais

console.log(japan?.name, usd?.rateSell, cities.length);
```

Sem escrever código, pelo terminal:

```sh
npx @getpanorama/data export global-countries --format csv --output paises.csv
```

Node.js 22.12 ou superior, só ESM, sem dependências; tipos a partir do TypeScript 5.0 (`moduleResolution` `NodeNext` ou `Bundler`). Também roda no Bun, no Deno e no navegador, com um bundler. Importe só o subpath de que precisa: `global/countries` ocupa 57 KB com gzip, e `loadCities("BR")`, de `global/cities/load`, carrega as cidades de um país só quando você pede.

## Conjuntos incluídos

| ID | Conteúdo | Fonte | Import |
|---|---|---|---|
| `global-countries` | 252 países e territórios; contornos de 174 em `global/boundaries` | Natural Earth, GeoNames, Unicode CLDR, IANA, Twemoji | `@getpanorama/data/global/countries` |
| `global-cities` | 34.301 lugares e 3.803 estados, províncias e regiões | GeoNames | `@getpanorama/data/global/cities` |
| `bcb-ptax` | fechamentos diários de 10 moedas no último ano | Banco Central do Brasil | `@getpanorama/data/economics/ptax` |
| `eurostat-nuts3-population` | população de 1.338 regiões NUTS3, 2025 | Eurostat | `@getpanorama/data/europe` |

São fotografias de uma data, não dados em tempo real: `getDataset(id)` informa quando cada conjunto foi importado e o que ele não cobre. Busca sem resultado devolve `undefined` ou `[]`, e os registros são imutáveis (veja a [API](docs/public-api.md)).

## Por que confiar

- **Cada conjunto tem origem:** fonte, data da leitura, licença, hash SHA-256 e limitações, na página [Transparência dos dados](docs/data-trust.md), gerada dos manifestos. Nada é editado à mão.
- **Publicado a partir de código público:** cada versão é gerada pelo GitHub Actions a partir de uma tag, com [proveniência no npm](https://docs.npmjs.com/generating-provenance-statements), que `npm audit signatures` confere.
- **Testado onde você roda:** mais de 120 testes no Node.js 22 e 24; o CI instala o pacote e repete as consultas no Bun, no Deno e num bundle para navegador.
- **Nada sai da sua máquina:** sem dependências, sem chamadas de rede, sem telemetria.

## Quando outro pacote serve melhor

- Você precisa de todas as cidades do mundo: aqui estão os lugares com mais de 15 mil habitantes e as capitais.
- Você precisa de câmbio em tempo real: o PTAX é uma fotografia datada, atualizada a cada versão.
- Você precisa de fronteiras detalhadas: os contornos são 1:110m, feitos para mapas-múndi.
- Você precisa de `require` (CommonJS) ou de Node.js anterior ao 22.12.

## Licenças

O **código** é Apache-2.0. Os **dados** mantêm os termos de cada fonte:

| Parte | Licença |
|---|---|
| Código do Panorama | Apache-2.0 ([LICENSE](LICENSE)) |
| `global-countries` e `global-cities` | Natural Earth e IANA (domínio público), GeoNames e Twemoji (CC BY 4.0), Unicode CLDR ([Unicode License v3](LICENSES/Unicode-3.0.txt)) |
| `bcb-ptax` | **ODbL 1.0, com share-alike** ([texto](LICENSES/ODbL-1.0.txt)): os dados redistribuídos continuam sob ODbL |
| `eurostat-nuts3-population` | Política de reutilização do Eurostat, com atribuição e indicação de adaptação |

Leia [DATA-LICENSES.md](DATA-LICENSES.md) antes de redistribuir dados. Ao redistribuir o código, mantenha o [NOTICE](NOTICE); em pesquisas, cite pelo [CITATION.cff](CITATION.cff). Criado e mantido por Thiago Soares. O nome "Panorama" e a marca `getpanorama` não são licenciados pela Apache-2.0: forks devem usar outro nome.

## Participe

- **Dado errado ou fonte faltando?** [Abra uma issue de dados](https://github.com/getpanorama/panorama/issues/new?template=data.md) com a fonte oficial.
- **Fez algo com o Panorama?** Mostre em [Show and tell](https://github.com/getpanorama/panorama/discussions/categories/show-and-tell).
- **Quer contribuir com código ou documentação?** Veja [Contribuir](CONTRIBUTING.md) e as issues [good first issue](https://github.com/getpanorama/panorama/labels/good%20first%20issue).
- **Quer saber o que vem por aí?** Veja o [roadmap](https://github.com/getpanorama/panorama/blob/main/ROADMAP.md).

Issues e pull requests são bem-vindos em português ou em inglês, e cada versão agradece, nas notas, a quem contribuiu.

## Documentação

[Comece aqui](COMECE-AQUI.md) · [Receitas](docs/receitas.md) · [API](docs/public-api.md) · [Transparência dos dados](docs/data-trust.md) · [CLI](docs/cli.md) · [Schemas](docs/data-schema.md) · [Fontes e proveniência](docs/data-sources.md) · [Arquitetura](docs/ARCHITECTURE.md) · [Agentes de IA](docs/agents.md) · [Versões](docs/VERSIONING.md) · [Mudanças](CHANGELOG.md) · [Contribuir](CONTRIBUTING.md) · [Conduta](https://github.com/getpanorama/panorama/blob/main/CODE_OF_CONDUCT.md) · [Governança](GOVERNANCE.md) · [Segurança](SECURITY.md)
