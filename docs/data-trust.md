# Data transparency

This page is generated from the manifests of the datasets the package ships, by `scripts/build-data-trust.mjs`, and a test checks that it matches the data. Nothing here is estimated: every number comes from each dataset's manifest. These are snapshots of a date, not real-time data; check the import date before use. Where each source comes from and the terms for reusing it are in [DATA-LICENSES.md](../DATA-LICENSES.md).

## Check it yourself

Each dataset's `contentSha256` is the SHA-256 of the JSON of its main record set, in the order the package exports it (each section names that export; other files, such as the PTAX history, have their own hashes in the manifest). This snippet recomputes the PTAX hash; change the import to check another dataset (each section lists it).

```js
import { createHash } from "node:crypto";
import { getDataset } from "@getpanorama/data";
import { currencyQuotes } from "@getpanorama/data/economics/ptax";

const hash = createHash("sha256").update(JSON.stringify(currencyQuotes)).digest("hex");
console.log(hash === getDataset("bcb-ptax")?.contentSha256); // true
```

Before every version, CI and the release gate run `npm run data:validate` (hashes, counts, keys, coordinates, dates, licenses and rights of every dataset) and the full test suite. The changes in each version are in the [changelog](../CHANGELOG.md).

## Countries and areas: geographic reference

- **Dataset:** `global-countries`
- **Dataset version:** 0.7.2
- **Imported on:** 2026-12-31
- **Reference period:** not applicable
- **Records:** `countriesOrAreas` 250, `withBoundary` 175, `flagImages` 250, `cldrPortugueseNames` 250, `countriesWithTimeZones` 247, `nameLocales` 104, `currencyNameCodes` 153, `languageNameCodes` 333, `countriesWithConventions` 250, `countriesWithWikidataId` 250, `countriesWithCapitalIds` 240, `countriesWithOfficialLanguages` 242, `countriesWithDrivingSide` 247, `countriesWithLandlocked` 250, `countriesWithHighestPoint` 231, `countriesWithPopulation` 247, `factNameLocales` 104
- **Rights review:** approved with conditions: attribution and each source's terms (reviewed on 2026-12-12)
- **Import:** `@getpanorama/data/global/countries`
- **Content SHA-256:** `3b7b3504e494df076738fd453d9e9d92f6ec3a682c270d0a1e48dc3728e06218`
- **To recompute:** `countries` from `@getpanorama/data/global/countries`

**Sources**

