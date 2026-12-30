# Data sources and licenses

The Apache-2.0 license in [LICENSE](LICENSE) covers Panorama's **code**. It does **not** cover the data or the illustrations: each dataset keeps the terms of its sources, summarized below and recorded in the manifest that ships with the data. When you redistribute data, keep the attribution and follow each source's terms. PTAX is under the ODbL: redistributed derivative databases must stay under the same license.

This page says where each dataset comes from and what you may do with it. The current version, counts, hash and known limitations of each dataset are on the [Data transparency](docs/data-trust.md) page, generated from the manifests. All data is a snapshot: it shows what the source published on the import date.

## Commercial use

Yes: you can use all seven datasets in commercial products, for free, as long as you keep the attribution and follow the conditions below. Copy the attribution text next to the data or in your product's credits. The spreadsheets attached to each GitHub Release come with `LICENCAS.md`, which gives the attribution for each one.

- **`global-countries`:** GeoNames and Twemoji under CC BY 4.0, Unicode CLDR under the Unicode License v3, Natural Earth and IANA tz in the public domain, Wikidata facts under CC0. Attribution: "GeoNames geographical database, https://www.geonames.org/. Twemoji graphics © Twitter, Inc. and other contributors, licensed under CC BY 4.0. Country, currency and language names in many languages from the Unicode CLDR Project, © Unicode, Inc., under the Unicode License v3. Made with Natural Earth." CC BY 4.0 asks you to say if you changed the data; the Unicode License asks you to keep its notice ([LICENSES/Unicode-3.0.txt](LICENSES/Unicode-3.0.txt)). No share-alike.
- **`global-cities`:** GeoNames, CC BY 4.0, Wikidata ISO 3166-2 codes and division facts, CC0, and Natural Earth admin-1 adjacency and coastlines, public domain. Attribution: "GeoNames geographical database, https://www.geonames.org/". Say if you changed the data. No share-alike.
- **`bcb-ptax`:** Banco Central do Brasil, ODbL 1.0. Attribution: "Banco Central do Brasil — PTAX", with a notice that the data is under the ODbL 1.0. **Share-alike applies:** a database you redistribute or adapt from it must stay under the ODbL; charts, reports and software built with it don't (details below).
- **`eurostat-nuts3-population`:** Eurostat reuse notice. Attribution: "Eurostat, Population on 1 January by broad age group, sex and NUTS 3 region, dataset demo_r_pjanaggr3, extracted 2026-12-12", and state your changes and the snapshot date, with a disclaimer that Eurostat is not responsible for the adapted data. Commercial reuse covers EU, EFTA and candidate countries, which are all 36 countries in this dataset. Don't suggest endorsement by Eurostat. No share-alike.
- **`br-area-codes`:** Anatel open data, free to use with credit to the source. Attribution: "Area codes from Anatel (Agência Nacional de Telecomunicações), Códigos Nacionais open data." No share-alike.
- **`br-biomes`:** manually compiled by Panorama and dedicated to the public domain under CC0 1.0, with biome names from Wikidata (CC0). No condition; the suggested credit is "Biomes per state manually compiled by Panorama from the official biome map (2019); names from Wikidata".
- **`weekly-trends`:** Wikimedia pageviews under CC0 (no condition) and GDELT news event data, free for any use including commercial. Attribution: "News event data from the GDELT Project, https://www.gdeltproject.org/. Pageview data from the Wikimedia Foundation (CC0). FIPS to ISO country codes from GeoNames." **GDELT requires the citation and the link** wherever you use or redistribute the news data. No share-alike.

## `global-countries`

