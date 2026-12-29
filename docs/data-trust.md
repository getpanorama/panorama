# Data transparency

This page is generated from the manifests of the datasets the package ships, by `scripts/build-data-trust.mjs`, and a test checks that it matches the data. Nothing here is estimated: every number comes from each dataset's manifest. These are snapshots of a date, not real-time data; check the import date before use. Where each source comes from and the terms for reusing it are in [DATA-LICENSES.md](../DATA-LICENSES.md).

## Check it yourself

Each dataset's `contentSha256` is the SHA-256 of the JSON of its records, in the order the package exports them. This snippet recomputes the PTAX hash; change the import to check another dataset (each section lists it).

```js
import { createHash } from "node:crypto";
import { getDataset } from "@getpanorama/data";
import { currencyQuotes } from "@getpanorama/data/economics/ptax";

const hash = createHash("sha256").update(JSON.stringify(currencyQuotes)).digest("hex");
console.log(hash === getDataset("bcb-ptax")?.contentSha256); // true
```

Before every version, CI and the release gate run `npm run data:validate` (hashes, counts, keys, coordinates, dates, licenses and rights of every dataset) and the full test suite. The changes in each version are in the [changelog](../CHANGELOG.md).

## Countries and areas: geographic reference

| Item | Value |
|---|---|
| Dataset | `global-countries` |
| Dataset version | 0.6.13 |
| Imported on | 2026-12-29 |
| Reference period | not applicable |
| Records | `countriesOrAreas` 250, `withBoundary` 175, `flagImages` 250, `cldrPortugueseNames` 250, `countriesWithTimeZones` 247, `nameLocales` 104, `currencyNameCodes` 153, `languageNameCodes` 280 |
| Rights review | approved with conditions: attribution and each source's terms (reviewed on 2026-12-12) |
| Import | `@getpanorama/data/global/countries` |
| Content SHA-256 | `3b7b3504e494df076738fd453d9e9d92f6ec3a682c270d0a1e48dc3728e06218` |
| To recompute | `countries` from `@getpanorama/data/global/countries` |

**Sources**

