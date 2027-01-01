# Changelog

## 1.22.0
Questions as people type them.

- `getCurrencyQuote(code)` without a date gives the newest closing in the snapshot. The error for a `Date` now suggests the day in Brasília, not the UTC day.
- `getAreaCodesByState` takes a state's name (`"Minas Gerais"`, `"sao paulo"`). `getAdministrativeDivision(name, country)` takes a division's name along with a country. `searchCities(country, "", { division })` lists every place of that division.
- CLI: questions typed as they are said work (`panorama populacao do japao`, `estados do brasil`, `cotacao do dolar ontem`, `ddd de campinas`). `rate` takes `ontem` and `yesterday`. A date after the snapshot's newest closing says so, instead of "no bulletin that day". `trends`, `biomes` and `--last` point to what does exist.
- MCP: `get_exchange_rates` reads `15/03/2026` as a date. Fixed values ignore case (`"Wikipedia"`). A country's exact name in Spanish, French, German or Italian is found (`"Deutschland"`).

## 1.21.0
Use it by intuition: names, typos and the words people guess.

- `getCountry` also takes a country's exact English or Portuguese name (`"Germany"`, `"Alemanha"`, `"estados unidos"`; case and accents ignored) when only one country has it, so `getCountry("Alemanha")` is Germany instead of `undefined`. Codes still win; part of a name is still for `searchCountries`.
- Functions that take a country (`loadCities`, `searchCities`, `getCitiesByCountry`, `getAdministrativeDivisions`, `loadAdministrativeDivisions`, `searchAdministrativeDivisions`, `getCountryBoundary`) take the same names. An unknown country still gives `[]` (or `undefined`); 2.0 will make it an error. `loadAdministrativeDivisions` now also takes the aliases the others took (`"UK"`, `"EUA"`).
- New `getCurrencyQuote(code, date)` in `economics/ptax`: the PTAX closing in force on a date, that day's or, on a weekend or holiday, the previous business day's.
- `searchCities`' `division` option takes a division's name (`"Île-de-France"`, `"São Paulo"`) as well as its codes. `searchCities("Campinas")` says the country comes first.
- Spreadsheets: `lugares-povoados-do-mundo.csv` gains `parte_de_outro_lugar` (`sim` for a neighborhood or district already counted in its city); `paises-e-territorios.csv` gains `fonte` and `snapshot_importado_em`, like the others; new `ddd-por-estado-longo.csv`, one row per area code and state; `LICENCAS.md` gives a credit line to copy for each file.
- CLI: `city`, `state` and other natural words work as commands; `help <command>` shows that command; a mistyped command gets "Did you mean"; `--csv` is `--format csv`. `rate` takes `today` and `15-03-2026`, says when a date is not one, and answers a date on its first line.
- CLI and MCP: a misspelled country is read as the nearest name when only one is close ("Brazl" as Brazil, with a note), or suggested; a state, a capital or a Brazilian city given as a country is named, with the command or call that finds it. `get_exchange_rates` for a day without a bulletin returns the closing in force that day. `get_country` and `list_countries` give the capital accented and in the requested language ("Brasília", "Berlim").

## 1.20.0
Exchange rates on a date, at the shell.

- `panorama rate dólar 2026-03-15` (or `15/03/2026`) gives the week up to that day; the last line is the closing in force on it, the previous business day's on a weekend or holiday.

## 1.19.0
Official languages by name, and countries by driving side.

- `find_places` and `panorama places` treat "New York", "Mexico" or "Kuwait" as GeoNames' "New York City", "Mexico City" and "Kuwait City": an exact match, first and without a "contains it" note.
- `global-countries`: `getLanguageName` names official languages from `getCountryFacts` that GeoNames does not list, as CLDR names them: China's `cmn` is "Chinese, Mandarin" ("chinês, mandarim"), Afghanistan's `prs` "Dari", Cape Verde's `kea` "Kabuverdianu". In the countries spreadsheet, `idiomas_oficiais` has a bare code in 26 rows instead of 36; the codes CLDR does not name (mostly sign and indigenous languages) are listed in the manifest.
- MCP: `list_countries` filters by `drivingSide` (`"left"`, `"right"`) and `landlocked`, from the facts in `global/facts`; a country without a value matches neither.
- Spreadsheets: `idiomas_oficiais` gives the English name where Portuguese has none ("Fiji Hindi", "Krio"), instead of the code.
- The CLI prints a source two datasets share (GeoNames, Natural Earth) once in its `Source:` line.

## 1.18.0
Capitals by their local names.

- A capital given as a country (`panorama country Londres`, MCP `get_country`) now names its country in the error instead of "No country matches".
- `panorama places` and the MCP `find_places` find a capital by its Portuguese, Spanish, French, German or Italian name (`Londres`, `Roma`, `Pequim`), read as its GeoNames English name, with a note.
- `panorama rate franco suíço` works without quotes, like the other lookups.

## 1.17.0
Area codes by city name.

- `panorama ddd Campinas` and the MCP `get_area_codes` take a Brazilian city name: the answer is its state's area codes, with a note that the data lists codes per state, not per city.

## 1.16.0
The countries spreadsheet counts real time zones.

- Spreadsheets: `paises-e-territorios.csv` has two new last columns, `fusos_utc` and `quantidade_de_fusos_utc`: the country's distinct standard-time UTC offsets (Brazil: 4), next to `fusos_horarios`, which lists IANA zone names (Brazil: 16). Existing columns are unchanged. The offsets come from a table written at import (`scripts/time-zone-offsets.json`), so the file is the same whatever Node.js version builds it.

## 1.15.0
Shorter PTAX answers for agents, apostrophe search, documented source limits.