- **Natural Earth:** world administrative boundaries at 1:110m scale, used for the country outlines. Public domain for the geographic data used in this project. Suggested credit: "Made with Natural Earth". The geometry follows Natural Earth's cartographic conventions for disputed areas and makes no legal claim about sovereignty. [Terms](https://www.naturalearthdata.com/about/terms-of-use/)
- **GeoNames `countryInfo.txt`:** countries and areas, with codes, capitals, continents, languages, currencies and neighbors. CC BY 4.0; attribute GeoNames with a link or a reference. [Data terms](https://www.geonames.org/export/)
- **Unicode CLDR 49.0.0:** Brazilian Portuguese country and language names (`names.cldrPortuguese`, `languageNamesPortuguese`) and the country, currency and language names in 104 languages of `global/names` (`names/*.json`, `currency-names/*.json`, `language-names/*.json`), and the country conventions of `global/conventions` (`conventions.json`: week, hour cycle, measurement system, paper size, UN M49 region, likely locale and currency digits, from the supplemental data), under the Unicode License v3, which allows use, copying, modification and redistribution as long as the copyright and permission notice accompanies the data. The notice is in [LICENSES/Unicode-3.0.txt](LICENSES/Unicode-3.0.txt). [CLDR](https://cldr.unicode.org/)
- **Wikidata facts:** capitals (P36, current only), demonyms (P1549), official languages (P37), driving side (P1622), landlocked (instance of Q123480), highest point (P610) and its elevation (P2044), and population (P1082, preferred or latest, with its year), with the names of capitals, demonyms and highest points in every CLDR locale (`facts.json`, `fact-names/*.json`). CC0 1.0 (public domain dedication); no attribution required, Wikidata is named in the manifest with every query and response hash. [Licensing](https://www.wikidata.org/wiki/Wikidata:Licensing)
- **Natural Earth admin-1 states and provinces (v5.1.2, 1:10m):** used only to tell whether a country with no landlocked class on Wikidata has any coastal division. Public domain. [Terms](https://www.naturalearthdata.com/about/terms-of-use/)
- **IANA Time Zone Database (tzdata 2026f):** time zones by country (`timeZones`), from `zone.tab`. The data is in the public domain, according to the `LICENSE` file in the distribution. [tz](https://www.iana.org/time-zones)
- The dataset combines and normalizes data from these sources. The manifest keeps the attribution, URL and response hash for each source.

### Flag images

- **Twemoji v17.0.3:** 250 SVG flag illustrations, licensed under CC BY 4.0. Each country can use the Unicode `flagEmoji` field or the local `flagImage` path. The original license sits next to the files in `datasets/geography/global-countries/flags/LICENSE-GRAPHICS`; the credits and the hash of each image are in the manifest of the global dataset.
- The images are illustrations, not official reproductions supplied by governments. Every country also has the Unicode emoji as a separate alternative.
- The required attribution is "Twemoji graphics © Twitter, Inc. and other contributors", with a reference to the CC BY 4.0 license.

## `global-cities`

- **GeoNames `cities1000.zip`:** 172,388 places in 246 countries and areas: places with more than 1,000 inhabitants, and seats of divisions down to the third level. Population, when present, is the value recorded in GeoNames. This is not a complete registry of municipalities or cities, and its data may be incomplete.
- **GeoNames `admin1CodesASCII.txt` and `admin2Codes.txt`:** 3,803 first-level divisions (states, provinces, regions), linked to cities through `administrativeCodes.level1`, and the name of each place's second-level division (`administrativeLevel2Name`, the municipality in Brazil). The codes are GeoNames codes (`BR.27` is São Paulo), and some cities have a code with no matching division.
- **Wikidata:** the ISO 3166-2 code of 3,295 divisions (`isoCode`, `BR-SP`), under CC0 1.0 (public domain dedication; no attribution required, Wikidata is still named in the manifest). [Licensing](https://www.wikidata.org/wiki/Wikidata:Licensing)
- **Wikidata facts:** for each division with a Wikidata item, its capital (P36), demonym (P1549), area (P2046), population (P1082 with its year) and bordering divisions (P47, used for a country when they are complete), with the division, capital and demonym names in every CLDR locale (`division-facts/*.json`, `division-names/*.json`). CC0 1.0. The areas and populations of Brazilian states on Wikidata mostly cite IBGE figures, which Wikidata republishes under CC0; Panorama takes them from Wikidata only, never from IBGE.
- **Natural Earth admin-1 states and provinces (v5.1.2, 1:10m):** the shared borders between divisions (for countries where Wikidata's are incomplete, and across countries) and whether a division is coastal (at least 1 km of coastline). Public domain; suggested credit "Made with Natural Earth". The geometry follows Natural Earth's conventions for disputed areas. [Terms](https://www.naturalearthdata.com/about/terms-of-use/)
- **License:** Creative Commons Attribution 4.0, for the GeoNames files. The attribution "GeoNames geographical database" and the link to GeoNames are kept in the manifest, with the hash of the original file and the transformations. [Terms](https://www.geonames.org/export/)

## `bcb-ptax`

- **Banco Central do Brasil, PTAX:** the closing bulletins for every business day of the 365 days before the import, and the latest closing rate for each of the ten currencies the Central Bank publishes (USD, EUR, GBP, JPY, AUD, CAD, CHF, DKK, NOK, SEK). Buy and sell rates are kept separate, each currency has its own date, and days without trading have no bulletin. The data comes from the source's OData API. These are market reference rates, not a retail exchange offer.
- **License:** the dataset's official page on the BCB Open Data Portal states the Open Database License (ODbL) 1.0. [PTAX catalog](https://dadosabertos.bcb.gov.br/dataset/taxas-de-cambio-todos-os-boletins-diarios) · [ODbL 1.0 text in this package](LICENSES/ODbL-1.0.txt) · [ODbL 1.0 (opendatacommons.org)](https://opendatacommons.org/licenses/odbl/1-0/). The manifest includes the source, the endpoint, the response hashes and the limits on how the rate can be used.
- **What the ODbL requires, separately from the code license:**
  1. **Attribution:** credit the Banco Central do Brasil as the source.
  2. **License notice:** when you redistribute the PTAX files (JSON, CSV), state that they are under the ODbL 1.0 and include the license text or its address. This package includes the text in `LICENSES/ODbL-1.0.txt`.
  3. **Share-alike:** the files `datasets/economics/bcb-ptax/*`, `cotacoes-ptax-banco-central.csv` and `cotacoes-ptax-historico.csv` are a **derivative database** (selection, normalization and renaming of fields). If you redistribute them, or publish a database adapted from them, it must stay under the ODbL.
  4. **Produced works** (charts, reports, analyses) made with this data do not need to be under the ODbL, but must state where the data comes from.
  5. **Software that queries the database** does not become ODbL. Panorama's code stays under Apache-2.0.
  6. **Don't mix PTAX with other data in the same file**: that could extend share-alike to the whole.
- The Apache-2.0 license does **not** apply to the PTAX data, and the ODbL does **not** apply to Panorama's code.

## `eurostat-nuts3-population`

- **Eurostat, table `demo_r_pjanaggr3`:** total population on January 1, 2025, by NUTS 3 region: 1,338 regions in 36 countries and areas. It keeps the name, the code, an explicit link to the country, the value, and the original status (`e`, `p` or none), without interpreting it.
- The public Statistics API returns JSON-stat 2.0, is free and needs no authentication. The database can be updated up to twice a day, but the API only serves the current version, with no history of earlier snapshots. The pinned importer requests only 2025 and records the source's update time and the hash of the response. [Dataset and coverage](https://ec.europa.eu/eurostat/databrowser/view/demo_r_pjanaggr3/default/map?lang=en), [official API](https://ec.europa.eu/eurostat/en/web/user-guides/data-browser/api-data-access/api-introduction).
- **License: confirmed, with conditions, for the subset used.** The Eurostat notice allows commercial and non-commercial reuse of statistical data with attribution; individual conditions and third-party data are exceptions. The table's metadata names Eurostat as the source. The manifest and the CSV record the source, date, changes, attribution, hashes and a notice that the adaptation is Panorama's responsibility. **The notice allows commercial reuse only for data on EU Member States, EFTA countries and official candidate countries;** for other countries, only non-commercial reuse is allowed. All 36 countries in this dataset belong to those groups, and `validators/eurostat-regional-population.mjs` prevents a country outside them from entering the snapshot without a review. Do not suggest endorsement by the European Commission or Eurostat. This decision does not apply to other tables or assets on the portal. [General conditions and exceptions](https://ec.europa.eu/eurostat/help/copyright-notice).

## `weekly-trends`

- **Wikimedia pageviews (Analytics API):** the daily lists of most read articles per Wikipedia edition (`top`) and per country (`top-per-country`), summed over one week. The pageview datasets are under the CC0 public domain dedication. Only titles, links and view counts are stored, never article text. Wikimedia publishes country lists only where enough people read, and rounds those counts up for privacy. [Terms](https://dumps.wikimedia.org/legal.html)
- **GDELT 1.0 daily event files:** machine-coded news events, counted by the country where they happened, with the number of articles and their average tone. GDELT's terms allow unlimited use, including commercial, and redistribution in any form, provided every use cites the GDELT Project with a link to https://www.gdeltproject.org/. Only these weekly aggregates are stored, never news text or links. [Terms of use](https://www.gdeltproject.org/about.html#termsofuse)
- **GeoNames `countryInfo.txt`:** maps GDELT's FIPS 10-4 country codes to ISO alpha-2. CC BY 4.0.
- The lists show what people read and what the news covered, including adult, violent and crime topics, as the sources report them.

## `br-area-codes`

- **Anatel, Códigos Nacionais (`PGCN.csv`):** the file that assigns each Brazilian municipality to its area code. Anatel's open data plan publishes its data under an open license that allows free use, limited to crediting the source. Panorama keeps only the relation between each code and the states it covers, with how many municipalities each state holds; the file's municipality codes are not redistributed. [Open data plan](https://www.gov.br/anatel/pt-br/assuntos/noticias/anatel-aprova-novo-plano-de-dados-abertos)

## `br-biomes`

- **Panorama biome list:** which of Brazil's six biomes (Amazônia, Caatinga, Cerrado, Mata Atlântica, Pampa, Pantanal) each of the 27 states lies in, manually compiled by Panorama from IBGE's official biome map of 2019, at a scale of 1:250,000 ([Biomas e Sistema Costeiro-Marinho do Brasil](https://www.ibge.gov.br/geociencias/informacoes-ambientais/vegetacao/15842-biomas.html)). Only the short list of facts is written down; no map, geometry or table is copied. Panorama dedicates the list to the public domain under CC0 1.0.
- **Wikidata:** the biome names in other languages, from the labels of each biome's item. CC0 1.0.

## Review of the terms

The terms were reviewed from each source's public pages between 2026-12-12 and 2026-12-29, for the files the package ships. This is not legal advice, and it says nothing about uses outside those files.

**`global-countries`:** redistribute: yes, with the credits; commercial use: yes. Credit Natural Earth, GeoNames, Twemoji and Unicode CLDR; keep the Unicode notice.

**`global-cities`:** redistribute: yes, with the credits; commercial use: yes. Credit GeoNames, link to it and say if you changed the data; Wikidata and Natural Earth need no credit.

**`bcb-ptax`:** redistribute: yes, under the ODbL; commercial use: yes. Credit the Central Bank of Brazil; an adapted database stays under the ODbL.

**`eurostat-nuts3-population`:** redistribute: yes, with the credits; commercial use: yes, for the countries in this dataset. Credit Eurostat, state your changes, don't suggest endorsement.

**`weekly-trends`:** redistribute: yes; commercial use: yes. Cite the GDELT Project with a link; credit GeoNames for the code mapping.

**`br-area-codes`:** redistribute: yes; commercial use: yes. Credit Anatel.

**`br-biomes`:** redistribute: yes; commercial use: yes. Nothing required (CC0); credit suggested.

## Manifests, hashes and rights records

Each dataset has a manifest in `datasets/` with its source, import date, reference period, content hash, transformations and limitations. `getDataset(id)` exposes this metadata, and the CLI writes a `<file>.meta.json` sidecar with every export. The maintainer updates a dataset with its importer (for example `npm run data:update:europe`) and checks it with `npm run data:validate`.

`contentSha256` is the SHA-256 of `JSON.stringify` of the records. For PTAX, it covers the latest rates; `historySha256` covers the history, and `versionHash` combines the two. A hash detects changes to the content, but it does not prove the source was right, does not identify who published it, and is not a signature.

The manifests also carry `rightsReview` and `redistribution`: use, redistribution, commercial use, attribution, share-alike, restrictions and the URL of the terms. `conditional` means a documentary review allows use within the subset and conditions described. It is not legal advice, and missing metadata does not mean approval.