- [Natural Earth](https://www.naturalearthdata.com/): license [Public domain](https://www.naturalearthdata.com/about/terms-of-use/).
- [GeoNames](https://www.geonames.org/): license [Creative Commons Attribution 4.0 International (CC BY 4.0)](https://creativecommons.org/licenses/by/4.0/).
- [Unicode CLDR](https://github.com/unicode-org/cldr-json/tree/49.0.0/cldr-json/cldr-localenames-full/main): license [Unicode License v3](https://www.unicode.org/license.txt).
- [IANA Time Zone Database](https://www.iana.org/time-zones): license [Public domain](https://data.iana.org/time-zones/tz-link.html).
- [Wikidata facts](https://www.wikidata.org/): license [Creative Commons CC0 1.0 Universal (public domain dedication)](https://creativecommons.org/publicdomain/zero/1.0/).
- [Natural Earth admin-1 states and provinces](https://www.naturalearthdata.com/): license [Public domain](https://www.naturalearthdata.com/about/terms-of-use/).
- [Twemoji flag graphics](https://github.com/jdecked/twemoji/tree/v17.0.3/assets/svg): license [Creative Commons Attribution 4.0 International (CC BY 4.0)](https://creativecommons.org/licenses/by/4.0/).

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
- conventions.json gives CLDR's conventions for each territory, which describe common usage, not law. locale is CLDR's single most likely locale, not a list of the languages used. 0 codes have no UN region (none); Antarctica's subregion is CLDR's QO (Outlying Oceania), which is not a UN M49 code.
- Wikidata and Natural Earth facts: Wikidata coverage: 250 of 250 countries and areas have an item, 240 a capital, 242 official languages, 247 a driving side, 231 a highest point and 247 a population.
- Wikidata and Natural Earth facts: Wikidata is edited by volunteers: a fact can be missing, out of date or contested, and capitals follow Wikidata's statements, which are not a position on disputed status.
- Wikidata and Natural Earth facts: landlocked is null where Wikidata does not class the country as landlocked and Natural Earth can tell neither way (none): Wikidata's class is incomplete, so null is not false.
- Wikidata and Natural Earth facts: population is Wikidata's latest sourced figure (preferred, or normal with a reference), not always the one Wikidata ranks preferred; its year and method vary by country (census, estimate), so figures are not comparable as one series.
- Wikidata and Natural Earth facts: officialLanguages are codes only; names come from global/names (getLanguageName). Countries without an official language on Wikidata have an empty list.
- Wikidata and Natural Earth facts: officialLanguages include languages official in part of a country only, because Wikidata uses the same qualifier (P518) for regions (Belgium's three languages) and for single territories (Spanish in Puerto Rico): the United States lists Spanish, Hawaiian, Samoan, Chamorro and Carolinian, and not English, which Wikidata ranks deprecated at the federal level.
- Wikidata and Natural Earth facts: Name coverage varies by locale: capitals named in 3 to 240 countries, demonyms in 0 to 204, highest points in 0 to 231 per locale. yue-Hans has no labels on Wikidata, so no names; "ca-ES-valencia" has none of its own and uses Catalan's.
- Language name files leave out rare languages CLDR does not name in that locale (between 87 and 200 of the 333 codes).
- Official languages CLDR does not name stay codes in the spreadsheets and have no getLanguageName (en: ami, asq, bib, bjs, bnn, buc, bwg, cal, ckv, cnr, dru, fud, gcl, gcr, jiv, kao, kck, kvk, mey, myk, myq, ndc, nmq, nzs, pbp, pgz, pih, pwn, pyu, sfs, sxr, szy, tao, taq, tay, toi, tss, tsu, vsl, wls, xnb, xsy, ymm, yua, zib; pt: ami, asq, bib, bjs, bnn, buc, bwg, cal, ckv, cnr, dru, fud, gcl, gcr, hif, jam, jiv, kao, kck, kri, kvk, mey, myk, myq, ndc, nmq, nzs, pbp, pgz, pih, pwn, pyu, sfs, sxr, szy, tao, taq, tay, toi, tss, tsu, vsl, wls, xnb, xsy, ymm, yua, zib).

## GeoNames populated places: cities1000 extract

- **Dataset:** `global-cities`
- **Dataset version:** 0.4.0
- **Imported on:** 2026-12-30
- **Reference period:** not applicable
- **Records:** `places` 172,581, `countries` 246, `administrativeDivisions` 3,803, `divisionsWithIsoCode` 3,295, `divisionsWithWikidataId` 3,659, `divisionsWithCapitalId` 3,228, `divisionsWithNeighbours` 3,090, `divisionsWithCrossBorderNeighbours` 3,036, `divisionsWithCoastal` 3,232, `divisionsWithArea` 3,241, `divisionsWithPopulation` 3,188, `divisionNameLocales` 104
- **Rights review:** approved with conditions: attribution and each source's terms (reviewed on 2026-12-23)
- **Import:** `@getpanorama/data/global/cities`
- **Content SHA-256:** `3ba4bd936b87a92e04ca96f36b8b6ba985028fd0f18052b509bee0a533ccbbf8`
- **To recompute:** `cities` from `@getpanorama/data/global/cities`

**Sources**

- [GeoNames](https://www.geonames.org/): license [Creative Commons Attribution 4.0 International (CC BY 4.0)](https://creativecommons.org/licenses/by/4.0/).
- [GeoNames first-level administrative divisions](https://www.geonames.org/): license [Creative Commons Attribution 4.0 International (CC BY 4.0)](https://creativecommons.org/licenses/by/4.0/).
- [GeoNames second-level administrative divisions](https://www.geonames.org/): license [Creative Commons Attribution 4.0 International (CC BY 4.0)](https://creativecommons.org/licenses/by/4.0/).
- [Wikidata ISO 3166-2 subdivision codes](https://www.wikidata.org/): license [Creative Commons CC0 1.0 Universal (public domain dedication)](https://creativecommons.org/publicdomain/zero/1.0/).
- [Wikidata facts](https://www.wikidata.org/): license [Creative Commons CC0 1.0 Universal (public domain dedication)](https://creativecommons.org/publicdomain/zero/1.0/).
- [Natural Earth admin-1 states and provinces](https://www.naturalearthdata.com/): license [Public domain](https://www.naturalearthdata.com/about/terms-of-use/).

**Known limitations**

- This is not a complete list of all places: cities1000 contains populated places over 1,000 population or seats of divisions down to the third level.
- Population values and administrative codes are supplied by GeoNames and can be missing or stale; they are not official census counts.
- Administrative codes are GeoNames source codes and are not a global canonical subdivision hierarchy.
- Places that share a name and first- and second-level division under different GeoNames IDs stay as separate records unless their population is also equal: some are one place GeoNames lists twice (two Acrelândia records 30 km apart, one without population), others are distinct places with the same name.
- Division codes are GeoNames codes (BR.27 is São Paulo); isoCode holds the ISO 3166-2 code (BR-SP) where Wikidata links one, and is null otherwise, for example for territories without ISO subdivisions. Some cities carry a level-1 code with no matching division.
- In the spreadsheets, sigla_uf and codigo_uf of a Brazilian state come from its ISO code and from the first two digits of the 7-digit municipality codes GeoNames gives its places (admin2; the prefix most of them share); GeoNames files a few places under another state's municipality code (Venda Nova do Imigrante, ES, under 3137700). The state rows also give regiao, the region the first digit of codigo_uf stands for.
- In estados-e-provincias.csv, capital is the division's one place GeoNames marks as its seat (PPLA), or with none its one national capital (PPLC), with that place's coordinates; tem_a_capital_do_pais says whether the division holds a PPLC place; fusos_horarios lists the time zones of the division's places, most used first; for Brazil, ddds and municipios_com_ddd_segundo_a_anatel come from the br-area-codes snapshot (Anatel). A place GeoNames files under the wrong division or zone adds that zone to fusos_horarios (America/Santarem in Amazonas), and capital stays empty where GeoNames marks two seats or none.
- Wikidata and Natural Earth facts: Wikidata coverage: 3659 of 3803 divisions have an item, 3228 a capital, 3241 an area and 3188 a population; 3090 have a neighbour list, 3036 a cross-border list and 3232 a coastal flag.
- Wikidata and Natural Earth facts: The areas and populations of Brazilian states on Wikidata mostly cite the figures of Brazil's official statistics office, which Wikidata republishes under CC0; Panorama takes them from Wikidata only.
- Wikidata and Natural Earth facts: Wikidata's P47 can include borders across water and can miss some; it is used unchecked where Natural Earth cannot verify it. Natural Earth's adjacency follows its 1:10m polygons and boundary conventions, not a legal determination. Where Natural Earth draws different units than GeoNames (Kenya's former provinces, Nepal's former zones, Morocco's former regions, Vietnam's provinces before the 2025 merger), its polygons match nothing, and the cross-border lists of the divisions they touch are null.
- Wikidata and Natural Earth facts: coastal counts any outline near no other admin-1 polygon: the sea, the Caspian Sea (AZ.08, AZ.09, AZ.17, AZ.29, AZ.30, AZ.32, AZ.36, AZ.49, AZ.53, AZ.54, AZ.60, AZ.63, KZ.06, KZ.09, TM.02 of countries that are landlocked are coastal on it), and gaps Natural Earth leaves along wide rivers and estuaries (the District of Columbia reads as coastal from the Potomac and Anacostia). Small coasts under 1 km at 1:10m read as false; a longer minimum would drop real short coasts (Monaco, Gibraltar, Melilla).
- Wikidata and Natural Earth facts: Division populations and areas are Wikidata's latest figures, with mixed years and methods; they are not comparable as one series.
- Wikidata and Natural Earth facts: Where Wikidata has no item with the division's GeoNames ID, the Natural Earth polygon's item is used, and Natural Earth sometimes names a narrower unit (Monaco-Ville for the municipality of Monaco, the Gaza governorate for the Gaza Strip) or a city with the ISO code (Benghazi, Al Wakrah); its facts are that item's. Demonyms with two unqualified forms of the same rank stay empty (Espírito Santo: capixaba and espírito-santense).
- Wikidata and Natural Earth facts: Name coverage varies by locale: divisions named in 34 to 3646 of 3803 per locale, capitals in 8 to 3226, demonyms in 0 to 125; yue-Hans none.

## Banco Central do Brasil PTAX: daily closing rates over the last year

- **Dataset:** `bcb-ptax`
- **Dataset version:** 0.2.4
- **Imported on:** 2026-12-30
- **Reference period:** 2025-12-30 – 2026-12-30
- **Records:** `currencies` 10, `observations` 10, `history` 2,500
- **Rights review:** approved with conditions: attribution and each source's terms (reviewed on 2026-12-12)
- **Import:** `@getpanorama/data/economics/ptax`
- **Content SHA-256:** `cf5aca74c3068f9374a264cac4c77ecf0292f9e9469a3c1c48583d6d46b50a8d`
- **To recompute:** `currencyQuotes` from `@getpanorama/data/economics/ptax`

**Sources**

- [Banco Central do Brasil, PTAX](https://dadosabertos.bcb.gov.br/pt_BR/dataset/taxas-de-cambio-todos-os-boletins-diarios): license [Open Database License (ODbL)](https://opendatacommons.org/licenses/odbl/1-0/).

**Known limitations**

- Reference rates are not a retail exchange offer and do not guarantee a transaction price.
- 10 currencies were queried; 10 have a closing bulletin in the retrieval window: AUD, CAD, CHF, DKK, EUR, GBP, JPY, NOK, SEK and USD. Dates may differ by currency and non-business days have no bulletin.
- The history covers the 365 days before the import; consult the source for older bulletins.

## Eurostat regional population on 1 January: NUTS level 3

- **Dataset:** `eurostat-nuts3-population`
- **Dataset version:** 0.1.0
- **Imported on:** 2026-12-12
- **Reference period:** 2025
- **Records:** `observations` 1,338, `regions` 1,338, `countries` 36
- **Rights review:** approved with conditions: attribution and each source's terms (reviewed on 2026-12-12)
- **Import:** `@getpanorama/data/europe`
- **Content SHA-256:** `f4dc6605c59cee2c5d9104636d5ea2695371e54c2093902c8e6b2ef2389f2536`
- **To recompute:** `europeanRegionalPopulation` from `@getpanorama/data/europe`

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

- **Dataset:** `weekly-trends`
- **Dataset version:** 0.2.3
- **Imported on:** 2026-12-30
- **Reference period:** 2026-12-21 – 2026-12-27
- **Records:** `observations` 2,549, `wikipediaLanguageArticles` 1,500, `wikipediaCountryArticles` 1,049, `wikipediaLanguages` 30, `wikipediaCountries` 94, `newsCountries` 231
- **Rights review:** approved with conditions: attribution and each source's terms (reviewed on 2026-12-23)
- **Import:** `@getpanorama/data/trends`
- **Content SHA-256:** `189ed1ab29554c73c1fbaabab442a05013c9b45dce65f18b64bb9c4c42497e03`
- **To recompute:** `wikipediaTrends` from `@getpanorama/data/trends`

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

- **Dataset:** `br-area-codes`
- **Dataset version:** 0.1.2
- **Imported on:** 2026-12-29
- **Reference period:** not applicable
- **Records:** `areaCodes` 67, `states` 27, `municipalities` 5,565
- **Rights review:** approved with conditions: attribution and each source's terms (reviewed on 2026-12-23)
- **Import:** `@getpanorama/data/brazil/area-codes`
- **Content SHA-256:** `6bc6a842ad5fe399fa420e0cd196be75824054ac7de328378ae28db731065ae1`
- **To recompute:** `areaCodes` from `@getpanorama/data/brazil/area-codes`

**Sources**

- [Anatel](https://www.gov.br/anatel/pt-br/dados/dados-abertos): license [Open data: free use with credit to the source (Anatel open data plan)](https://www.gov.br/anatel/pt-br/assuntos/noticias/anatel-aprova-novo-plano-de-dados-abertos).

**Known limitations**

- Anatel's file is dated by its last-modified header (sourceUpdatedAt); municipalities created after it are not counted. The area codes themselves rarely change.
- The file lists a few municipalities fewer than the current official count (some in Mato Grosso, Mato Grosso do Sul and Piauí), so municipality counts per state can be slightly low; which states each code covers is not affected.
- municipalities counts municipalities per code, not phone numbers or population.
- A code that covers more than one state lists every state, its main state first: the one with the largest share of its own municipalities in the code, not necessarily the one with most municipalities there.

## Biomes of the Brazilian states

- **Dataset:** `br-biomes`
- **Dataset version:** 0.1.0
- **Imported on:** 2026-12-30
- **Reference period:** not applicable
- **Records:** `states` 27, `biomes` 6, `stateBiomePairs` 48, `nameLocales` 72
- **Rights review:** approved with conditions: each source's terms; attribution recommended, not required (reviewed on 2026-12-29)
- **Import:** `@getpanorama/data/brazil/biomes`
- **Content SHA-256:** `cb4202f03ce57a36e8645ac0b5401a70ab2d36c6831793debf75ccc4667d4071`
- **To recompute:** `stateBiomes` from `@getpanorama/data/brazil/biomes`

**Sources**

- [Panorama biome list](https://github.com/getpanorama/panorama): license [Creative Commons CC0 1.0 Universal (public domain dedication)](https://creativecommons.org/publicdomain/zero/1.0/).
- [Wikidata biome names](https://www.wikidata.org/): license [Creative Commons CC0 1.0 Universal (public domain dedication)](https://creativecommons.org/publicdomain/zero/1.0/).

**Known limitations**

- A state is listed in a biome when any part of its territory lies in it, however small: Minas Gerais lists Caatinga for its far north. Four states lie in three biomes (Bahia, Mato Grosso, Mato Grosso do Sul, Minas Gerais).
- Older maps and other classifications differ: vegetation maps put a strip of Caatinga in Maranhão, which the 2019 biome map does not, and a 2025 revision of the map moved the Atlantic Forest and Cerrado boundary in parts of Minas Gerais and São Paulo. The list follows the 2019 map.
- The list follows the biome map of 2019 at its scale. Small enclaves mapped inside another biome are not listed (savanna patches in Amapá, Roraima and Pará count as Amazônia), and the legal area of the Atlantic Forest protection law is wider than the biome: Ceará and Piauí are not listed in Mata Atlântica.
- Biome names are missing where Wikidata has no label: 98 of 104 locales lack at least one name. The Wikidata items are broader concepts for some biomes (Pampa is the item of the Pampas grassland, which goes beyond Brazil), so a name may be the broader region's.
- Wikidata's Chinese label for Caatinga is wrong ("植物图鉴", "植物圖鑑", "plant field guide") and is kept as published, so getBiomeName("caatinga", "zh") returns it; use the Portuguese or English name for Chinese text until Wikidata is corrected.