- MCP: `get_exchange_rates` takes `quotes: false` to return only the summary of a history (a year of daily quotes is about 15 KB of an agent's context).
- Search: a space typed where a name has an apostrophe finds it ("Santa Bárbara D Oeste" finds Santa Bárbara d'Oeste).
- CLI: a negative `--limit` gets the range error instead of "Missing value".
- Data: news attention maps GDELT's codes for Wake, Palmyra and Johnston atolls to the United States Minor Outlying Islands (from the next weekly import).
- Docs: limitations of the sources: territories inside their sovereign's boundary, Eurostat's overseas regions and Svalbard, Traditional script in some Chinese names.

## 1.14.0
Fixes from a full audit: country names work everywhere, fairer news counts, clearer MCP answers.

- Data: weekly news attention now counts GDELT's older codes for Serbia (RB) and the Gaza Strip (GZ), which were dropped (about two thirds of Serbia's articles on some days); codes no table maps are reported by the importer. Week of 2026-12-21 to 2026-12-27.
- Data: places that share a name, state and population but lie in different second-level divisions or more than 10 km apart are no longer removed as GeoNames duplicates (Nocatee, Florida: two places 328 km apart); 43 places are back.
- Data: the `global/facts` limitations say that official languages include languages official in part of a country only (the United States lists Spanish and Hawaiian, not English, as Wikidata has it).
- Spreadsheets: in `em-alta-na-wikipedia.csv` and `atencao-do-noticiario-por-pais.csv`, `vezes_o_normal` is empty where `base_pequena` is `sim`, so sorting by it shows real spikes first (the library keeps the number); `lista` says `por país`, with the accent (was `por pais`).
- Countries: every function that takes a country now accepts the common names and abbreviations `getCountry` accepts (`"UK"`, `"USA"`, `"EUA"`, `"Holland"`): divisions, cities, facts, names, conventions, boundaries and trends returned nothing for them.
- `getCountryCodesInRegion("5")` reads it as `"005"`.
- TypeScript: `locale` in country options accepts any string, as the code always did (`navigator.language`).
- MCP: `find_places` gives each place's UTC offset and local time at the time of the call; `translate_names` takes country codes and names as the other tools do; clearer descriptions (PTAX history is the 12 months before the snapshot; biomes are per state). The MCP Registry entry has a title, a website and a description that names what the data covers.
- Docs: `getCountryBoundary` returns a record with a GeoJSON `geometry`; what each dataset's `contentSha256` covers.
- MCP: the server reads each message once and caps it at 4 MiB; a longer line gets a parse error and the session goes on (a client that never sent a newline could make it slow and large).
- CLI: error messages show control characters typed in arguments as `\u` escapes instead of sending them to the terminal.
- Publish workflow: refuses a version input that is not a plain semver.

## 1.13.3
Listed in the official MCP Registry.

- Release: 1.13.2 was tagged but never published: its Publish workflow used an action this repository does not allow and stopped at startup. 1.13.3 carries the same changes, with the MCP Registry publisher checked by SHA-256.

## 1.13.2
Not published (see 1.13.3).

- MCP: the package declares its name in the official MCP Registry (`mcpName`: `io.github.getpanorama/data`), and each release is listed there after it reaches npm, so AI clients that browse the registry can find the server.

## 1.13.1
Docs only.

- Docs: `global/conventions` notes where its CLDR 49 values differ from the older CLDR in browsers and Node.js (the 24-hour clock in Argentina, Chile, Paraguay, Uruguay and Zambia).

## 1.13.0
Country conventions from Unicode CLDR: week, clock, units, paper size and UN regions.

- New `global/conventions`: how each country usually writes dates, times and measures, from Unicode CLDR. `getCountryConventions("BR")` gives the UN M49 region and subregion, the most likely locale (`"pt-BR"`), the first day of the week and the weekend (numbered like `Intl.Locale.prototype.getWeekInfo()`), the 12- or 24-hour clock as an Intl `hourCycle`, the measurement system, temperature unit, paper size and the decimal digits of each currency (`JPY` 0). `getCountryCodesInRegion("005")` lists the countries in a region or subregion. About 5 KB gzipped; no country records loaded.
- MCP: `get_country` answers with the conventions, and `list_countries` filters by UN region or subregion (`unRegion: "005"`).
- Docs: a Python example that prints one month of PTAX closing rates and the average selling rate, by [@FGCGDroid](https://github.com/FGCGDroid).
- Spreadsheet: `paises-e-territorios.csv` gains the UN region and subregion, likely locale, first day of the week, weekend, clock, measurement system, temperature unit, paper size and currency digits, after the existing columns.

## 1.12.0
A smaller footprint for AI assistants and Next.js, and shorter docs.

- Docs: a minimal README with a narrow table of what's inside, and a link to the site's Explore page for looking up any country or Brazilian state without code.
- Docs: shorter CLI guide (lookups first, then MCP, then export), llms.txt and AI guide; the spreadsheet notes (`downloads/LEIA-ME.md`) are now a short how-to in plain Portuguese, with the PTAX share-alike notice and the history file they were missing.
- MCP: a leaner tool list. The `tools/list` answer falls from about 12.2 KB to 8 KB and the server instructions from 1 KB to 0.5 KB, which clients put into the model's context in every conversation. Descriptions keep what a model needs to choose a tool and its arguments; caveats about `get_trends` rows now come in the answer's `note`. Tool and argument names are unchanged, and a test keeps both within a byte budget.
- MCP: every tool is also marked `idempotentHint: true`, next to `readOnlyHint: true` and `openWorldHint: false`, and paging arguments declare their `default` in the schema.
- MCP: the server negotiates protocol version 2025-11-25, which it now offers as the newest, besides 2025-06-18, 2025-03-26 and 2024-11-05.
- `global/countries` in a Next.js client component is about 38 KB gzipped instead of 72 KB with Turbopack, Next.js' default bundler, which kept the unused 75 KB dataset manifest next to the country records. The manifest now has its own module; `countriesManifest` is unchanged. Webpack, Vite and Bun were not affected.
- Docs: a Frameworks section in the API reference with what was checked on Next.js 16.5 and Vite 8.4: client and server sizes, one server chunk per country, and `serverExternalPackages` to keep one copy of the places.

## 1.11.0

Fixes from an independent audit: a lighter MCP server and root import, every country code form, lookups from the command line, safer CSV, and docs without wide tables.

- CLI: look things up from the shell. `panorama country`, `states`, `places`, `ddd` and `rate` answer with key facts about a country, its states with ISO codes and capitals, its cities, Brazilian area codes and PTAX rates, each with its dataset version and import date. Text by default, `--json` or `--format csv` for programs, `--lang pt-BR` for names. They use the MCP tools' resolution and load only their own data (`panorama ddd 61` takes about 50 ms).
- `global/names` and `global/facts` take every ISO country code `getCountry` takes: `getCountryName("BRA", "pt")`, `getCountryFacts("076")`, `loadCountryDivisionFacts("bra")`, `getCountryCapitalNames`, `getDemonym` and `getHighestPointName` answer for the alpha-3 and numeric codes instead of returning `undefined`. A generated code table resolves them without loading the country records; it adds about 1.8 KB gzipped to `getCountryName`, `getCountryFacts` and the country fact name functions, and nothing to `loadDivisionFacts`, `getDivisionName` or the currency and language names.
- TypeScript: projects on the legacy `moduleResolution: "node"` (node10) find the subpath types (`@getpanorama/data/global/countries` no longer fails with TS2307), through a `typesVersions` fallback in `package.json`. The package check keeps it in step with `exports`, and the consumer check compiles with node10 resolution on TypeScript 5.0.
- Docs: `getCountry(id, { locale })` with a locale other than `"pt-BR"` (`"fr"`, `"en-US"`) gives the English name without an error, as before; the docs and the function's description now say so and point to `global/names` for other languages.
- Tests: time and memory budgets for the first calls (the root import, `getCountry`, `getCountryName`, `getCountryFacts`, `loadCities("BR")` and an MCP `find_places`), each in a fresh process, at several times the current measurements, so a light path that starts loading every place fails the suite.
- `getCountry` and `searchCountries` know the common aliases the MCP server already accepted: `getCountry("UK")` returns the United Kingdom instead of `undefined`, `getCountry("EUA")` the United States, `"England"` the United Kingdom, and `searchCountries("eua")` puts the United States before the U.S. Outlying Islands. Codes still win. The MCP server now uses the library's list instead of its own copy. `global/countries` grows by about 0.5 KB gzipped.
- MCP: `find_places`, `get_states` and `get_area_codes` load one country's places (`global/cities/load`) and the divisions alone (`global/divisions`), not all 172,000 places. A first city lookup takes about 40 ms instead of 290 ms, and the server stays at about 80 MB of memory instead of 255 MB. Answers are unchanged.
- The root import (`listDatasets`, `getDataset`, `getSchemaCatalog`) falls from about 57 KB to 12 KB gzipped: the catalog entries are read from `schemas/catalog.json` alone, without the seven manifests and their source response logs. The entries are unchanged. Each resource in `schemas/catalog.json` gains `counts` and `attribution`.
- CLI: the CSV export guards every column against formulas, not only `title`. A text cell starting with `=`, a tab or a carriage return gets a leading `'`, and so does one starting with `+`, `-` or `@` unless it holds only digits, capital letters, spaces and `+ - @ # |`. Calling codes (`+1-242`) and postal formats (`@@ ##`) keep their exact value; numbers are never changed, and no value in the current datasets is altered.
- CLI: `panorama datasets` says "attribution and share-alike required (ODbL)" for `bcb-ptax` instead of "attribution required", from the manifest's redistribution terms, and `panorama datasets <id>` lists each source with its license.
- Docs: the trends week and the PTAX rate are described as what they are: the week in `weeklyTrendsManifest.referencePeriod`, which is not always the last complete week, and the latest closing in the version's snapshot, with `referenceDate`. Newer data arrives only with a new release; there is no fixed schedule.
- Manifests: the redistribution notes of `global-countries`, `global-cities`, `bcb-ptax` and `eurostat-nuts3-population` are in English; the terms and review status are unchanged. The `br-biomes` manifest gives the scale of the official map it was compiled from (2019, 1:250,000).
- `global-countries`: the Natural Earth countries file is pinned to release v5.1.2 and checked against its SHA-256 instead of being read from the repository's main branch; the file is byte for byte the one already in the snapshot.
- Docs: CONTRIBUTING says that `br-biomes` is the one dataset compiled by hand, instead of saying that no record is ever written by hand.
- Docs: the license summary, the MCP tools, the bundle sizes and the data transparency page are lists instead of wide tables, which scrolled sideways on npm and GitHub. The content is unchanged.

## 1.10.0

Fixes from the audits of the 1.9.0 facts: the right Wikidata items, more names, coasts and borders for more countries, and lighter name functions.

- CLI: `panorama datasets` says "attribution recommended" for `br-biomes`, whose sources are CC0, instead of "attribution required". The catalog entries (`listDatasets`, `getDataset`) gain `attribution`, `"required"` or `"recommended"`, from each manifest; the data transparency page and the MCP `list_sources` say the same.
- `getBiomeName` resolves locales like `global/names`: `"zh-TW"` reads the Traditional Chinese name (`"zh-Hant"`) and never falls back to the Simplified one, `"pt-AO"` reads `"pt-PT"`, `"es-MX"` reads `"es-419"`. `brazil/biomes` stays about 4 KB gzipped. The `br-biomes` limitations name Wikidata's wrong Chinese label for Caatinga ("植物图鉴"), kept as published.
- Smaller bundles: the fact name functions of `global/names` no longer carry each other's loader tables or the CLDR name loaders. `getCountryCapitalNames` and `getHighestPointName` fall from about 9 KB to 4 KB gzipped, `getDivisionName` and `getDivisionCapitalName` from about 12 KB to 7 KB, `getDemonym` from about 12 KB to 9 KB, each with fewer chunks on disk (about 100 instead of 300 for the country names).
- MCP: `get_states` leaves out the note about capitals, population and area when no division shown has any of them (Malta).
- Docs: the state profile recipe takes `"BR-MT"` directly and no longer imports `global/divisions` (about 140 KB); the facts section says countries take the ISO alpha-2 code and divisions `"BR-SP"` or `"BR.27"`, not `"SP"`; the size table adds `loadDivisionFacts` alone and each fact name function, and notes that esbuild with `--splitting` emits a chunk for every name file. `getStateBiomes` has an example.
- Facts: the Netherlands is the country (Wikidata Q55), not the Kingdom of the Netherlands (Q29999): a country's item is the one with its GeoNames ID where that differs from the ISO-code item and has more sitelinks. Its population is now 17.9 million (2024).
- Facts: Natural Earth's French departments, Italian and Spanish provinces, British counties and the provinces of the Philippines, Sri Lanka and Guinea now make up the regions they belong to, and Guyane, Martinique, Guadeloupe and Réunion are matched as territories. Divisions with a coastal flag go from 3,158 to 3,232 and with a cross-border list from 2,903 to 3,036; Amapá borders Guyane and Sipaliwini, Baden-Württemberg borders Grand Est.
- Facts: Buenos Aires, Hamburg, Seoul, Vienna, Prague, Oslo and other city-states without their GeoNames ID on Wikidata take the Natural Earth polygon's item when it has an ISO 3166-2 code; Beijing is Q956, not a duplicate item. A division whose item is its country's capital city is its own capital. Divisions with an item go from 3,616 to 3,658, with a capital from 3,166 to 3,228.
- Facts: `landlocked` is known for every country. Andorra, Armenia, Liechtenstein, Paraguay, Rwanda and Uzbekistan are `true` from the map, and Azerbaijan joins Kazakhstan and Turkmenistan: the Caspian Sea counts as a lake for countries (it is still a coast for divisions).
- Facts: population is the latest sourced figure, not always the one Wikidata ranks preferred: Kenya 47.6 million (2019 census), South Korea 51.6 million (2022), Tunisia 12.0 million (2024). An unsourced newer figure does not replace a preferred one, and future dates are ignored.
- Facts: a Wikidata neighbour list that is empty for a division whose polygon touches another division of its country is now `null` (Wikidata lacks the statements) instead of `[]`; divisions with a neighbour list go from 3,324 to 3,090.
- Names: Wikidata's default label fills names in Latin-script languages (Oslo and Abuja as capitals in Portuguese, Spanish and French; 84 more division names and 133 more division capitals in Portuguese); other scripts never take it. Demonyms tagged both masculine and feminine, or singular and plural, are kept ("Malgache" in French).
- Spreadsheets: in `estados-e-provincias.csv`, `estados_vizinhos` and `vizinhos_em_outros_paises` are in Portuguese alphabetical order (`codigos_dos_estados_vizinhos` follows the names), a name's own "(...)" disambiguator is dropped before the country is added ("Al Jawf (Arábia Saudita)", not "Al Jawf (Arábia Saudita) (Arábia Saudita)"), and no list item holds ", " ("Washington D.C.", "chinês mandarim" in `paises-e-territorios.csv`), so every list splits on ", ".
- Docs: the README's list of datasets and the API reference's entry points and migration examples are no longer wide tables, so they read on a phone without scrolling sideways.

## 1.9.0

Facts for every country and state in 104 languages, Brazil's biomes, and lighter answers for AI assistants. The installed package grows from about 25 MB to 33 MB, almost all of it names; bundles keep their size.

- New `global/facts`: stable facts from Wikidata (CC0) and the Natural Earth admin-1 map (public domain). `getCountryFacts("BR")` gives official languages, driving side, landlocked, highest point and elevation, population with its year, and the Wikidata IDs of the country and its capitals; `loadDivisionFacts("BR-SP")` and `loadCountryDivisionFacts("BR")` give each state or province's capital, bordering divisions (with `neighboursSource`: Wikidata where its borders are complete, otherwise the map), neighbours in other countries, whether it is coastal, area and population with its year. A fact the source lacks is `null`.
- `global/names` names them in 104 languages from Wikidata labels: `getCountryCapitalNames`, `getDemonym` (countries and divisions), `getHighestPointName`, `getDivisionName` and `getDivisionCapitalName`.
- New dataset `br-biomes` and subpath `brazil/biomes`: Brazil's six biomes and the states each lies in, compiled by hand from the official biome map (2019) and dedicated to the public domain, with names in other languages from Wikidata. `getBiomesByState("MT")`, `getBiome`, `getBiomeName`.
- Spreadsheets: `estados-e-provincias.csv` gains, for every state and province, `tem_a_capital_do_pais` and `fusos_horarios` with their count (the zones of the division's places, most used first). Brazilian states also get `regiao` (Norte, Nordeste, Sudeste, Sul, Centro-Oeste: the first digit of `codigo_uf`), their `ddds` with their count, and `municipios_com_ddd_segundo_a_anatel`.
- Spreadsheets: `paises-e-territorios.csv` gains `vizinhos` (land neighbours by Portuguese name), `codigos_dos_vizinhos`, `quantidade_de_vizinhos`, `quantidade_de_fusos_horarios` and `id_geonames`.
- Spreadsheets: `paises-e-territorios.csv` gains `capital_em_portugues`, `gentilico`, `idiomas_oficiais`, `codigos_idiomas_oficiais`, `mao_de_direcao`, `sem_saida_para_o_mar`, `ponto_mais_alto`, `altitude_do_ponto_mais_alto_m`, `populacao_wikidata`, `ano_da_populacao_wikidata` and `id_wikidata`; `estados-e-provincias.csv` gains, before the source columns, `nome_em_portugues`, `capital` and `fonte_da_capital` (Wikidata, or the GeoNames seat), `gentilico`, `estados_vizinhos`, `quantidade_de_estados_vizinhos`, `codigos_dos_estados_vizinhos`, `fonte_dos_vizinhos`, `vizinhos_em_outros_paises`, `quantidade_de_vizinhos_em_outros_paises`, `litoraneo`, `area_km2`, `populacao_wikidata`, `ano_da_populacao_wikidata`, `id_wikidata`, `biomas` and `quantidade_de_biomas`.
- MCP: `get_country` adds the Wikidata facts under `facts`, with names in the requested language; `get_states` adds each division's capital, neighbours, coast, area and population, and the biomes of Brazil's states, and takes a `language`.
- MCP: every answer goes once, as JSON text; the identical `structuredContent` copy is gone, which halves the bytes on the wire. `attribution` is compact: dataset, version, import date and one `cite` line with every credit the licenses ask for; the license links, attribution texts and changes are in `list_sources`, which takes a `dataset` and lists all datasets in short form without one. Null fields are left out, and fields every row repeats go once: trends rows lose their ID, scope, language, project and country ID, area codes and news rows the country UUID, `get_country` the neighbour IDs, `get_states` the GeoNames code where there is an ISO code. Measured on the wire: `get_country BR` 7.2 to 2.4 KB, `list_countries` 56 to 7.6 KB, Portuguese Wikipedia top 20 14 to 4.2 KB, `find_places BR` (50) 24 to 10.5 KB, `get_states RU` 60 to 17.7 KB, `list_sources` 38 to 6.2 KB.
- MCP: `get_country` lists neighbours as `{code, name}`, named in the requested language. `list_countries` returns each country's capital (and `localCapital` with `namesLanguage`), takes `codes`, `limit` and `offset` (50 at a time by default, with a note), and continents by name in English or Portuguese ("América do Sul", "Europa"). `get_states` takes `limit` and `offset` (60 at a time) and gives neighbours as ISO codes. `get_area_codes` takes a state by name ("São Paulo", "distrito federal"). A PTAX history adds `summary`: mean, minimum, maximum, first and last of `rateSell` and `rateBuy`. With a state filter, `find_places` states the state once.
- MCP: "England", "Scotland", "Wales" and "Northern Ireland" (and their Portuguese names) still resolve to the United Kingdom, now with a note saying so; "Georgia" in `get_country` notes where the US state is. A region name `get_region_population` does not find gets a hint that Eurostat uses national names. The CLI docs list the limitations the answers inherit from the sources.
- Size: `global/countries`, `global/names`, `global/divisions` and the other existing imports keep their bundle size. `global/facts` is about 8 KB gzipped for country facts, plus about 1 to 2 KB per country's division facts; division names add about 35 to 45 KB gzipped per language when used. The install grows from about 25 MB to 33 MB, mostly the division names in 104 languages.

## 1.8.0

- `findCountryCodeByName` in English also finds the older names GeoNames and Natural Earth use ("Turkey", "Ivory Coast", "Czech Republic", "United States of America") and the alpha-3 code ("USA"); before, only CLDR's names matched.
- `searchCountries` puts an exact ISO code first: "US" and "USA" find the United States, "DEU" finds Germany.
- `searchCities` takes `division` as an ISO 3166-2 code (`"BR-SP"`) or abbreviation (`"SP"`) too, like the MCP server; it rejected with `RangeError` before. A code that is GeoNames' for one division and ISO's for another (`"13"` in Japan) still rejects with `RangeError`.
- Every country lookup (`getCountry`, `loadCities`, `getAdministrativeDivisions`, `getCountryBoundary`, trends) finds Brazil by `"76"` as well as `"076"`; `getAreaCodesByState` takes the GeoNames division code (`"BR.27"`), the key that links the datasets.
- `findCountryCodeByName` in a regional English (`"en-GB"`) also takes the base English names that `getCountry` returns, and "St Kitts and Nevis" without the full stop.
- Types: `continent` is `ContinentCode` (`"AF" | "AN" | "AS" | "EU" | "NA" | "OC" | "SA"`, exported), and `flagEmoji`, `flagImage`, `geoNamesId` and `areaKm2` are no longer typed `| null`: every country has them, and the validator now fails a snapshot that lacks one. Code that checks for `null` keeps compiling.
- Docs: a "Coming from another package" table (i18n-iso-countries, country-state-city, countries-and-timezones) and when `Intl.DisplayNames` is enough; the API reference says GeoNames gives no municipality code for a few Brazilian places, the city of São Paulo among them, so counting codes gives fewer than 5,570. npm keywords add `iso-3166-2`, `subdivisions`, `cldr`, `country-names` and `i18n`.
- Data: PTAX quotes of 2026-12-29.
- Smaller bundles: bundlers now drop the snapshots you import but never use. `global/countries` falls from about 74 KB to 48 KB gzipped (the manifest is no longer carried along), `economics/ptax` from 51 KB to under 1 KB when you only read the latest quotes, `brazil/area-codes` from 3 KB to 2 KB, and `getNewsAttention` from about 185 KB to 50 KB (it no longer carries the Wikipedia lists).
- Smaller still: the country table no longer stores neighbour IDs, flag emoji and flag file names; they are derived from the neighbour and ISO codes when it loads, with the same values. `global/countries` drops from about 48 KB to 37 KB gzipped, and `global/boundaries`, `global/divisions` and `europe`, which carry the countries, about 11 KB each.
- CLI: `export` writes the records in pieces instead of building the whole export as one string. `export global-cities` peaks at about 330 MB of memory instead of 720 MB (JSON) and 370 MB instead of 620 MB (CSV); the output and its SHA-256 are unchanged.
- CLI: an `export` piped into a reader that stops early (`| head`) exits quietly; it no longer prints the provenance line as if the whole export had been delivered.
- `getAreaCode` and `getStatesByAreaCode` list a code's main state first: 61 gives the Federal District, then Goiás. States are ordered by the share of their own municipalities the code covers (all of the Federal District, 12 of Goiás's 246), no longer by the raw count; 42, 47 and 49 keep their order.
- Data: `languageNamesPortuguese` names codes CLDR knows only through its aliases: Singapore's `cmn` reads "chinês, mandarim" (CLDR's menu name for Mandarin) instead of `null`, and `diq`, `fuc`, `bcl` and `bh` take the name of the language CLDR replaces them with. The array stays aligned with `languages`, so a country that lists both `zh-HK` and `zh` still shows "chinês" twice.

## 1.7.0

- Spreadsheets: `estados-e-provincias.csv` and `lugares-povoados-do-mundo.csv` gain `sigla_uf` (`MG`) and `codigo_uf` (`31`, the number IBGE uses) for Brazil, before the source columns, so they join with IBGE tables. The numeric `codigo_regional_1` is GeoNames' code, a different number (Minas Gerais is `15` there). Both come from data already in the package, the ISO code and the IBGE municipality codes GeoNames gives places, not from IBGE files.

## 1.6.3

- `searchCities` loads the division check only when you pass a `division`: `global/cities/load` with `searchCities` drops from about 13 KB to 11 KB in a bundle (1.6.1's 7 KB holds for `loadCities` alone).
- `searchCities` throws `RangeError` for another country's division code (`"AR.01"` in Brazil quietly found nothing).
- The search box recipe stays light: it filters one country's states from `loadAdministrativeDivisions` instead of importing every country's states, and keeps the first ten suggestions.
- MCP: `list_countries` by language says GeoNames lists languages spoken in a country, not only official ones ("es" lists Brazil); `find_places` and `get_region_population` say when they cut the list; `find_places` no longer says a search failed when names contain the query; `get_trends` asks to give the week's dates; `get_exchange_rates` says rates are reais per unit, oldest first. A response sent by the client is no longer answered, and an empty batch gets one error object.
- Docs: the README marks the browser imports; the CLI points spreadsheet users to the Release files; bundlers emit one chunk per country, and their large-chunk warnings refer to those lazy files; `global/divisions` also loads the country catalog.

## 1.6.2

- MCP: a `get_exchange_rates` history lists only `referenceDate`, `rateBuy` and `rateSell` per day, with the currency, quote currency and bulletin once on top. A year of dollar rates drops from about 45 KB to 17 KB of an assistant's context. The latest closing keeps its full records.

## 1.6.1

- `global/cities/load` no longer carries the country catalog: with an ISO alpha-2 code, `loadCities` and `searchCities` load only that country's places. In a bundle the subpath drops from about 82 KB to 7 KB (minified and gzipped), and a state and city form with `loadAdministrativeDivisions` from about 88 KB to 13 KB. Other identifiers (ISO alpha-3, numeric, Panorama ID) load the catalog when called.

## 1.6.0

- `loadAdministrativeDivisions(country)` in the new subpath `global/divisions/load` loads one country's states and provinces, and only that country: a browser form that lists Brazil's states carries about 7 KB instead of 185 KB (minified and gzipped). It returns the same divisions as `getAdministrativeDivisions`; with an ISO alpha-2 code it loads no other data. The state and city recipe uses it.
- `searchCities` with a `division` loads only that country's divisions to check the code, not every country's.

## 1.5.1

- `searchCities` and `searchAdministrativeDivisions` read a hyphen or extra spaces as one space ("saint denis" finds Saint-Denis, "sao  paulo" São Paulo), ignore apostrophes ("Hawaiʻi") and fold Đ, ð, ł, ø, æ, œ and ß ("Đà Lạt" finds Ðà Lạt).
- `searchCities` throws `RangeError` for a `division` that is not a GeoNames code of the country ("SP" quietly found nothing) or that is also another division's ISO code ("13" in Japan searched Hyōgo, not Tokyo).
- Area codes: a foreign number behind `tel:`, a parenthesis or the invisible marks phones add on copy (`"tel:+1 212…"`) is no longer read as a Brazilian code; an extension (`"ramal 12"`) no longer changes the code; `"5532"` is no longer DDD 32; a carrier code (`"0 21 11 98765-4321"`) is understood. The docs say that a number without `+` or `00` is read as Brazilian.
- MCP: `get_area_codes` says it takes a whole phone number, and a miss says no area code was found.
- `searchAdministrativeDivisions` puts a state typed by its abbreviation first ("SP" gave Espírito Santo; "RJ" found nothing).
- `@getpanorama/data/all` exports `searchCities` and `searchAdministrativeDivisions`, like every other function.
- MCP: `find_places` reads a short state code as the library does ("13" in Japan is Tokyo, it gave Hyōgo) and finds a state by part of its name ("Minas"); a message with U+2028 or U+2029 inside a string is no longer split in two; `search_countries` says when it cut the list; an object or array id is refused; a very long `name` is not echoed back whole.
- Docs: every recipe type-checks with `strict` (a test now checks it); the price recipe formats reais; the search recipe tells districts from municipalities; the pandas example keeps Namibia's code "NA" and zero-padded codes; flag URLs with esbuild, Rollup and Bun; what the schema catalog covers; `resolveCountryNameLocale` is synchronous. The Python example scripts ship in the package.
- Docs: a Python example that looks up a Brazilian area code (DDD), by [@OussamaBouali88](https://github.com/OussamaBouali88) ([#43](https://github.com/getpanorama/panorama/pull/43)). Thank you!

## 1.5.0

- The area code functions take a whole phone number too: `getStatesByAreaCode("(21) 99999-0000")`, `getAreaCode("+55 21 3333-4444")`.
- `searchAdministrativeDivisions(query, country?)` in `global/divisions` (and `global/cities`) finds states and provinces by name, and `searchCities(country, query, { division? })` in `global/cities/load` finds a country's places by name, loading only that country. Both ignore case and accents and put the best match first; a recipe shows them in a search box.

## 1.4.1

- Docs: recipes that cross datasets (the state from a phone number, the countries the news covered most with names and flags, a European country's largest regions), and a README column that says how each dataset links to the others, and where it does not.
- `findCountryCodeByName(name, "en")` finds the spelled-out names `getCountry` shows: "Saint Lucia", "Bosnia and Herzegovina", "Myanmar" or "Burma" (CLDR writes "St. Lucia", "Bosnia & Herzegovina", "Myanmar (Burma)").
- `resolveCountryNameLocale("yue-CN")` gives Simplified Cantonese (`yue-Hans`); `getLanguageName("iw", …)` answers like `"he"`; `getWikipediaTrends("zh-classical")` and `"zh-min-nan"` give `[]` instead of the Chinese list.
- MCP: a malformed tool name gets an error instead of ending the session, and any unexpected error answers that request only; `find_places` takes a state by its GeoNames code (`"27"`), as the library does. The exchange rate and area code tools tell the model the rate is the snapshot's latest closing and that cities are not mapped to area codes.
- CLI: `export --output` writes its temporary files under a random name that never follows a link, says when it replaces the provenance file, and says so if the export was saved but its provenance was not.
- Docs: American spelling, "NUTS 3" everywhere, type import paths and other small consistency fixes.
- Docs: a recipe for a country's time zones and local times, by [@zaiduuxd](https://github.com/zaiduuxd) ([#39](https://github.com/getpanorama/panorama/pull/39)). Thank you!

## 1.4.0

- Docs: the README reads top to bottom: what it is, install and an example, one table of what is inside, then the ways to use it without code. The AI guide no longer repeats `llms.txt`: it keeps an example and the rules for answering.
- Docs: the README table explains PTAX, NUTS 3 and GDELT in a few words and sends spreadsheet users to the guide that opens them; a contradiction about reading CSVs from Python is fixed; the Python guide's headings are in order; `llms.txt` lists every source's terms.
- Docs: the API reference is organized by dataset (countries, names, states and places, exchange rates, area codes, European regions, trends), after the common behavior; the license page ends with a plain table of what each dataset lets you do.
- `getDataset("global-countries").packageSubpath` is now `@getpanorama/data/global/countries`, the recommended import (`@getpanorama/data/global` still works).
- A test compares every count stated in the documents (places, countries, languages, area codes…) with the data, so a stale number fails the build.
- `global/names`: a locale such as `"constructor"` no longer breaks `resolveCountryNameLocale` and the `load*Names` functions (it reached `Object.prototype`). A new test feeds odd inputs to every public function and checks the contract: a frozen result, `undefined` or `[]`, or a `TypeError`/`RangeError`, never another error.

## 1.3.3

A sturdier MCP server and command line, better name matching, and a plainer README.

- Docs: the README lists the datasets in plain groups (the world, Brazil, also included) without the internal layer terms; the reasoning behind the groups stays in the roadmap.
- `findCountryCodeByName` matches a straight apostrophe ("Côte d'Ivoire"); `searchCountries` folds the Turkish dotless "ı" and fullwidth letters; `resolveCountryNameLocale` keeps the region in tags such as `en-Latn-GB` and `fr-CA-u-nu-latn`.
- `getWikipediaTrends("nb-NO")` gives the Norwegian edition and `"zh-yue"` (Cantonese) gives `[]` instead of the Chinese list. `getCurrencyQuoteHistory` refuses options that are not an object (a date passed in their place returned the whole year), and its option types accept an explicit `undefined`, as does `locale`. `getCityAdministrativeDivision` throws a `TypeError` for something that is not a place.
- `getAdministrativeDivision` documents that a short code is read as ISO 3166-2 first (in Japan, ISO "13" is Tokyo and GeoNames "13" is Hyōgo). `DeepReadonly` is exported from `global/data` and `brazil/area-codes` too.
- MCP: quits quietly when the client goes away (it crashed on EPIPE); refuses a request with a null id; answers batches; says when a language for names is unknown or an argument would be ignored (`language` with news trends, `code` with `state`); caps `translate_names` at 300 codes.
- CLI: an export with a directory in the way stops before touching anything (it could replace the file and then fail); `--output -h` is a missing value, not a request for help; unknown options are always quoted.
- Docs: corrected place count and flag note in DATA-LICENSES.md, the bundle size, and the PTAX example.

## 1.3.2

Clearer guidance for AI assistants and contributors, a nearest-city recipe from an outside contributor, a fixed spreadsheet and PTAX rates up to 2026-12-24.

- Data: PTAX closing rates refreshed; the history now runs from 2025-12-26 to 2026-12-24.
- Docs: the README and the roadmap say what Panorama is, group the datasets into the world core, Brazil and extras, and add the rules a new dataset must meet: it links to the core, changes slowly and fits a layer.
- Docs: a Python example listing a country's most populous places, by [@harshavardhan194](https://github.com/harshavardhan194) ([#32](https://github.com/getpanorama/panorama/pull/32)). Thank you!
- Docs: a recipe for the nearest city to a coordinate, by [@zaiduuxd](https://github.com/zaiduuxd) ([#35](https://github.com/getpanorama/panorama/pull/35)). Thank you!
- Docs for AI assistants: `llms.txt` separates the MCP tool names from the JavaScript functions, says that returned arrays are frozen (copy before sorting), that `loadCities` takes codes, how to get the PTAX rate in force on a weekend and that `getCountriesByCurrency` includes territories; the example in the AI guide now runs a country, state and cities lookup.
- Contributing: a quick check for docs-only changes, a note that a first pull request's CI waits for approval, and a PR template that a docs-only change can fill in. The Python examples default to the spreadsheets in `downloads/` (no build needed), and CI now runs them.
- Spreadsheets: the news attention spreadsheet names Hong Kong and Macau without "RAE da China", as the other spreadsheets already did (1.3.1 shipped a copy made before that fix). Validation now fails when a committed spreadsheet differs from what the data produces.
- MCP: `translate_names` says which codes have no name (an unknown code, or a rare language the locale does not name) instead of returning `null` without a word.
- The language-name limitation states its numbers from the data (51 to 152 of 280 codes; it said 153 of 281).
- CI installs dependencies with `--ignore-scripts`, so no dependency runs code at install time.

## 1.3.1

Corrected facts for Bulgaria, Kazakhstan and Kosovo, flag images you can import, clearer answers from the MCP server and the command line, a state-and-city recipe by IBGE code, and the first recipe from an outside contributor.

- Docs: a recipe for a country's neighbors, by [@Uk4g](https://github.com/Uk4g) ([#29](https://github.com/getpanorama/panorama/pull/29)). Thank you!
- **Flag images you can import:** `@getpanorama/data/flags/br.svg` resolves in Node.js and bundlers (it was shipped but not exported). `@getpanorama/data/package.json` is exported too.
- **Data:** Bulgaria's currency is the euro (EUR) and Kazakhstan's capital is Astana; GeoNames still had the lev and Nur-Sultan. Kosovo's `isoNumeric` is `null` instead of `"0"`, since it has no ISO numeric code. These corrections are listed in the dataset manifest and drop out automatically when GeoNames catches up.
- Validation: the build now fails if a data update changes the fields of a record or breaks a link between datasets (neighbours, a place's country). Inconsistencies inside the source data are listed in a report and never block: they are the source's, and Panorama passes the data on as published.
- `getCityAdministrativeDivision` is also in `global/divisions`, so a browser form using `loadCities` finds a city's state without loading every place.
- The "State, then city" recipe lists one entry per municipality with its IBGE code, instead of places that included districts with repeated names and neighborhoods.
- `getAdministrativeDivision("BR-SP", "US")` is `undefined`: a full state code must belong to the country given.
- `global/names` understands the legacy tags browsers send (`nb`, `iw`, `in`, `tl`, `ji`, `mo`), and `findCountryCodeByName` folds the Turkish dotless "ı".
- `loadCities`, `loadCountryNames` and the other promise functions reject a bad argument instead of throwing before the promise exists. `getCurrencyQuoteHistory("USD", { from: "2026-13-01" })` gets the documented message, and `null` options count as none.
- **MCP:** a malformed date gets a clear message (it was "Invalid time value", or a wrong advice to swap the dates); a range partly outside the history says what is covered; `find_places` says when no place has exactly the name asked ("Roma": names are in English, try "Rome"); `list_countries` refuses a calling code with no digits (it listed all 250 countries); `get_region_population` accepts a country name with a region; long inputs are no longer echoed back in full.
- **CLI:** `panorama mcp --help` prints help instead of waiting silently; an export is written under temporary names and renamed at the end, so a failure leaves nothing half-written; replacing a file says so; at a terminal, the provenance is one line instead of a long JSON object (scripts reading stderr still get the JSON); a write error is one line, not a stack trace; IDs in error messages are quoted.
- Spreadsheets: every text cell that starts like a formula gets a leading `'`, not only Wikipedia titles (no current row is affected; the code columns that start with `+` or `@` on purpose stay as they are).
- Importers: the GeoNames country file is checked against its header, Eurostat must return only the totals asked for, and places sort the same on any machine.
- Docs: `llms.txt` and the AI guide point to `global/divisions` for states, mark the async functions, describe the record fields and the PTAX unit, and fix the outline count (175); the API reference covers flag images, CommonJS TypeScript, Jest, Rollup and Cloudflare Workers; the CLI guide adds the Windows MCP setup and says how to open exports in a spreadsheet.

## 1.3.0

Spreadsheets in Portuguese that open safely in Excel, modern country names, a light subpath for states and provinces, corrected calling codes, an MCP server that understands everyday words, and a weekly run that ships data only.

- **Spreadsheets in Portuguese:** `paises-e-territorios.csv` now has the Brazilian Portuguese name in `nome` (sorted by it), the English one in `nome_em_ingles`, Portuguese currency names, and the most useful columns first. Dialing codes come without the plus in `ddi_sem_mais` (`1 876`), so Excel no longer turns `+1-876` into -875. Lists in every spreadsheet are separated by ", " instead of "|". The trends spreadsheets name the ratio `vezes_o_normal`, add `base_pequena` (a usual week under 1,000 views or articles), give country names in Portuguese and drop the repeated `artigos` column; `lugares-povoados-do-mundo.csv` adds `tipo_geonames`, so neighborhoods (PPLX) can be filtered out.
- **New subpath `global/divisions`:** states and provinces without the 172,000 places (under 1 MB of data instead of about 19 MB). `getAdministrativeDivision("SP", "BR")` takes a short code with its country. `global/cities` re-exports the same functions.
- **Search finds older names again:** `searchCountries` also searches the Natural Earth and CLDR English names ("Czech Republic", "East Timor", "United States of America"), and a straight apostrophe matches a curly one ("Cote d'Ivoire").
- **Corrected data:** Sint Maarten's calling code is +1-721 (was +599), Pitcairn's +64 (was the Inmarsat +870), Kosovo has +383, the Dominican Republic adds +1-849 and Jamaica +1-658. Kosovo has its outline. The Federal District is "Distrito Federal". Names spell out "Saint" ("Saint Lucia") and "and" ("São Tomé and Príncipe"); pt-BR names drop CLDR's "RAE da China" ("Hong Kong").
- **Trends ratios:** `baselineRatio` is `null` when any of the four weeks before had no views, instead of averaging a zero in (an article with weeks 0, 0, 0, 175658, 99571 read "2.27×" though its views fell).
- **MCP:** `null` arguments count as not given, numbers in text fields are read as text, text is trimmed and an empty value is refused; everyday names work ("Holanda", "Inglaterra", "EUA", "UAE", "dólar"); `get_region_population` reads a two-letter value as a country; a reversed date range says so; errors that are not about the input no longer show local file paths.
- **CLI:** `panorama datasets` ignores case in the ID; `weekly-trends` shows its news count; `--output=-h` is a file name, not help; a Wikipedia title that starts like a formula is neutralized in CSV; a Node.js older than 18.20 gets a plain message instead of `Unexpected token 'with'`.
- **Modern country names:** `name` is now the modern English name from Unicode CLDR, as the 1.1 names already were: "Türkiye", "Czechia", "Côte d’Ivoire", "Timor-Leste", "United States", "China", "Eswatini". Where CLDR's plain form is a disambiguation ("Congo - Kinshasa", "Hong Kong SAR China"), Natural Earth's or GeoNames' name stays ("Democratic Republic of the Congo", "Hong Kong"). The new `names.cldrEnglish` holds CLDR's name, and the older forms stay in `names` and in search.
- **Retired codes removed:** `AN` (Netherlands Antilles, dissolved in 2010) and `CS` (Serbia and Montenegro, 2006) are no longer countries in `global-countries` (now 250), so `+599` and `+381` answer only current countries; news attention drops `CS` too. GeoNames' stray spaces around a few names and capitals are trimmed (`" Willemstad"`).
- **New MCP tool `get_region_population`:** the population of European NUTS 3 regions by code, name or country, largest first.
- `find_places` puts a place named exactly as asked first, and matches ASCII names.
- Weekly trends leave out the bare title that redirects to a wiki's main page (German "Hauptseite").
- Limitations now say where GeoNames lags behind (Bulgaria still on the lev, Kazakhstan's capital as Nur-Sultan, Vatican City on +379, no calling code for Kosovo) and that Anatel's 2019 file counts a few municipalities fewer than IBGE.
- `global/cities` loads faster: place records are frozen as they are built.
- **MCP answers you can trust:** a two- or three-letter input is read only as an ISO code, so `"UK"` is the United Kingdom (it was Ukraine) and `"EL"` is refused instead of becoming El Salvador; an ambiguous name such as `"Congo"` lists the candidates; names in CLDR English and Portuguese work (`"Czechia"`, `"Côte d'Ivoire"`). Arguments are checked against each tool's schema, so a wrong type, an unknown argument or an unknown currency gets an error that says what to pass instead of a silent default. `find_places` accepts a bare state code (`"SP"`), `list_countries` accepts continent names, `get_exchange_rates` explains empty ranges (weekends, coverage) and asks for a currency when dates are given, and answers that show country names also credit `global-countries`, with each source's license.
- `getCountriesByCallingCode("+1")` now includes the countries with area-specific codes such as Jamaica (`+1-876`) and the Dominican Republic, and `"00351"` is read as `+351`.
- `getCountry(code, { locale })` accepts `"pt-br"`, `"pt_BR"` and `"pt"` as Brazilian Portuguese.
- `getAreaCode("+55")` returns `undefined` instead of area code 55, and `"+55 (011)"` is read as 11.
- `/all` exports the `GlobalDatasetManifest` type, and `PublicDataset.id` is typed as `PublicDatasetId`.
- CLI: `panorama help`, `--format=csv`, format names and dataset IDs in any case, and CSV chosen from an `.csv` output name when `--format` is left out.
- Spreadsheets: a Wikipedia title that starts with `=`, `+`, `-` or `@` gets a leading `'`, so it can never run as a formula in Excel or LibreOffice; the PTAX spreadsheets name the ODbL in their source column.
- Docs: `require()` needs Node.js 20.19+ on the 20.x line or 22.12+; the README example says to save it as `.mjs`; NOTICE lists Unicode CLDR and IANA tz; refreshed sizes and examples.
- npm versions 0.2.0 and 0.2.1, which still contain the withdrawn ILOSTAT dataset, and the empty 0.0.0-stage placeholder are now deprecated on npm, with a message pointing to `@getpanorama/data@latest`. Nothing changes for 0.3.0 and later.

## 1.2.0

Weekly trends compared with the usual, the trends as spreadsheets, Brazilian area codes (DDD), one brand pink and a documentation site.

- **Weekly trends compared with the usual:** Wikipedia language-list articles now have `weeklyViews` (exact views in the four weeks before and in the reference week) and `baselineRatio` (the reference week divided by the average of the four before), and news rows have `weeklyArticles` and `baselineRatio`. Sorting by `baselineRatio` shows what stands out rather than what is always big; the MCP `get_trends` tool takes `sort: "baselineRatio"`. Country reading lists have no daily series, so both fields are `null` there. The `weekly-trends` dataset moves to 0.2.0, and the trends subpath to about 140 KB.
- **Weekly trends as spreadsheets:** each Release now attaches `em-alta-na-wikipedia.csv` (the Wikipedia lists) and `atencao-do-noticiario-por-pais.csv` (news attention by country), with the five weeks as five columns, the ratio to the usual and the credits, ready for Excel, LibreOffice or Google Sheets.
- **Brazilian area codes (new dataset `br-area-codes`, subpath `@getpanorama/data/brazil/area-codes`):** Brazil's 67 area codes (DDD) and the states each one covers, from Anatel, next to the calling codes (DDI) of `global/countries`. `getStatesByAreaCode("61")` returns Goiás and the Federal District, `getAreaCodesByState("SP")` returns 11 to 19, and `getAreaCode` accepts "(11)", "011" or "+55 11". About 2 KB. The MCP server answers it with `get_area_codes`, and each Release attaches `ddd-por-estado.csv`. Credit Anatel when you use it.
- **Documentation site:** [getpanorama.github.io](https://getpanorama.github.io) has start guides for JavaScript, AI assistants, spreadsheets and Python, a page for every dataset with its source, fields and limitations, the week's trends as tables, and search. It is generated from each release, so it documents the version you install. The package's `homepage` now points to it.
- The brand mark and the npm badge now use one pink, #DF2A87, that works on light and dark backgrounds.
- The schema catalog's description now counts the datasets instead of saying "four".

## 1.1.0

Weekly trends from Wikipedia and the news, an MCP server for AI assistants, country, currency and language names in 104 languages, lookups by calling code and currency, and the package now runs on older Node.js versions and with `require()`.

- **Country names in 104 languages:** the new `@getpanorama/data/global/names` subpath has the names of 252 countries and territories in every language Unicode CLDR maintains with modern coverage. `getCountryName("DE", "ja")` returns "ドイツ", `findCountryCodeByName("alemanha", "pt-BR")` returns "DE", and `loadCountryNames(locale)` returns a whole language for a form. Regional tags follow CLDR (`"pt-AO"` uses European Portuguese, `"es-MX"` Latin American Spanish, `"zh-TW"` Traditional Chinese). Importing the subpath loads no data: about 4 KB, plus about 2.3 KB gzipped per language you load.
- **Weekly trends (new dataset `weekly-trends`, subpath `@getpanorama/data/trends`):** what the world read and what the news covered last week. The 50 most read Wikipedia articles in each of 30 language editions and the 20 most read in each country Wikimedia publishes (about 75), from Wikimedia pageviews (CC0), and news attention by country (events, articles and average tone) from the GDELT Project. A weekly snapshot, about 110 KB; the MCP server answers it with `get_trends`. Cite the GDELT Project when you use the news data.
- **MCP server for AI assistants:** `npx @getpanorama/data mcp` lets Claude, Cursor and other MCP clients answer with Panorama's data, offline and with no API key. Read-only tools cover country facts, searches and filters (by continent, currency, language or calling code), names in 104 languages, states with ISO codes, cities and PTAX rates, and every answer carries the attribution to keep. No new dependency. See the [CLI docs](docs/cli.md#use-with-ai-assistants-mcp).
- **Currency and language names in the same 104 languages:** `getCurrencyName("BRL", "ja")` returns "ブラジル レアル" and `getLanguageName("pt-BR", "es")` returns "portugués"; `loadCurrencyNames` and `loadLanguageNames` return a whole language. About 2 KB gzipped per kind and language, loaded on demand.
- **Find countries by calling code or currency:** `getCountriesByCallingCode("+351")` returns Portugal, `getCountriesByCallingCode("+1 684")` American Samoa, and `getCountriesByCurrency("EUR")` the countries that use the euro.
- **Older Node.js and `require()`:** the package now supports Node.js 18.20 or later with `import`, and `require()` on Node.js 20.19 and 22.12 or later, which load ES modules natively. Before, it needed Node.js 22.12 and refused `require()`. CI now runs the installed package on Node.js 18.20 and 20.19, CLI included.
- **Fix, Brazilian spellings for `locale: "pt-BR"`:** the name now comes from CLDR's Brazilian Portuguese first, so 24 names change from European to Brazilian spelling, such as "Arménia" to "Armênia", "Irão" to "Irã" and "Vietname" to "Vietnã". Natural Earth's name is still used where CLDR has none or uses a disambiguation form ("República Democrática do Congo", "Myanmar"). `names.naturalEarthPortuguese` and `names.cldrPortuguese` are unchanged.
- The examples folder is now `docs/examples` (`query_countries.py`, `query.ts`), in English like the rest of the docs. The recipes no longer use `toSorted`, so they run on Node.js 18.
- PTAX exchange rates updated through 2026-12-23 (`bcb-ptax` 0.2.1).
- The `global-countries` dataset is now version 0.6.0: it adds the name files (`names/*.json`, `currency-names/*.json`, `language-names/*.json`), covered by `namesSha256` and the version hash.

## 1.0.0

The first stable version. From here on, a breaking change to the API, the record fields or the CLI output only comes in a new major version, with a migration note. Data keeps being refreshed in minor and patch releases.

This release adds what address forms need: five times more places with their municipality, ISO codes for states and provinces, and calling codes, domains and postal code formats for countries.

- **Countries for forms:** each country has `callingCodes` (`["+55"]`), `topLevelDomain` (`".br"`) and `postalCode` (format and a pattern that checks the shape of a code), from GeoNames. The countries spreadsheet gains the same columns and the ISO numeric code.
- **States and provinces spreadsheet:** `estados-e-provincias.csv` lists the 3,803 states, provinces and regions of 228 countries, attached to each release. `panorama datasets global-cities` now mentions them, and `panorama datasets bcb-ptax` mentions the year of history.
- **Cleaner places:** places GeoNames marks as abandoned, historical or destroyed are left out, and 50 GeoNames duplicates (same name, state and population under two IDs) are removed; the manifest lists the removed IDs.
- **Five times more places:** `global-cities` now uses the GeoNames `cities1000` extract: 172,366 places over 1,000 inhabitants, plus division seats, covering 99% of Brazilian municipalities (5,524 of 5,570, up from 2,216). Place files are now stored compactly (one row per place, see "Reading the data files directly" in the API reference), so the install size only grows from about 17 MB to about 21 MB; the records the API returns are unchanged. Bundles still carry only the countries you load with `loadCities` (Brazil: about 190 KB gzipped), while `global/cities` (every place at once) is now about 5.1 MB gzipped, for scripts and servers.
- **Municipality on every place:** `administrativeLevel2Name` holds the second-level division (the municipality in Brazil, the county in the United States), from GeoNames, so places with the same name can be told apart. The places spreadsheet gains `divisao_regional_2` and drops `id_pais_panorama` (the country code is still there).
- **ISO 3166-2 codes for states and provinces:** divisions have `isoCode` (`"BR-SP"`) for 3,295 of 3,803, from Wikidata (CC0), and `getAdministrativeDivision("BR-SP")` accepts it. The states spreadsheet gains `codigo_iso_3166_2`.
- `searchCountries` ranks results: exact names first, then names that start with the query, then any match.

## 0.9.0

Country lookups accept the ISO numeric code, the CLI explains itself better, and the README is shorter. No data changes.

- A shorter README. Requirements, bundle sizes and alternatives moved to the [API reference](docs/public-api.md).
- `getCountry`, `getCitiesByCountry`, `loadCities` and `getCountryBoundary` also accept the ISO numeric code (`"076"` for Brazil).
- CLI: an unknown dataset ID now lists the available ones, and `panorama datasets` says "attribution required" instead of the internal status "conditional" (`--json` keeps the raw status).

## 0.8.0

The CLI CSV export is flat now, and the public types match the data more closely. No data changes.

- **Breaking (CLI CSV only):** `panorama export --format csv` is now flat, ready for spreadsheets. Nested fields become columns (`codes.iso2`, `names.cldrPortuguese`, `administrativeCodes.level1`) and `currencies` becomes `currencies.code` and `currencies.name`, joined with `|`, instead of JSON inside a cell. The sidecar's `jsonArrayColumns` is now `jsonColumns` (empty for the current datasets) and its `formatVersion` is 1.2.0. JSON output and the Release spreadsheets are unchanged.
- **More precise types.** `timeZones` and `languageNamesPortuguese` on countries are no longer optional, and `timezone` on places is a `string`, because every record has them (the validator now enforces it). Exported snapshots (`countries`, `cities`, `currencyQuotes`…) are typed with named types instead of long inline shapes, every subpath exports `DeepReadonly`, and `getDataset` suggests the dataset IDs (`PublicDatasetId`) while still accepting any string.

## 0.7.2

From this version on, Panorama's public docs, CLI help and release notes are in English only. No API, schema or data changes.

- **Smaller bundles from `/all`.** The package declares `"sideEffects": false`, so a bundler keeps only what you import. `getCountry` from `@getpanorama/data/all` now costs the same as from `global/countries`: 216 KB instead of 2.1 MB with esbuild, 233 KB instead of 16 MB with Bun. Nothing changes on Node.
- **README rewritten in English**, shorter, with the project mark. The main example loads cities on demand with `loadCities` from `global/cities/load`, and explains when `global/cities` (everything at once) is the better choice. It also covers the CLI, the spreadsheets attached to each GitHub release, sizes per import, and when another package fits better.
- **Fewer, English-only docs.** `docs/public-api.md`, `docs/recipes.md` and `docs/data-trust.md` are now the English pages. The data sources page moved into `DATA-LICENSES.md` (with a new "Commercial use" section), the architecture notes into `CONTRIBUTING.md` and the schema notes into `docs/public-api.md`. Removed: `README.en.md`, `GETTING-STARTED.md`, `COMECE-AQUI.md`, `ROADMAP.en.md`, `docs/public-api.en.md`, `docs/recipes.en.md`, `docs/data-trust.en.md`, `docs/receitas.md`, `docs/data-sources.md`, `docs/ARCHITECTURE.md`, `docs/data-schema.md`.
- **New recipe:** state, then city (a cascading select). The API page now shows one example record per dataset and documents `featureCode` (GeoNames includes sections of cities, `PPLX`), what `locale: "pt-BR"` changes, and the PTAX timestamp.
- **CLI help in English.** Commands, flags and `--json` output are unchanged. The `LICENCAS.md` notice attached to releases is now in English (same file name).
- **New `llms.txt`** with a factual summary of the package for AI assistants and other tools.
- **Issue forms** for a wrong record, a dataset request and a bug; `CONTRIBUTING.md` explains how contributions reach a release and how to fix data at its source.
- The GitHub release for each version is created by the publish workflow, with the spreadsheets and the changelog section, right after npm receives the package.

## 0.7.1

- README mais curto e direto, em português e inglês, com badges minimalistas. Corrigidos dois dados: o pacote público tem mais de 120 testes (não 240), e os contornos ficam em `global/boundaries`.
- Descrição e palavras-chave do pacote no npm mais curtas e fáceis de buscar.
- Receitas para problemas comuns, em [português](https://github.com/getpanorama/panorama/blob/v0.7.1/docs/receitas.md) e [inglês](https://github.com/getpanorama/panorama/blob/v0.7.1/docs/recipes.en.md): lista de países para formulário, conversão de preço pela PTAX, estados de um país, hora local nas cidades, cidades sob demanda e contorno para mapa. Um teste roda todas.

## 0.7.0

Pacote 40% menor: 17 MB descompactado e 2 MB para baixar, contra 28,5 MB e 3,3 MB na 0.6.1.

- **Mudança incompatível:** as planilhas CSV não vão mais no pacote npm. Elas continuam em cada [Release do GitHub](https://github.com/getpanorama/panorama/releases/latest), em **Assets**, com o `LICENCAS.md`. Quem lia `node_modules/@getpanorama/data/dist-public/downloads/` deve baixá-las de `https://github.com/getpanorama/panorama/releases/download/v<versão>/<arquivo>`, ou gerar um CSV offline com `npx @getpanorama/data export <conjunto> --format csv`, que usa vírgula como separador e colunas em inglês.
- **Mudança incompatível:** o campo `downloads` de `listDatasets()` e `getDataset()` traz só o nome de cada planilha (`"lugares-povoados-do-mundo.csv"`), não mais um caminho dentro do pacote (`"downloads/lugares-povoados-do-mundo.csv"`).
- Pacote 1,3 MB menor descompactado: os JSON de dados vão no pacote exatamente como estão no repositório, sem os espaços que o compilador TypeScript acrescentava. Os valores são os mesmos; um teste confere byte a byte.

## 0.6.1

Documentação em inglês, transparência dos dados e espaço para a comunidade. Sem mudança de código ou de dados.

- README em inglês (`README.en.md`), com o mesmo conteúdo do português e testado do mesmo jeito: o exemplo roda e os números batem com os dados.
- Página [Transparência dos dados](docs/data-trust.md), em português e inglês, gerada dos manifestos: fonte, licença, data de importação, período, contagens, hash e limitações de cada conjunto, com um trecho para recalcular o hash. Um teste confere que a página bate com os dados e que cada hash pode ser recalculado a partir dos exports.
- Guia de primeiros passos (`GETTING-STARTED.md`) e referência da API (`docs/public-api.en.md`) em inglês. Um teste confere que cada documento em inglês mantém a estrutura do original em português (seções, itens, linhas de tabela e de código), para acusar uma tradução desatualizada, e que a API nas duas línguas cita todos os exports.
- Roadmap público (`ROADMAP.md`, em português e inglês), com os critérios para um conjunto novo entrar.
- Seções novas no README: por que confiar no pacote, quando outro pacote serve melhor e como participar. Os formulários de issue e o guia de contribuição aceitam português e inglês.

## 0.6.0

Pacote mais leve: as fronteiras dos países ficam num subpath próprio, e as cidades podem ser carregadas por país.

- **Mudança incompatível:** os registros de país não trazem mais o campo `boundary`. Os contornos estão em `@getpanorama/data/global/boundaries`: troque `getCountry("BR")?.boundary` por `getCountryBoundary("BR")`. Com isso, `global/countries` cai de 171 KB para 57 KB num bundle para navegador (Bun, minificado, com gzip). `global-countries` 0.4.0, com o novo arquivo `boundaries.json`.
- `loadCities(país)`, em `@getpanorama/data/global/cities/load`, carrega só os lugares de um país: 7 KB com gzip para Portugal e 99 KB para o Brasil, em vez de 1,5 MB para o mundo todo. `getCitiesByCountry` e `cities` continuam iguais. Os lugares passam a ficar num arquivo por país (`by-country/<ISO-2>.json`), com o mesmo conteúdo e o mesmo hash.

## 0.5.0

Países com nomes em português e fusos horários, estados e províncias do mundo, e compatibilidade testada com Bun, Deno e navegador.

- Nomes de países em português do Brasil do Unicode CLDR 49 (`names.cldrPortuguese`): `locale: "pt-BR"` e `searchCountries` passam a cobrir 250 dos 252 países e territórios, contra 174. Os nomes do Natural Earth são mantidos onde já existiam.
- `languageNamesPortuguese`: nome em português de cada idioma do país.
- `timeZones`: fusos horários IANA de cada país (tzdata 2026f, domínio público), prontos para `Intl.DateTimeFormat`; a planilha pública de países ganha a coluna `fusos_horarios`.
- Correção: na planilha pública de países, a coluna `idiomas` repetia os códigos de `codigos_de_idioma`; agora traz os nomes.
- `global-countries` 0.3.0. Licença dos nomes: Unicode License v3, em `LICENSES/Unicode-3.0.txt`.
- `getCurrencyQuoteHistory` recusa datas que não existem (`2026-02-30`) com `RangeError`; antes, elas filtravam como texto.
- As funções públicas ganharam documentação com parâmetros, retorno, erros e exemplo, que aparece no editor.
- `docs/public-api.md` ganhou uma seção de termos (país ou território, lugar, snapshot, data de referência e de importação).
- Compatibilidade testada no CI: Bun 1.x, Deno 2.x e um bundle para navegador, com o pacote instalado como um usuário o instalaria.
- Estados, províncias e regiões do mundo (divisões de primeiro nível do GeoNames, 3.803 em 228 países): `getAdministrativeDivisions("BR")` devolve os 27 estados; `getCityAdministrativeDivision(cidade)` diz em que estado fica uma cidade. Os códigos são do GeoNames (`BR.27`), não ISO 3166-2.
- A planilha de lugares ganha a coluna `divisao_regional_1`, com o nome do estado ou província.
- `global-cities` 0.2.0, com os lugares do GeoNames atualizados (34.301).

## 0.4.1

Documentação e descoberta. A API e os dados não mudaram.

- O README diz logo no início o que vem no pacote; um teste mantém os números iguais aos dos manifestos.
- O guia da CLI indica onde está o histórico do PTAX.
- A descrição e as palavras-chave no npm usam os termos que as pessoas buscam (dados abertos, câmbio, dólar, Banco Central).

## 0.4.0

Um ano de câmbio: fechamentos diários do PTAX para dez moedas. A API existente não muda.

- **Histórico do PTAX.** `getCurrencyQuoteHistory("USD", { from, to })` devolve os fechamentos diários do último ano, e a planilha `cotacoes-ptax-historico.csv` traz os mesmos dados para quem não programa. `getCurrencyQuotes` continua devolvendo o fechamento mais recente.
- O PTAX passa a cobrir as dez moedas que o Banco Central publica: entram AUD, DKK, NOK e SEK. Os dados vão de 22/12/2025 a 21/12/2026.
- O manifesto do PTAX ganha `historySha256` e `versionHash`; `contentSha256` continua cobrindo as cotações mais recentes. A versão do dataset passa a 0.2.0 (mudança aditiva de schema). A licença (ODbL) e as condições de atribuição não mudam.
- O pacote passa a ser compilado com o TypeScript 7. A troca de compilador não muda o JavaScript gerado; três declarações de tipo mudaram só de grafia, com o mesmo significado.
- O teste de instalação isolada confere os tipos também com o TypeScript 5.0, a versão mínima suportada, que o README agora informa.

## 0.3.1

Documentação e manutenção. Nenhuma mudança na API nem nos dados.

- As planilhas CSV podem ser baixadas direto da página de cada versão no GitHub, sem instalar nada. O `COMECE-AQUI` e o README indicam esse caminho.
- O README ganhou a seção "Para quem é", com um caminho para cada público.
- O repositório tem um código de conduta (`CODE_OF_CONDUCT.md`).
- Os workflows usam `actions/checkout` 7.0.1, `actions/setup-node` 7.2.0 e `actions/dependency-review-action` 5.0.1, que rodam em Node 24.
- A publicação espera até dez minutos para o npm mostrar a nova versão antes de conferir a integridade.
- As palavras-chave do pacote no npm ficaram mais precisas (`iso-3166`, `cities`, `exchange-rates`, `typescript`, `csv`).

## 0.3.0

Primeira versão publicada a partir do repositório aberto `getpanorama/panorama`.

### Mudança incompatível

- O conjunto `ilostat-unemployment` (desemprego, ILOSTAT) foi retirado até que os termos de redistribuição sejam confirmados na fonte oficial. Quem depende dele pode continuar na 0.2.1. Deixam de existir:
  - os subcaminhos `@getpanorama/data/labor` e `@getpanorama/data/labor/data`; importá-los falha com `ERR_PACKAGE_PATH_NOT_EXPORTED`;
  - em `@getpanorama/data/all`, `getUnemploymentObservations`, `unemploymentObservations` e `unemploymentManifest`, e os tipos `LaborDatasetManifest`, `UnemploymentObservation` e `UnemploymentQueryOptions`;
  - o conjunto no catálogo (`listDatasets`, `getDataset` e `getSchemaCatalog`) e no CLI: `panorama export ilostat-unemployment` termina com erro;
  - os arquivos `dist-public/datasets/labor/`, `dist-public/downloads/desemprego-por-pais-ano.csv`, `dist-public/schemas/ilostat-unemployment.schema.json` e `docs/labor.md`.
- Em `paises-e-territorios.csv`, `area_km2` passa a usar vírgula decimal (veja Correções). Quem lê o arquivo por código precisa informar o separador decimal.

### Correções

- `paises-e-territorios.csv` usa vírgula decimal em `area_km2`, como os outros CSVs. Seis territórios saíam com ponto (`6.5`), que uma planilha configurada em português não reconhece como decimal. Quem lê o arquivo por código deve informar o separador decimal (`decimal=","` no pandas).
- O sidecar de `panorama export --output` grava só o nome do arquivo em `export.fileName`, não o caminho completo do computador de quem exportou.
- A conferência do pacote recusa um CSV que não corresponde ao snapshot do mesmo conjunto.
- O exemplo em Python encontra o CSV no pacote instalado sem `--csv`. A documentação da API cita todos os subcaminhos e exports, e os caminhos dos schemas foram corrigidos.

### Licenças e atribuição

- A licença dos dados fica separada da licença do código (Apache-2.0). O pacote inclui `LICENSES/ODbL-1.0.txt`, e o aviso de share-alike do PTAX aparece no README, no `NOTICE`, em `DATA-LICENSES.md` e nos CSVs.
- `DATA-LICENSES.md` e `NOTICE` registram a restrição de uso comercial do Eurostat (somente UE, EFTA e candidatos), conferida pelo validador, e o crédito dos autores do Twemoji.
- Todo arquivo de código tem o cabeçalho `SPDX-License-Identifier: Apache-2.0`.
- O `NOTICE` identifica o autor, traz um crédito sugerido, lembra a obrigação de mantê-lo (seção 4(d) da Apache-2.0) e declara que a licença não cobre o nome Panorama (seção 6). O README ganhou a seção "Créditos e como citar", e o pacote inclui `CITATION.cff`.

### Projeto aberto

- Novos `GOVERNANCE.md` e `docs/ARCHITECTURE.md`, modelos de issue e de Pull Request, e `SECURITY.md` ampliado.
- Contribuições por Pull Request com DCO. O CI confere testes, DCO, vazamentos e segredos, conteúdo do pacote, manifesto de exportação e dependências. Mudanças nas próprias verificações pedem a aprovação de outro mantenedor.
- Publicação no npm com proveniência, pelo workflow `publish.yml`.

## 0.2.1

- Nova descrição do pacote no npm, em inglês e português.
- README reescrito: texto mais direto e sem o aviso de pacote ainda não publicado.

## 0.2.0

Primeira versão pública do Panorama Free.

- Cinco conjuntos: países e territórios, lugares povoados, cotações PTAX, desemprego (ILOSTAT) e população regional europeia (Eurostat).
- API em TypeScript por domínio, com catálogo leve na entrada raiz e agregado em `/all`.
- CLI `panorama` para listar e exportar em JSON ou CSV, com sidecar de proveniência.
- CSVs prontos para planilha, JSON Schemas e manifestos com fonte, licença, período e hash.
- Código sob Apache-2.0; dados sob os termos de cada fonte.
- O campo `bin` usa `dist-public/panorama.mjs`, a forma que o npm mantém na publicação, e a conferência do pacote passou a exigi-la e a checar o shebang.
