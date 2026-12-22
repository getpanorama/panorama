# Transparência dos dados

**Português** · [English](data-trust.en.md)

Esta página é gerada a partir dos manifestos dos conjuntos que vão no pacote, por `scripts/build-data-trust.mjs`, e um teste confere que ela não diverge dos dados. Nada aqui é estimado: cada número vem do manifesto de cada conjunto. São fotografias de uma data, não dados em tempo real; confira a data de importação antes de usar.

## Confira você mesmo

O `contentSha256` de cada conjunto é o SHA-256 do JSON dos registros, na ordem em que o pacote os exporta. Este trecho recalcula o hash do PTAX; troque o import para conferir outro conjunto (a lista está em cada seção).

```js
import { createHash } from "node:crypto";
import { getDataset } from "@getpanorama/data";
import { currencyQuotes } from "@getpanorama/data/economics/ptax";

const hash = createHash("sha256").update(JSON.stringify(currencyQuotes)).digest("hex");
console.log(hash === getDataset("bcb-ptax").contentSha256); // true
```

Antes de cada versão, o CI e o release gate rodam `npm run data:validate` (hashes, contagens, chaves, coordenadas, datas, licenças e direitos de cada conjunto) e mais de 240 testes. O histórico de mudanças de cada versão está no [changelog](../CHANGELOG.md).

## Countries and areas: geographic reference

| | |
|---|---|
| Conjunto | `global-countries` |
| Versão do conjunto | 0.4.0 |
| Importado em | 2026-12-22 |
| Período de referência | não aplicável |
| Registros | `countriesOrAreas` 252, `withBoundary` 174, `flagImages` 250, `cldrPortugueseNames` 250, `countriesWithTimeZones` 247 |
| Revisão de direitos | aprovado com condições: atribuição e termos de cada fonte (revisado em 2026-12-12) |
| Import | `@getpanorama/data/global` |
| SHA-256 do conteúdo | `ec7cb909273e21a7157bab2354f616ecb17b5c6153f0f1e10234239f42cba061` |
| Para recalcular | `countries` de `@getpanorama/data/global/countries` |

**Fontes**