- [Natural Earth](https://www.naturalearthdata.com/): license [Public domain](https://www.naturalearthdata.com/about/terms-of-use/).
- [GeoNames](https://www.geonames.org/): license [Creative Commons Attribution 4.0 International (CC BY 4.0)](https://creativecommons.org/licenses/by/4.0/).
- [Unicode CLDR](https://github.com/unicode-org/cldr-json/tree/49.0.0/cldr-json/cldr-localenames-full/main): license [Unicode License v3](https://www.unicode.org/license.txt).
- [Twemoji flag graphics](https://github.com/jdecked/twemoji/tree/v17.0.3/assets/svg): license [Creative Commons Attribution 4.0 International (CC BY 4.0)](https://creativecommons.org/licenses/by/4.0/).
- [IANA Time Zone Database](https://www.iana.org/time-zones): license [Public domain](https://data.iana.org/time-zones/tz-link.html).

**Known limitations**

- Natural Earth boundary geometry follows its documented de-facto/disputed-boundary conventions; this is not a legal determination of sovereignty.
- Country and area coverage follows GeoNames countryInfo; it includes territories and may not match every international organization's membership list.
- capital and currencies are GeoNames countryInfo's and can lag behind real changes; the ones found are corrected and listed in transformations. Capitals are GeoNames' English names, often without accents ("Brasilia"), and a capital that is disputed internationally (Jerusalem) is listed as GeoNames has it, which is not a position on its status. Calling codes are GeoNames' too, with the corrections listed in transformations; Vatican City keeps its assigned +379, though calls reach it through Italy's +39.
- timeZones follow the IANA zone.tab order, not importance: the first zone is not the country's main one (Brazil starts with America/Noronha, Ukraine with Europe/Simferopol).
- sovereignEntity is Natural Earth's own label (SOVEREIGNT), kept as published; it is not a ruling on sovereignty (Natural Earth labels Palestine's as "Israel").
- Kosovo's flag emoji (🇽🇰) is not a standard Unicode flag and shows as the letters XK on most systems; its SVG flag renders everywhere.
- A boundary can be absent if no ISO alpha-3 match was found in the Natural Earth snapshot.
- postalCode is GeoNames' format and pattern: it checks the shape of a code, not that the code exists, and it can be stricter than what people type (the Brazilian pattern requires the hyphen); it is null where GeoNames lists no postal system.
- Flag SVGs are Twemoji illustrations, not official government artwork; no asset is included when the pinned Twemoji release has no matching regional-indicator flag.
- languageNamesPortuguese holds null for language codes CLDR does not name.
- timeZones lists zone.tab entries; some are IANA links to a zone in another country, and it is empty for codes zone.tab does not list.
- names.cldrPortuguese and names.cldrEnglish are null for codes CLDR does not name.
- Name files leave out codes the locale does not name; names are CLDR's, not official short or long forms.
- Language name files leave out rare languages CLDR does not name in that locale (between 51 and 152 of the 280 base codes GeoNames lists).

## GeoNames populated places: cities1000 extract

| Item | Value |
|---|---|
| Dataset | `global-cities` |
| Dataset version | 0.3.1 |
| Imported on | 2026-12-24 |
| Reference period | not applicable |
| Records | `places` 172,388, `countries` 246, `administrativeDivisions` 3,803, `divisionsWithIsoCode` 3,295 |
| Rights review | approved with conditions: attribution and each source's terms (reviewed on 2026-12-23) |
| Import | `@getpanorama/data/global/cities` |
| Content SHA-256 | `f3976716bdf147761ce21213467c56ba77ab7ccfd18b1c64a53aae67af602f1a` |
| To recompute | `cities` from `@getpanorama/data/global/cities` |

**Sources**

- [GeoNames](https://www.geonames.org/): license [Creative Commons Attribution 4.0 International (CC BY 4.0)](https://creativecommons.org/licenses/by/4.0/).
- [GeoNames first-level administrative divisions](https://www.geonames.org/): license [Creative Commons Attribution 4.0 International (CC BY 4.0)](https://creativecommons.org/licenses/by/4.0/).
- [GeoNames second-level administrative divisions](https://www.geonames.org/): license [Creative Commons Attribution 4.0 International (CC BY 4.0)](https://creativecommons.org/licenses/by/4.0/).
- [Wikidata ISO 3166-2 subdivision codes](https://www.wikidata.org/): license [Creative Commons CC0 1.0 Universal (public domain dedication)](https://creativecommons.org/publicdomain/zero/1.0/).

**Known limitations**

- This is not a complete list of all places: cities1000 contains populated places over 1,000 population or seats of divisions down to the third level.
- Population values and administrative codes are supplied by GeoNames and can be missing or stale; they are not official census counts.
- Administrative codes are GeoNames source codes and are not a global canonical subdivision hierarchy.
- Division codes are GeoNames codes (BR.27 is São Paulo); isoCode holds the ISO 3166-2 code (BR-SP) where Wikidata links one, and is null otherwise, for example for territories without ISO subdivisions. Some cities carry a level-1 code with no matching division.
- In the spreadsheets, sigla_uf and codigo_uf of a Brazilian state come from its ISO code and from the first two digits of the 7-digit municipality codes GeoNames gives its places (admin2; the prefix most of them share); GeoNames files a few places under another state's municipality code (Venda Nova do Imigrante, ES, under 3137700).

## Banco Central do Brasil PTAX: daily closing rates over the last year

| Item | Value |
|---|---|
| Dataset | `bcb-ptax` |
| Dataset version | 0.2.3 |
| Imported on | 2026-12-29 |
| Reference period | 2025-12-29 – 2026-12-29 |
| Records | `currencies` 10, `observations` 10, `history` 2,500 |
| Rights review | approved with conditions: attribution and each source's terms (reviewed on 2026-12-12) |
| Import | `@getpanorama/data/economics/ptax` |
| Content SHA-256 | `336f15f11fbf0e31a8c64403b2b8a81d91311f3658d44f82c445d45e635e3ca6` |
| To recompute | `currencyQuotes` from `@getpanorama/data/economics/ptax` |

**Sources**

- [Banco Central do Brasil, PTAX](https://dadosabertos.bcb.gov.br/pt_BR/dataset/taxas-de-cambio-todos-os-boletins-diarios): license [Open Database License (ODbL)](https://opendatacommons.org/licenses/odbl/1-0/).

**Known limitations**

- Reference rates are not a retail exchange offer and do not guarantee a transaction price.
- 10 currencies were queried; 10 have a closing bulletin in the retrieval window: AUD, CAD, CHF, DKK, EUR, GBP, JPY, NOK, SEK and USD. Dates may differ by currency and non-business days have no bulletin.
- The history covers the 365 days before the import; consult the source for older bulletins.

## Eurostat regional population on 1 January: NUTS level 3

| Item | Value |
|---|---|
| Dataset | `eurostat-nuts3-population` |
| Dataset version | 0.1.0 |
| Imported on | 2026-12-12 |
| Reference period | 2025 |
| Records | `observations` 1,338, `regions` 1,338, `countries` 36 |
| Rights review | approved with conditions: attribution and each source's terms (reviewed on 2026-12-12) |
| Import | `@getpanorama/data/europe` |
| Content SHA-256 | `f4dc6605c59cee2c5d9104636d5ea2695371e54c2093902c8e6b2ef2389f2536` |
| To recompute | `europeanRegionalPopulation` from `@getpanorama/data/europe` |

**Sources**

- [Eurostat](https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data/demo_r_pjanaggr3?lang=en&freq=A&unit=NR&sex=T&age=TOTAL&time=2025): license [Commercial and non-commercial reuse permitted with source acknowledgement, subject to individual dataset notices and third-party exceptions; dataset source is identified as Eurostat](https://ec.europa.eu/eurostat/help/copyright-notice).

**Known limitations**

- Only NUTS-level-3 regions with a non-missing 2025 total-population observation are included; this is not a global or complete European locality registry.
- The period is the population stock on 1 January 2025. It is not a census-only series, a projection, or a population estimate for every region with the same collection method; inspect source flags and metadata.
- Observation status is preserved verbatim (for example, provisional or estimated codes); the snapshot does not interpret or harmonize those flags.
- The source can revise observations and does not expose historical database versions through this API. Panorama preserves each committed snapshot separately.
- NUTS region names, codes and boundaries can change; this dataset does not include geometry or a historical code crosswalk, and similarly named regions must not be assumed identical.
- Population counts across years are not included here; this one-period snapshot cannot support a trend or growth calculation.

## Weekly trends: most read Wikipedia articles and news attention by country

| Item | Value |
|---|---|
| Dataset | `weekly-trends` |
| Dataset version | 0.2.2 |
| Imported on | 2026-12-24 |
| Reference period | 2026-12-14 – 2026-12-20 |
| Records | `observations` 2,460, `wikipediaLanguageArticles` 1,500, `wikipediaCountryArticles` 960, `wikipediaLanguages` 30, `wikipediaCountries` 75, `newsCountries` 233 |
| Rights review | approved with conditions: attribution and each source's terms (reviewed on 2026-12-23) |
| Import | `@getpanorama/data/trends` |
| Content SHA-256 | `8d28c40ffd03887e78ce270b1b4a499ea44d275f55d0721d47ce835c2d922ce7` |
| To recompute | `wikipediaTrends` from `@getpanorama/data/trends` |

**Sources**

- [Wikimedia pageviews](https://doc.wikimedia.org/analytics-api/): license [CC0 1.0 (public domain dedication)](https://creativecommons.org/publicdomain/zero/1.0/).
- [GDELT Project](https://www.gdeltproject.org/): license [GDELT terms of use: unlimited and unrestricted use, citation required](https://www.gdeltproject.org/about.html#termsofuse).
- [GeoNames](https://www.geonames.org/): license [Creative Commons Attribution 4.0 International (CC BY 4.0)](https://creativecommons.org/licenses/by/4.0/).

**Known limitations**

- A dated weekly snapshot, not live data; referencePeriod gives the week (Monday to Sunday, UTC).
- Weekly views are the sum of the days an article was in the daily top list; an article read a lot on days it missed the list is undercounted.
- Wikipedia lists show what people read, including adult, violent and crime topics, and can still hold automated traffic Wikimedia did not filter out. The same topic can appear twice under redirect titles.
- Country lists exist only for countries where Wikimedia publishes them (enough readers); their counts are rounded up by Wikimedia for privacy.
- GDELT counts machine-coded news events by where they happened: it measures coverage, not importance, and its coding has errors. Tone ranges roughly from -10 (negative) to +10 (positive).
- baselineRatio is null when there is nothing to compare with: a week among the four previous ones with no views or articles (a new or renamed article, for example), or no daily series. weeklyViews counts one title only; views through redirects are not included, and an article renamed during the five weeks loses its older views.
- views ranks the articles and can differ from the last value of weeklyViews: views sums only the days in the daily top lists.
- Countries GDELT codes without an ISO match (FIPS codes GeoNames does not map) are left out.

## Brazilian area codes (DDD) and the states they cover

| Item | Value |
|---|---|
| Dataset | `br-area-codes` |
| Dataset version | 0.1.2 |
| Imported on | 2026-12-29 |
| Reference period | not applicable |
| Records | `areaCodes` 67, `states` 27, `municipalities` 5,565 |
| Rights review | approved with conditions: attribution and each source's terms (reviewed on 2026-12-23) |
| Import | `@getpanorama/data/brazil/area-codes` |
| Content SHA-256 | `6bc6a842ad5fe399fa420e0cd196be75824054ac7de328378ae28db731065ae1` |
| To recompute | `areaCodes` from `@getpanorama/data/brazil/area-codes` |

**Sources**

- [Anatel](https://www.gov.br/anatel/pt-br/dados/dados-abertos): license [Open data: free use with credit to the source (Anatel open data plan)](https://www.gov.br/anatel/pt-br/assuntos/noticias/anatel-aprova-novo-plano-de-dados-abertos).

**Known limitations**

- Anatel's file is dated by its last-modified header (sourceUpdatedAt); municipalities created after it are not counted. The area codes themselves rarely change.
- The file lists a few municipalities fewer than the current official count (some in Mato Grosso, Mato Grosso do Sul and Piauí), so municipality counts per state can be slightly low; which states each code covers is not affected.
- municipalities counts municipalities per code, not phone numbers or population.
- A code that covers more than one state lists every state, its main state first: the one with the largest share of its own municipalities in the code, not necessarily the one with most municipalities there.
