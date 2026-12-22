# Panorama

Dados públicos prontos para usar, direto do seu projeto.

O Panorama reúne fontes oficiais (GeoNames, Banco Central do Brasil, Eurostat) em arquivos consistentes, versionados e tipados. Cada conjunto traz fonte, licença, período, hash e limitações. Tudo roda offline: sem servidor, sem chave de API e sem chamada de rede.

**O que vem dentro:** 252 países e territórios, com nomes em português e fusos horários, 34.301 lugares do mundo, os estados e províncias de 228 países, um ano de câmbio PTAX para 10 moedas e a população de 1.338 regiões europeias.

*In short: offline, versioned snapshots of public data, each with its source and licence, for apps, research and AI agents.*

É uma biblioteca TypeScript, uma linha de comando e arquivos abertos (JSON, CSV e JSON Schema). Não é um serviço hospedado nem um dashboard.

## Para quem é

- **Pessoas que não programam, jornalistas e estudantes:** baixe as planilhas na [versão mais recente](https://github.com/getpanorama/panorama/releases/latest), sem instalar nada.
- **Desenvolvedores:** instale o pacote e consulte com tipos, sem rede. Veja abaixo e a [API](docs/public-api.md).
- **Pesquisadores e analistas:** cada conjunto traz fonte, período, hash e limitações. Veja [Fontes e proveniência](docs/data-sources.md).
- **Agentes de IA:** veja [Agentes de IA](docs/agents.md).

## Instalação

```sh
npm install @getpanorama/data
```

Requer Node.js 22.12 ou superior. O pacote é só ESM e não tem dependências. Os tipos funcionam a partir do TypeScript 5.0, com `"moduleResolution": "NodeNext"` ou `"Bundler"`. Também roda no Bun e no Deno, e no navegador por meio de um bundler: o CI instala o pacote e faz as mesmas consultas no Bun 1.x, no Deno 2.x e num bundle para navegador. Os dados vão dentro do bundle, então importe só os subpaths de que precisa: `global/countries` ocupa 57 KB com gzip; as fronteiras ficam em `global/boundaries`; e `loadCities("BR")`, de `global/cities/load`, carrega as cidades de um país só quando você pede.

## Primeiro uso

```ts
import { getCountry } from "@getpanorama/data/global/countries";
import { getCurrencyQuotes, getCurrencyQuoteHistory } from "@getpanorama/data/economics/ptax";
import { getEuropeanRegionalPopulation } from "@getpanorama/data/europe";

const brazil = getCountry("BR", { locale: "pt-BR" });
const [usd] = getCurrencyQuotes("USD"); // o fechamento mais recente
const usd2026 = getCurrencyQuoteHistory("USD", { from: "2026-01-01" }); // um fechamento por dia útil
const germany = getEuropeanRegionalPopulation("DE");

console.log(brazil?.name, usd?.rateSell, usd2026.length, germany.length);
```

Sem escrever código, pelo terminal:

```sh
npx @getpanorama/data datasets
npx @getpanorama/data export global-countries --format csv --output paises.csv
```

## Conjuntos incluídos

| ID | Conteúdo | Fonte | Import |
|---|---|---|---|
| `global-countries` | 252 países e territórios | Natural Earth, GeoNames, Twemoji | `@getpanorama/data/global/countries` |
| `global-cities` | 34.301 lugares povoados e 3.803 estados, províncias e regiões | GeoNames `cities15000` e `admin1CodesASCII` | `@getpanorama/data/global/cities` |
| `bcb-ptax` | fechamentos diários de 10 moedas no último ano | Banco Central do Brasil | `@getpanorama/data/economics/ptax` |
| `eurostat-nuts3-population` | 1.338 regiões NUTS3, 2025 | Eurostat | `@getpanorama/data/europe` |

São fotografias de uma data, não dados em tempo real. A função getDataset(id) informa quando cada conjunto foi importado e quais são seus limites.

A entrada principal, @getpanorama/data, só traz o catálogo (listDatasets, getDataset e getSchemaCatalog) e não carrega registros. O subcaminho /all reúne todos os domínios.

## Como o pacote responde

- Valor desconhecido (um país ou uma moeda que não existe) devolve undefined ou uma lista vazia.
- Argumento ausente ou de tipo errado lança TypeError.
- Filtro opcional undefined significa "sem filtro". Se você passa country?.id, confira antes que o país existe, senão a consulta devolve tudo.
- Os registros são imutáveis. Para editar, trabalhe numa cópia feita com structuredClone.

## Licenças

O **código** é Apache-2.0 ([LICENSE](LICENSE)). Os **dados** não: cada fonte mantém os próprios termos e atribuição, detalhados em [DATA-LICENSES.md](DATA-LICENSES.md).

| Parte | Licença |
|---|---|
| Código do Panorama | Apache-2.0 |
| `global-countries` e `global-cities` | Natural Earth (domínio público), GeoNames e Twemoji (CC BY 4.0), nomes em português do Unicode CLDR (Unicode License v3, aviso em [LICENSES/Unicode-3.0.txt](LICENSES/Unicode-3.0.txt)) |
| `bcb-ptax` (Banco Central do Brasil) | **ODbL 1.0, com share-alike**: os arquivos do PTAX e o CSV derivado, se redistribuídos, permanecem sob ODbL. O texto está em [LICENSES/ODbL-1.0.txt](LICENSES/ODbL-1.0.txt). Não se aplica ao código. |
| `eurostat-nuts3-population` | Política de reutilização do Eurostat, com atribuição e indicação de adaptação |

Leia [DATA-LICENSES.md](DATA-LICENSES.md) antes de redistribuir qualquer dado.

## Créditos e como citar

O Panorama foi criado e é mantido por Thiago Soares.

- **Em um app, site ou produto:** a Apache-2.0 exige que quem redistribui o Panorama, ou uma obra derivada dele, mantenha o aviso de [NOTICE](NOTICE). Sugestão de crédito: *"Usa o Panorama, de Thiago Soares (github.com/getpanorama/panorama), sob Apache-2.0."*
- **Em artigos, relatórios e pesquisas:** cite pelo [CITATION.cff](CITATION.cff). No GitHub, use o botão *Cite this repository*.
- **Dados:** o crédito do Panorama não substitui o crédito de cada fonte. Veja [DATA-LICENSES.md](DATA-LICENSES.md).

O nome "Panorama" e a marca `getpanorama` não são licenciados pela Apache-2.0 (seção 6). Forks e derivados devem usar outro nome e não podem sugerir endosso do autor.

## Documentação

[Comece aqui](COMECE-AQUI.md) · [API](docs/public-api.md) · [CLI](docs/cli.md) · [Schemas](docs/data-schema.md) · [Fontes e proveniência](docs/data-sources.md) · [Arquitetura](docs/ARCHITECTURE.md) · [Agentes de IA](docs/agents.md) · [Versões](docs/VERSIONING.md) · [Mudanças](CHANGELOG.md) · [Contribuir](CONTRIBUTING.md) · [Conduta](https://github.com/getpanorama/panorama/blob/main/CODE_OF_CONDUCT.md) · [Governança](GOVERNANCE.md) · [Segurança](SECURITY.md)