- [Natural Earth](https://www.naturalearthdata.com/): licença [Public domain](https://www.naturalearthdata.com/about/terms-of-use/).
- [GeoNames](https://www.geonames.org/): licença [Creative Commons Attribution 4.0 International (CC BY 4.0)](https://creativecommons.org/licenses/by/4.0/).
- [Twemoji flag graphics](https://github.com/jdecked/twemoji/tree/v17.0.3/assets/svg): licença [Creative Commons Attribution 4.0 International (CC BY 4.0)](https://creativecommons.org/licenses/by/4.0/).
- [Unicode CLDR](https://github.com/unicode-org/cldr-json/tree/49.0.0/cldr-json/cldr-localenames-full/main/pt): licença [Unicode License v3](https://www.unicode.org/license.txt).
- [IANA Time Zone Database](https://www.iana.org/time-zones): licença [Public domain](https://data.iana.org/time-zones/tz-link.html).

**Limitações conhecidas** (Texto do manifesto, em inglês.)

- Natural Earth boundary geometry follows its documented de-facto/disputed-boundary conventions; this is not a legal determination of sovereignty.
- Country and area coverage follows GeoNames countryInfo; it includes territories and may not match every international organization's membership list.
- A boundary can be absent if no ISO alpha-3 match was found in the Natural Earth snapshot.
- Flag SVGs are Twemoji illustrations, not official government artwork; no asset is included when the pinned Twemoji release has no matching regional-indicator flag.
- names.cldrPortuguese is null for codes CLDR does not name, such as the retired AN and CS.
- languageNamesPortuguese holds null for language codes CLDR does not name.
- timeZones lists zone.tab entries; some are IANA links to a zone in another country, and it is empty for codes zone.tab does not list.

## GeoNames populated places: cities15000 extract

| | |
|---|---|
| Conjunto | `global-cities` |
| Versão do conjunto | 0.2.0 |
| Importado em | 2026-12-22 |
| Período de referência | não aplicável |
| Registros | `places` 34.301, `countries` 244, `administrativeDivisions` 3.803 |
| Revisão de direitos | aprovado com condições: atribuição e termos de cada fonte (revisado em 2026-12-12) |
| Import | `@getpanorama/data/global/cities` |
| SHA-256 do conteúdo | `6c8fe369972d85ed39f3f74b93253daeae7acd9c63893357f2df534860ef59b8` |
| Para recalcular | `cities` de `@getpanorama/data/global/cities` |

**Fontes**

- [GeoNames](https://www.geonames.org/): licença [Creative Commons Attribution 4.0 International (CC BY 4.0)](https://creativecommons.org/licenses/by/4.0/).
- [GeoNames first-level administrative divisions](https://www.geonames.org/): licença [Creative Commons Attribution 4.0 International (CC BY 4.0)](https://creativecommons.org/licenses/by/4.0/).

**Limitações conhecidas** (Texto do manifesto, em inglês.)

- This is not a complete list of all cities: cities15000 contains populated places over 15,000 population or capitals.
- Population values and administrative codes are supplied by GeoNames and can be missing or stale; they are not official census counts.
- Administrative codes are GeoNames source codes and are not a global canonical subdivision hierarchy.
- Division codes are GeoNames codes (BR.27 is São Paulo), not ISO 3166-2 codes; some cities carry a level-1 code with no matching division.

## Banco Central do Brasil PTAX: daily closing rates over the last year

| | |
|---|---|
| Conjunto | `bcb-ptax` |
| Versão do conjunto | 0.2.0 |
| Importado em | 2026-12-21 |
| Período de referência | 2025-12-22 – 2026-12-21 |
| Registros | `currencies` 10, `observations` 10, `history` 2.490 |
| Revisão de direitos | aprovado com condições: atribuição e termos de cada fonte (revisado em 2026-12-12) |
| Import | `@getpanorama/data/economics/ptax` |
| SHA-256 do conteúdo | `5af8fa9193b2ed8a53bb04f184a6a32739b5821ad0a69a6a1b1626dca0858fd4` |
| Para recalcular | `currencyQuotes` de `@getpanorama/data/economics/ptax` |

**Fontes**

- [Banco Central do Brasil, PTAX](https://dadosabertos.bcb.gov.br/pt_BR/dataset/taxas-de-cambio-todos-os-boletins-diarios): licença [Open Database License (ODbL)](https://opendatacommons.org/licenses/odbl/1-0/).

**Limitações conhecidas** (Texto do manifesto, em inglês.)

- Reference rates are not a retail exchange offer and do not guarantee a transaction price.
- 10 currencies were queried; 10 have a closing bulletin in the retrieval window: AUD, CAD, CHF, DKK, EUR, GBP, JPY, NOK, SEK and USD. Dates may differ by currency and non-business days have no bulletin.
- The history covers the 365 days before the import; consult the source for older bulletins.

## Eurostat regional population on 1 January: NUTS level 3

| | |
|---|---|
| Conjunto | `eurostat-nuts3-population` |
| Versão do conjunto | 0.1.0 |
| Importado em | 2026-12-12 |
| Período de referência | 2025 – 2025 |
| Registros | `observations` 1.338, `regions` 1.338, `countries` 36 |
| Revisão de direitos | aprovado com condições: atribuição e termos de cada fonte (revisado em 2026-12-12) |
| Import | `@getpanorama/data/europe` |
| SHA-256 do conteúdo | `f4dc6605c59cee2c5d9104636d5ea2695371e54c2093902c8e6b2ef2389f2536` |
| Para recalcular | `europeanRegionalPopulation` de `@getpanorama/data/europe` |

**Fontes**

- [Eurostat](https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data/demo_r_pjanaggr3?lang=en&freq=A&unit=NR&sex=T&age=TOTAL&time=2025): licença [Commercial and non-commercial reuse permitted with source acknowledgement, subject to individual dataset notices and third-party exceptions; dataset source is identified as Eurostat](https://ec.europa.eu/eurostat/help/copyright-notice).

**Limitações conhecidas** (Texto do manifesto, em inglês.)

- Only NUTS-level-3 regions with a non-missing 2025 total-population observation are included; this is not a global or complete European locality registry.
- The period is the population stock on 1 January 2025. It is not a census-only series, a projection, or a population estimate for every region with the same collection method; inspect source flags and metadata.
- Observation status is preserved verbatim (for example, provisional or estimated codes); the snapshot does not interpret or harmonize those flags.
- The source can revise observations and does not expose historical database versions through this API. Panorama preserves each committed snapshot separately.
- NUTS region names, codes and boundaries can change; this dataset does not include geometry or a historical code crosswalk, and similarly named regions must not be assumed identical.
- Population counts across years are not included here; this one-period snapshot cannot support a trend or growth calculation.
