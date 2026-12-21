# API pública

Os exports são offline e determinísticos para os mesmos arquivos locais.

## Entradas

| Import | Funções/dados | Dataset |
|---|---|---|
| `@getpanorama/data` | `listDatasets()`, `getDataset(id)`, `getSchemaCatalog()` e tipo `PublicDataset`; não carrega snapshots de registros | catálogo dos quatro conjuntos incluídos |
| `@getpanorama/data/all` | Agrega os exports públicos mantidos antes da raiz leve | todos os domínios públicos |
| `@getpanorama/data/global/countries` | `getCountry(id, options?)` por ID Panorama, ISO-2 ou ISO-3; `searchCountries(nome, options?)`; `countries`, `countriesManifest` | Natural Earth + GeoNames |
| `@getpanorama/data/global` | os mesmos exports de `global/countries` | Natural Earth + GeoNames |
| `@getpanorama/data/global/data` | só os dados: `countries`, `countriesManifest` | Natural Earth + GeoNames |
| `@getpanorama/data/global/cities` | `getCitiesByCountry`, `cities`, `citiesManifest` | GeoNames `cities15000` |
| `@getpanorama/data/economics/ptax` | `getCurrencyQuotes(code?)`, `getCurrencyQuoteHistory(code, { from?, to? })`, `currencyQuotes`, `currencyQuoteHistory`, `currencyQuotesManifest` | Banco Central PTAX |
| `@getpanorama/data/europe` | `getEuropeanRegionalPopulation(code?)`, `europeanRegionalPopulation`, `europeanRegionalPopulationManifest` | Eurostat NUTS3 |
| `@getpanorama/data/catalog` | `listDatasets()`, `getDataset(id)`, `getSchemaCatalog()` | metadados só dos quatro conjuntos incluídos |

`@getpanorama/data/global/cities` e `@getpanorama/data/europe` consultam o catálogo de países para resolver `countryId`/códigos. Essas dependências carregam também o snapshot de países; não carregam os registros de PTAX ou de outros domínios. `global/countries` e `economics/ptax` são isolados de outros snapshots de registros.

Os subpaths também exportam os tipos relacionados às suas funções e registros. Use `CountryOrArea`/`GlobalDatasetManifest` em `global/countries`, `GlobalCity` em `global/cities`, `CurrencyQuote` em `economics/ptax` e os tipos regionais em `europe`. O pacote é ESM; não declara uma condição CommonJS `require`.

## Retornos e filtros

- `locale: "pt-BR"` usa o nome em português do Natural Earth 1:110m, que cobre 174 dos 252 países e territórios. Nos outros 78 (por exemplo, `SG`), `name` mantém o nome em inglês da fonte e `searchCountries` não os encontra em português. O GeoNames ainda lista os códigos extintos `AN` e `CS`.

- Buscas por identificador retornam `undefined` quando não há país; funções de lista retornam `[]` para filtro sem resultados.
- `getCurrencyQuotes` aceita código ISO de moeda como `USD` e retorna o fechamento mais recente; sem argumento, o mais recente de cada moeda.
- `getCurrencyQuoteHistory("USD", { from: "2026-01-01", to: "2026-06-30" })` retorna os fechamentos diários do período, do mais antigo ao mais novo, com datas inclusivas em `AAAA-MM-DD`. Sem `from` e `to`, retorna o último ano inteiro. Datas em outro formato lançam `RangeError`; dias sem expediente simplesmente não aparecem.
- `getEuropeanRegionalPopulation` aceita código NUTS3 ou o país-pai por ID Panorama, código ISO ou prefixo NUTS (`EL` equivale a `GR`). A consulta por país retorna regiões NUTS3 observadas para 2025.
- Listas filtradas retornam `[]` para identificadores desconhecidos ou filtros sem correspondências. Moeda desconhecida e país não reconhecido retornam `[]`. A API não distingue esses casos de um filtro válido sem dados. As funções de busca singular retornam `undefined` quando não encontram registro; não lançam erro para ausência comum.
- Argumentos de texto obrigatórios ausentes ou de outro tipo lançam `TypeError` com o nome do parâmetro. Em filtros opcionais, somente `undefined` significa “sem filtro” (confira o resultado de `getCountry(...)?.id` antes de repassá-lo, ou a consulta retornará tudo); texto vazio é tratado como valor desconhecido e retorna `[]`.
- Snapshots, manifestos e coleções retornadas são profundamente congelados em runtime e tipados como somente leitura. Consultas criam uma nova lista de resultados, mas reutilizam registros congelados em vez de copiar grandes objetos.
- `getCitiesByCountry()` monta um índice por país sob demanda na primeira consulta; chamadas seguintes reutilizam o índice, ainda devolvendo arrays novos e registros congelados.
- `listDatasets()`, `getDataset()` e `getSchemaCatalog()` devolvem cópias mutáveis de metadados. Alterá-las não afeta os metadados internos nem os snapshots.

### Se precisar editar um registro

Os registros e arrays públicos são congelados profundamente. Tentativas de atribuir propriedades, alterar arrays aninhados ou editar manifests falham em runtime; os tipos TypeScript também são somente leitura. Para trabalhar numa cópia editável, clone os registros primeiro:

```ts
import { getCountry } from "@getpanorama/data/global/countries";
import { getCitiesByCountry } from "@getpanorama/data/global/cities";
import type { CountryOrArea, GlobalCity } from "@getpanorama/data/all";

type Mutable<T> = T extends readonly (infer Item)[]
  ? Mutable<Item>[]
  : T extends object
    ? { -readonly [Key in keyof T]: Mutable<T[Key]> }
    : T;

const country = getCountry("BR");
if (!country) throw new Error("País não encontrado");
const editableCountry = structuredClone(country) as Mutable<CountryOrArea>;
editableCountry.names.geoNames = "Nome local da aplicação";

const editableCities = getCitiesByCountry("BR")
  .map((city) => structuredClone(city) as Mutable<GlobalCity>);
editableCities[0].name = "Nome local da aplicação";
```

O clone é uma cópia da aplicação, não uma atualização do snapshot. Para fazer apenas uma projeção, prefira selecionar os campos necessários em vez de clonar objetos completos.

## Proveniência

Use `listDatasets()` para versão, data de importação, período, hash, fonte, links de licença, atribuição, limitações e revisão de direitos. Os registros carregam códigos de fonte/status onde a fonte os fornece. Atribuição deve permanecer junto ao dado exportado, veja a [política de atribuição e licenças](../DATA-LICENSES.md).

O catálogo também informa campos, tipos observados, nulabilidade, chaves primárias, chaves estrangeiras, regras de relação e o caminho do JSON Schema. `getSchemaCatalog()` retorna o catálogo portátil de schemas; arquivos individuais estão em `dist-public/schemas/` no pacote. Os caminhos que o catálogo informa (`schema.path` e `downloads`) são relativos a `dist-public/`.
