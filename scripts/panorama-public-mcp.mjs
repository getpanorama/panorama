// SPDX-License-Identifier: Apache-2.0
// `panorama mcp`: a Model Context Protocol server over stdio, with no dependencies. AI assistants that run local MCP
// servers (Claude Desktop, Claude Code, Cursor, VS Code, …) call its tools to answer with Panorama's offline data, and
// every answer carries its source and license.
// Protocol: JSON-RPC 2.0, one message per line on stdin and stdout; logs go to stderr only.

const supportedVersions = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"];
const maxLimit = 200;
const maxCodes = 300;

const instructions = `Panorama: offline reference data with sources: countries and territories, their states and provinces, places over 1,000 inhabitants, names in 104 languages, Brazilian area codes and the biomes of each Brazilian state, Central Bank of Brazil PTAX rates, European NUTS 3 population, and last week's Wikipedia reading and news coverage.
The data is a dated snapshot, not live: answers say when it was imported. Keep each answer's attribution "cite" line when you publish the data; list_sources gives licenses and known limitations. Fields with no value are left out.`

const text = { type: "string" };
const languageProperty = { type: "string", description: "BCP 47 tag for names (\"pt-BR\", \"ja\")." };
const countryProperty = { type: "string", description: "ISO alpha-2, alpha-3 or numeric code, or English or Portuguese name." };
const limitProperty = { type: "integer", minimum: 1, maximum: maxLimit, default: 20 };

/** Tool definitions; `run` receives the arguments and the loaded API, and returns `{ data, datasets }`. */
const tools = [
  {
    name: "get_country",
    title: "Country facts",
    description: "Facts about one country or territory: ISO codes, capital (in the requested language), area, continent, currencies, languages, calling codes, domain, postal format, time zones, flag, land neighbours {code, name}; under \"facts\" (Wikidata): population {value, year}, official languages, driving side, landlocked, highest point, demonym, other capitals where there are several; under \"conventions\" (CLDR): UN region, likely locale, week (1 Mon to 7 Sun), hourCycle, units, paper size, currency digits. For neighbours' capitals, pass their codes to list_countries.",
    inputSchema: { type: "object", properties: { country: countryProperty, language: languageProperty }, required: ["country"] },
    async run({ country, language }, api) {
      const { record, error } = await findCountry(api, country);
      if (!record) return notFound(error);
      if (language && !api.names.resolveCountryNameLocale(language)) return notFound(unknownLanguage(api, language));
      const localName = language ? await api.names.getCountryName(record.codes.iso2, language) : undefined;
      // Georgia is also a US state: say where that one is instead of letting the country pass for it.
      if (["georgia", "georgie", "geórgia"].map(normalize).includes(normalize(country))) api.notes.push("This is the country Georgia (GE). For the US state, use get_states or find_places with country \"US\" and state \"Georgia\".");
      // neighbourIds repeat neighbourCodes as UUIDs; neighbours carry the code and a name the model can say.
      const { neighbourCodes, neighbourIds, ...rest } = record;
      const neighbours = await Promise.all((neighbourCodes ?? []).map(async (code) => ({ code, name: (language ? await api.names.getCountryName(code, language) : undefined) ?? api.countries.getCountry(code)?.name ?? code })));
      // One capital, accented and in the asked language (Wikidata: "Brasília", "Berlim"); GeoNames' ASCII name only
      // where Wikidata has none. A country with several capitals keeps the list under facts.
      const facts = await countryFacts(api, record.codes.iso2, language ?? "en");
      const capital = facts?.capitals?.[0] ?? rest.capital;
      if (facts?.capitals?.length === 1) delete facts.capitals;
      return { data: { ...rest, capital, neighbours, ...(language ? { localName, localNameLanguage: api.names.resolveCountryNameLocale(language) } : {}), facts, conventions: (await api.conventions()).getCountryConventions(record.codes.iso2) ?? null }, datasets: ["global-countries"] };
    },
  },
  {
    name: "search_countries",
    title: "Search countries",
    description: "Finds countries and territories by part of their name, in English or Portuguese, ignoring case and accents; returns codes and names.",
    inputSchema: { type: "object", properties: { query: { ...text, description: "Part of the name." }, limit: limitProperty }, required: ["query"] },
    async run({ query, limit }, api) {
      const all = api.countries.searchCountries(query);
      const results = all.slice(0, clampLimit(limit)).map(summary);
      // Say when the list was cut, so the model does not take 20 for every match.
      return { data: results, ...(all.length > results.length ? { note: `Showing ${results.length} of ${all.length} matches; raise limit or narrow the query.` } : {}), datasets: ["global-countries"] };
    },
  },
  {
    name: "list_countries",
    title: "List countries",
    description: "Lists countries with their capital, filtered by ISO codes, continent, UN M49 region or subregion, currency, language, calling code, driving side or landlocked, named in namesLanguage. Pages of 50: use offset.",
    inputSchema: {
      type: "object",
      properties: {
        codes: { type: "array", items: text, description: "ISO alpha-2 or alpha-3 codes." },
        continent: { ...text, description: "AF, AN, AS, EU, NA, OC, SA, or English or Portuguese name." },
        unRegion: { ...text, description: "UN M49 region or subregion code: \"019\" Americas, \"005\" South America. M49 counts some islands that continent (GeoNames) does not: say which you used." },
        currency: { ...text, description: "ISO 4217 code." },
        language: { ...text, description: "ISO 639 code; spoken, not only official." },
        callingCode: { ...text, description: "\"+1\", \"351\"." },
        drivingSide: { type: "string", enum: ["left", "right"] },
        landlocked: { type: "boolean" },
        namesLanguage: languageProperty,
        limit: { type: "integer", minimum: 1, maximum: 250, default: 50 },
        offset: { type: "integer", minimum: 0, default: 0 },
      },
    },
    async run({ codes, continent, unRegion, currency, language, callingCode, drivingSide, landlocked, namesLanguage, limit, offset }, api) {
      const digits = callingCode ? String(callingCode).replace(/\D/g, "").replace(/^00(?=\d)/, "") : "";
      // "+" or "abc" has no digits: without this it would filter nothing and list all 250 countries.
      if (callingCode !== undefined && String(callingCode).trim() && !digits) return notFound(`callingCode must contain digits, such as "+351" or "55" (got ${JSON.stringify(String(callingCode).slice(0, 40))}).`);
      const lang = language ? String(language).toLowerCase() : "";
      const continentCode = continent ? continentCodes[normalize(continent)] ?? String(continent).toUpperCase() : "";
      if (continentCode && !Object.values(continentCodes).includes(continentCode)) return notFound(`continent must be one of AF, AN, AS, EU, NA, OC or SA, or its name ("Europe", "América do Sul").`);
      let inRegion;
      if (unRegion !== undefined && String(unRegion).trim()) {
        inRegion = new Set((await api.conventions()).getCountryCodesInRegion(String(unRegion).slice(0, 10)));
        if (!inRegion.size) return notFound(`unRegion must be a UN M49 region or subregion code with countries in it, such as "019" (Americas), "005" (South America) or "155" (Western Europe); groupings such as "419" are not used.`);
      }
      let wanted;
      if (Array.isArray(codes) && codes.length) {
        if (codes.length > maxCodes) return notFound(`At most ${maxCodes} codes per call (got ${codes.length}).`);
        const found = codes.map((code) => api.countries.getCountry(code));
        const unknown = codes.filter((_, index) => !found[index]);
        if (unknown.length) return notFound(`Not ISO country codes: ${unknown.slice(0, 20).map((code) => JSON.stringify(code.slice(0, 20))).join(", ")}. Use alpha-2 ("AR") or alpha-3 ("ARG"); search_countries finds codes.`);
        wanted = new Set(found.map((country) => country.codes.iso2));
      }
      // Wikidata facts (Natural Earth for landlocked): a country with no value (null) matches neither true nor false.
      const facts = drivingSide !== undefined || landlocked !== undefined ? await api.facts() : undefined;
      const factsMatch = (iso2) => {
        if (!facts) return true;
        const fact = facts.getCountryFacts(iso2);
        return (drivingSide === undefined || fact?.drivingSide === drivingSide) && (landlocked === undefined || fact?.landlocked === landlocked);
      };
      const list = api.countries.countries.filter((country) => factsMatch(country.codes.iso2) && (!wanted || wanted.has(country.codes.iso2)) && (!inRegion || inRegion.has(country.codes.iso2)) && (!continentCode || country.continent === continentCode)
        && (!currency || country.currencies.some((entry) => entry.code === String(currency).toUpperCase()))
        && (!lang || country.languages.some((tag) => tag.toLowerCase() === lang || tag.toLowerCase().startsWith(`${lang}-`)))
        && (!digits || country.callingCodes.some((code) => code.replace(/\D/g, "") === digits || code.split("-")[0].replace(/\D/g, "") === digits)));
      if (!list.length) return notFound("No country matches these filters. Use ISO codes: currency \"EUR\", language \"pt\", calling code \"+351\".");
      if (namesLanguage && !api.names.resolveCountryNameLocale(namesLanguage)) return notFound(unknownLanguage(api, namesLanguage));
      const names = namesLanguage ? await api.names.loadCountryNames(namesLanguage) : undefined;
      // 250 full rows are about 25 KB of an agent's context: a page of 50 by default, and the note says how to go on.
      const start = offset ?? 0;
      const page = list.slice(start, start + (limit ?? 50));
      const notes = [];
      if (lang) notes.push("GeoNames lists languages spoken by part of the population, not only official ones; do not present this as the countries where the language is official.");
      if (page.length < list.length) notes.push(page.length ? `Showing ${start + 1} to ${start + page.length} of ${list.length} countries; pass offset ${start + page.length} for the next page, or filter.` : `offset ${start} is past the ${list.length} countries that match.`);
      const countries = await Promise.all(page.map(async (country) => {
        const row = summary(country);
        const localName = names?.[country.codes.iso2];
        // localName equal to portugueseName (namesLanguage "pt-BR") says nothing new.
        const capital = (await api.names.getCountryCapitalNames(country.codes.iso2, namesLanguage ?? "en"))[0] ?? (country.capital || undefined);
        return { ...row, capital, ...(localName && localName !== row.portugueseName ? { localName } : {}) };
      }));
      return { data: { count: list.length, ...(notes.length ? { note: notes.join(" ") } : {}), countries }, datasets: ["global-countries"] };
    },
  },
  {
    name: "translate_names",
    title: "Names in another language",
    description: "Names of countries (ISO alpha-2), currencies (ISO 4217) or languages (ISO 639) in 104 languages, from Unicode CLDR.",
    inputSchema: {
      type: "object",
      properties: { kind: { type: "string", enum: ["country", "currency", "language"] }, language: languageProperty, codes: { type: "array", items: text, description: "All when omitted." } },
      required: ["kind", "language"],
    },
    async run({ kind, language, codes }, api) {
      const loaders = { country: api.names.loadCountryNames, currency: api.names.loadCurrencyNames, language: api.names.loadLanguageNames };
      const load = Object.hasOwn(loaders, kind) ? loaders[kind] : undefined;
      if (!load) return notFound(`kind must be country, currency or language.`);
      const names = await load(language);
      if (!names) return notFound(unknownLanguage(api, language));
      if (Array.isArray(codes) && codes.length > maxCodes) return notFound(`At most ${maxCodes} codes per call (got ${codes.length}); leave codes out to get every name.`);
      const wanted = Array.isArray(codes) && codes.length ? codes.map(String) : Object.keys(names);
      // Countries accept what the other tools accept: alpha-3, numeric codes and names ("USA", "Brasil").
      const resolved = new Map();
      if (kind === "country" && Array.isArray(codes)) {
        for (const code of wanted) {
          if (Object.hasOwn(names, code.trim().toUpperCase())) continue;
          const { record } = await findCountry(api, code);
          if (record) resolved.set(code, record.codes.iso2);
        }
      }
      const data = Object.fromEntries(wanted.map((code) => {
        if (resolved.has(code)) return [code, names[resolved.get(code)] ?? null];
        // Same tag forms as the library: "pt_BR" and "pt-br" are "pt-BR"; a regional tag falls back to its language.
        const tag = code.trim().replace(/_/g, "-");
        const key = kind === "language" ? tag.toLowerCase() : tag.toUpperCase();
        const base = key.split("-")[0];
        return [code, (Object.hasOwn(names, key) ? names[key] : Object.hasOwn(names, base) ? names[base] : null) ?? null];
      }));
      const unnamed = Object.entries(data).filter(([, name]) => name === null).map(([code]) => code);
      const note = unnamed.length ? `No ${kind} name for ${unnamed.slice(0, 20).map((code) => JSON.stringify(code.slice(0, 20))).join(", ")}${unnamed.length > 20 ? ` and ${unnamed.length - 20} more` : ""}: not a code the dataset uses, or one CLDR does not name in this language.` : undefined;
      return { data: { language: api.names.resolveCountryNameLocale(language), names: data, ...(note ? { note } : {}) }, datasets: ["global-countries"] };
    },
  },
  {
    name: "get_states",
    title: "States and provinces",
    description: "First-level divisions of a country (states, provinces, regions): ISO 3166-2 code (else GeoNames \"code\"), capital, bordering divisions, coastal, area km², population with year; for Brazil, biomes. Pages of 60: use offset.",
    inputSchema: {
      type: "object",
      properties: {
        country: countryProperty, language: languageProperty,
        limit: { type: "integer", minimum: 1, maximum: 500, default: 60 },
        offset: { type: "integer", minimum: 0, default: 0 },
      },
      required: ["country"],
    },
    async run({ country, language, limit, offset }, api) {
      const { record, error } = await findCountry(api, country);
      if (!record) return notFound(error);
      if (language && !api.names.resolveCountryNameLocale(language)) return notFound(unknownLanguage(api, language));
      const [divisions, facts] = await Promise.all([api.divisions(), api.facts()]);
      const byCode = await facts.loadCountryDivisionFacts(record.codes.iso2);
      // Brazil's states also carry their biomes (br-biomes), named in the chosen language where Wikidata names them.
      const biomes = record.codes.iso2 === "BR" ? await api.biomes() : undefined;
      const biomesOf = (code) => biomes?.getBiomesByState(code).map((biome) => (language ? biomes.getBiomeName(biome.id, language) : undefined) ?? biome.name);
      // Neighbours are stored as GeoNames codes ("RU.38"); they go out as the ISO code the rows carry ("RU-KDA") where there is one.
      const isoOf = new Map();
      const loaded = new Set();
      const divisionKey = (code) => {
        const countryCode = code.split(".")[0];
        if (!loaded.has(countryCode)) {
          loaded.add(countryCode);
          for (const item of divisions.getAdministrativeDivisions(countryCode)) if (item.isoCode) isoOf.set(item.code, item.isoCode);
        }
        return isoOf.get(code) ?? code;
      };
      const all = divisions.getAdministrativeDivisions(record.codes.iso2);
      const start = offset ?? 0;
      const page = all.slice(start, start + (limit ?? 60));
      const rows = await Promise.all(page.map(async (division) => {
        const fact = byCode[division.code];
        // Compact: null and empty facts are left out, so a country with 100 divisions stays readable.
        const extra = fact ? {
          localName: language ? await api.names.getDivisionName(division.code, language) : undefined,
          capital: fact.capitalId ? await api.names.getDivisionCapitalName(division.code, language ?? "en") : undefined,
          neighbours: fact.neighbours?.map(divisionKey), neighboursSource: fact.neighboursSource,
          crossBorderNeighbours: fact.crossBorderNeighbours?.length ? fact.crossBorderNeighbours.map(divisionKey) : undefined,
          coastal: fact.coastal, areaKm2: fact.areaKm2, population: fact.population, wikidataId: fact.wikidataId,
        } : {};
        const stateBiomes = biomesOf(division.code);
        // The GeoNames code only where there is no ISO code: it is what neighbours then use.
        return { name: division.name, ...(division.isoCode ? { isoCode: division.isoCode } : { code: division.code }), ...extra, ...(stateBiomes?.length ? { biomes: stateBiomes } : {}) };
      }));
      // A source shared by every row goes once, on top.
      const sources = new Set(rows.map((row) => row.neighboursSource).filter(Boolean));
      if (sources.size === 1) for (const row of rows) delete row.neighboursSource;
      // The facts note only when a row shown has one of those facts: no division of some countries (Malta) has any.
      const factFields = ["capital", "population", "areaKm2", "neighbours", "crossBorderNeighbours", "coastal"];
      const notes = rows.some((row) => factFields.some((field) => row[field] !== undefined && row[field] !== null)) ? ["capital, population and area come from Wikidata (latest figures, years vary); neighbours come from Wikidata or Natural Earth (neighboursSource)."] : [];
      if (biomes) notes.push("biomes: the state's biomes on the official biome map (2019), alphabetical, from a list Panorama compiled by hand.");
      if (page.length < all.length) notes.push(page.length ? `Showing ${start + 1} to ${start + page.length} of ${all.length} divisions; pass offset ${start + page.length} for the next page.` : `offset ${start} is past the ${all.length} divisions.`);
      return { data: { country: summary(record), count: all.length, ...(sources.size === 1 ? { neighboursSource: [...sources][0] } : {}), divisions: rows, ...(notes.length ? { note: notes.join(" ") } : {}) }, datasets: ["global-cities", "global-countries", ...(biomes ? ["br-biomes"] : [])] };
    },
  },
  {
    name: "get_area_codes",
    title: "Brazilian area codes (DDD)",
    description: "Brazilian area codes (DDD, Anatel): the states a code covers, or the codes of a state. Give code or state. A city name gives its state's codes (no city-to-code mapping): never call one the city's.",
    inputSchema: {
      type: "object",
      properties: {
        code: { ...text, description: "\"61\", \"+55 21\" or a whole phone number; without + or 00 it is read as Brazilian." },
        state: { ...text, description: "\"SP\", \"BR-SP\", a state or city name." },
      },
    },
    async run({ code, state }, api) {
      const areaCodes = await api.areaCodes();
      // Every row is Brazil's: the country ID is noise, and the GeoNames division code repeats the ISO code.
      const compact = ({ areaCode, states, municipalities }) => ({ areaCode, states: states.map(({ isoCode, divisionCode, ...rest }) => ({ ...(isoCode ? { isoCode } : { divisionCode }), ...rest })), municipalities });
      if (code !== undefined && state !== undefined) return notFound("Give a code or a state, not both.");
      if (code !== undefined) {
        const record = areaCodes.getAreaCode(String(code));
        if (!record) return notFound(`No Brazilian area code found in "${code}". Codes run from 11 to 99; a foreign number (+1, +351…) has none.`);
        return { data: { countryCode: "BR", ...compact(record) }, datasets: ["br-area-codes"] };
      }
      if (state === undefined) return notFound("Pass code (e.g. \"61\" or a phone number) or state (e.g. \"SP\").");
      let rows = areaCodes.getAreaCodesByState(String(state));
      let label = String(state).toUpperCase();
      // Found by its name ("Minas Gerais"): labelled by its letters, as a code would be.
      const byName = rows[0]?.states.find((item) => normalize(item.name) === normalize(state));
      if (byName) label = byName.isoCode.replace(/^BR-/, "");
      if (!rows.length) {
        // A name, as find_places takes it: "São Paulo", "distrito federal", "Minas".
        const divisions = await api.divisions();
        const wanted = normalize(state);
        const division = divisions.getAdministrativeDivisions("BR").find((item) => normalize(item.name) === wanted) ?? divisions.searchAdministrativeDivisions(String(state), "BR")[0];
        if (division?.isoCode) {
          rows = areaCodes.getAreaCodesByState(division.isoCode);
          label = division.isoCode.replace(/^BR-/, "");
        }
      }
      let note;
      const datasets = ["br-area-codes"];
      if (!rows.length) {
        // A city ("Belo Horizonte"): the data counts municipalities per code but does not list them, so the answer is the
        // state's codes, said plainly. A name shared by towns in several states ("Campinas") takes the largest and names
        // the other states.
        const wanted = normalize(state);
        const towns = (await (await api.cityLoader()).loadCities("BR"))
          .filter((place) => place.featureCode !== "PPLX" && normalize(place.name) === wanted)
          .sort((a, b) => (b.population ?? 0) - (a.population ?? 0));
        const divisions = (await api.divisions()).getAdministrativeDivisions("BR");
        const states = [...new Set(towns.map((place) => place.administrativeCodes.level1))]
          .map((admin1) => divisions.find((item) => item.admin1Code === admin1)).filter((item) => item?.isoCode);
        if (states.length) {
          const [home, ...others] = states;
          rows = areaCodes.getAreaCodesByState(home.isoCode);
          label = home.isoCode.replace(/^BR-/, "");
          const elsewhere = others.length ? ` (the largest of that name; others are in ${others.map((item) => item.name).join(", ")})` : "";
          note = `${towns[0].name} is in ${home.name}${elsewhere}. These are all of the state's codes: the data lists area codes per state, not per city.`;
          datasets.push("global-cities");
        }
      }
      if (!rows.length) return notFound(`No Brazilian state or city matches "${state}". Use an abbreviation such as "SP", an ISO code such as "BR-SP" or a name such as "São Paulo".`);
      return { data: { countryCode: "BR", state: label, ...(note ? { note } : {}), areaCodes: rows.map(compact) }, datasets };
    },
  },
  {
    name: "find_places",
    title: "Cities and places",
    description: "Populated places of one country (over 1,000 inhabitants), largest first, by part of the name, state or minimum population, with state, municipality (outside Brazil the second-level division: county, district), population, coordinates, IANA timezone (timeZones gives each zone's UTC offset and local time when called) (use it for \"what time is it in\"). Names are GeoNames English names (\"Munich\"). No biomes per municipality: get_states has them per state.",
    inputSchema: {
      type: "object",
      properties: {
        country: countryProperty,
        name: { ...text, description: "Part of the name." },
        state: { ...text, description: "ISO 3166-2 code, its suffix (\"SP\") or name." },
        minPopulation: { type: "integer", minimum: 0 },
        limit: limitProperty,
      },
      required: ["country"],
    },
    async run({ country, name, state, minPopulation, limit }, api) {
      const { record, error } = await findCountry(api, country);
      if (!record) return notFound(error);
      // Only this country's places load (global/cities/load), not all 172,000: one lookup stays light for the whole session.
      const [divisions, placesOfCountry] = await Promise.all([api.divisions(), api.cityLoader().then((loader) => loader.loadCities(record.codes.iso2))]);
      let division;
      if (state) {
        // As the library reads it: the ISO code or its suffix first ("13" in Japan is ISO's Tokyo, not GeoNames' Hyōgo),
        // then the GeoNames code; then the name, and last a name search ("Minas" finds Minas Gerais).
        const wanted = normalize(state);
        division = divisions.getAdministrativeDivision(state, record.codes.iso2)
          ?? divisions.getAdministrativeDivisions(record.codes.iso2).find((item) => normalize(item.name) === wanted)
          ?? divisions.searchAdministrativeDivisions(state, record.codes.iso2)[0];
        if (!division) return notFound(`No state or province of ${record.name} matches "${state}". Try get_states.`);
      }
      let query = name ? normalize(name) : "";
      // Names are GeoNames English names; the capital also answers to its name in a few common languages ("Londres",
      // "Roma", "Pequim"), read as the English one, said in a note.
      if (query) {
        const english = record.capital ?? (await api.names.getCountryCapitalNames(record.codes.iso2, "en"))[0];
        if (english && normalize(english) !== query) {
          for (const locale of ["pt-BR", "es", "fr", "de", "it"]) {
            if ((await api.names.getCountryCapitalNames(record.codes.iso2, locale)).some((local) => normalize(local) === query)) {
              api.notes?.push(`Read "${name}" as "${english}", the capital's name in GeoNames.`);
              query = normalize(english);
              break;
            }
          }
        }
      }
      const places = placesOfCountry
        .filter((place) => place.featureCode !== "PPLX"
          && (!division || place.administrativeCodes.level1 === division.admin1Code)
          && (!query || normalize(place.name).includes(query) || normalize(place.asciiName ?? "").includes(query))
          && (minPopulation === undefined || (place.population ?? 0) >= minPopulation))
        // A place named exactly as asked comes first ("Rome" before "Romeno"), then by size.
        .sort((a, b) => (query ? Number(exactPlace(b, query)) - Number(exactPlace(a, query)) : 0) || (b.population ?? 0) - (a.population ?? 0));
      // With a state filter every row has the same state: it goes once, on top.
      const shown = places.slice(0, clampLimit(limit)).map((place) => ({
        name: place.name, ...(division ? {} : { state: divisions.getCityAdministrativeDivision(place)?.name }), municipality: place.administrativeLevel2Name,
        population: place.population, latitude: place.latitude, longitude: place.longitude, timezone: place.timezone,
      }));
      // Local names ("Roma", "Lisboa", "München") match nothing or only places that contain them; say so instead of letting a near miss pass as the answer.
      const notes = [];
      if (query && !places.some((place) => exactPlace(place, query))) {
        notes.push(`${places.length ? `No place is named exactly "${name.slice(0, 80)}"; these names contain it.` : `No place name contains "${name.slice(0, 80)}".`} Place names are GeoNames English names ("Rome", "Lisbon", "Munich"); for a local name, try the English one.`);
      }
      if (places.length > shown.length) notes.push(`Showing ${shown.length} of ${places.length} places; raise limit (at most ${maxLimit}) or narrow the search. The spreadsheets attached to each GitHub Release list every place.`);
      const note = notes.length ? notes.join(" ") : undefined;
      // Each zone once, not on every row: its UTC offset and local time when called.
      const timeZones = Object.fromEntries([...new Set(shown.map((place) => place.timezone).filter(Boolean))].map((zone) => [zone, zoneNow(zone)]));
      return { data: { country: summary(record), ...(division ? { state: division.name, ...(division.isoCode ? { stateIsoCode: division.isoCode } : {}) } : {}), total: places.length, ...(note ? { note } : {}), places: shown, ...(shown.length ? { timeZones } : {}) }, datasets: ["global-cities", "global-countries"] };
    },
  },
  {
    name: "get_exchange_rates",
    title: "PTAX exchange rates",
    description: "Central Bank of Brazil PTAX rates in reais per 1 unit of a currency: the latest closing in the snapshot (not necessarily today: give its referenceDate), or the daily history between from and to (the 12 months before the snapshot, not a calendar year; no weekends or Brazilian holidays) with a summary: use summary.rateSell.mean for a period average. rateSell is the usual quote; observationAt is Brasília time. For one day, from equals to.",
    inputSchema: {
      type: "object",
      properties: {
        currency: { ...text, description: "USD, EUR, GBP, JPY, CHF, CAD, AUD, DKK, NOK or SEK; all (latest only) when omitted." },
        from: { ...text, description: "YYYY-MM-DD" },
        to: { ...text, description: "YYYY-MM-DD" },
        quotes: { type: "boolean", description: "false: the summary only, without each day's quote (for averages over long ranges)." },
      },
    },
    async run({ currency, from: typedFrom, to: typedTo, quotes: withQuotes }, api) {
      const ptax = await api.ptax();
      // "15/03/2026" and "15-03-2026" (day first, as in Brazil) are read as 2026-03-15, like the command line does.
      const dayFirst = (value) => {
        const match = typeof value === "string" ? /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(value.trim()) : null;
        return match ? `${match[3]}-${match[2].padStart(2, "0")}-${match[1].padStart(2, "0")}` : value;
      };
      const from = dayFirst(typedFrom);
      const to = dayFirst(typedTo);
      const code = currency ? (currencyWords[normalize(currency)] ?? String(currency).trim().toUpperCase()) : undefined;
      const known = [...new Set(ptax.getCurrencyQuotes().map((quote) => quote.baseCurrency))];
      if (code && !known.includes(code)) return notFound(`PTAX covers ${known.join(", ")}; "${currency}" is not one of them.`);
      if ((from || to) && !code) return notFound("Give a currency for a history between dates; without one, the answer is the latest closing of every currency.");
      for (const [label, value, typed] of [["from", from, typedFrom], ["to", to, typedTo]]) {
        if (value && !isCalendarDate(String(value).trim())) return notFound(`"${label}" must be a date in YYYY-MM-DD format (or DD/MM/YYYY), such as 2026-01-31 (got ${JSON.stringify(String(typed).slice(0, 40))}).`);
      }
      if (code && from && to && from > to) return notFound(`"from" (${from}) is after "to" (${to}); swap them.`);
      if (code && (from || to)) {
        const all = ptax.getCurrencyQuoteHistory(code);
        const coverage = { from: all[0]?.referenceDate, to: all.at(-1)?.referenceDate };
        let history = ptax.getCurrencyQuoteHistory(code, { from, to });
        // One day with no bulletin (a weekend, a holiday): the closing in force that day is the previous business day's.
        let dayNote;
        if (!history.length && from && from === to && from >= coverage.from && from <= coverage.to) {
          const before = all.filter((quote) => quote.referenceDate < from).at(-1);
          if (before) {
            history = [before];
            dayNote = `No bulletin on ${from} (weekend or Brazilian holiday); this is the closing in force that day, from ${before.referenceDate}.`;
          }
        }
        if (!history.length) {
          if ((to && to < coverage.from) || (from && from > coverage.to)) return notFound(`That range is outside the history, which covers ${coverage.from} to ${coverage.to}.`);
          return notFound(`No PTAX closing for ${code} in that range. There is no bulletin on weekends or Brazilian holidays, so widen the range to reach the previous business day. History covers ${coverage.from} to ${coverage.to}.`);
        }
        const clipped = (from && from < coverage.from) || (to && to > coverage.to);
        const note = dayNote ?? (clipped ? `Only ${coverage.from} to ${coverage.to} is covered; the rest of the range has no data here.` : undefined);
        // A year of full records is about 45 KB of an agent's context; the fields every row shares go once, on top.
        const bulletins = [...new Set(history.map((quote) => quote.bulletinType))];
        const quotes = history.map(({ referenceDate, rateBuy, rateSell, bulletinType }) => ({ referenceDate, rateBuy, rateSell, ...(bulletins.length > 1 ? { bulletinType } : {}) }));
        // A model asked for "the average in January" otherwise adds 21 numbers itself, and gets it wrong.
        const summaryOf = (field) => {
          const values = history.map((quote) => quote[field]).filter((value) => typeof value === "number");
          if (!values.length) return undefined;
          const round = (value) => Math.round(value * 1e4) / 1e4;
          return { mean: round(values.reduce((sum, value) => sum + value, 0) / values.length), min: Math.min(...values), max: Math.max(...values), first: values[0], last: values.at(-1) };
        };
        const summary = { rateSell: summaryOf("rateSell"), rateBuy: summaryOf("rateBuy") };
        return { data: { currency: code, quoteCurrency: "BRL", ...(bulletins.length === 1 ? { bulletinType: bulletins[0] } : {}), coverage, ...(note ? { note } : {}), count: history.length, summary, ...(withQuotes === false ? {} : { quotes }) }, datasets: ["bcb-ptax"] };
      }
      return { data: ptax.getCurrencyQuotes(code), datasets: ["bcb-ptax"] };
    },
  },
  {
    name: "get_trends",
    title: "Weekly trends",
    description: "Last week's trends (tell the user the week's dates). wikipedia: most read articles of a language edition or of readers in a country. news: GDELT coverage per country (events, articles, tone -10 to +10), or of one country. Rows carry five weeks, oldest first; baselineRatio is the last over the mean of the four before: sort by it to find what stands out.",
    inputSchema: {
      type: "object",
      properties: {
        source: { type: "string", enum: ["wikipedia", "news"] },
        language: { ...text, description: "Wikipedia edition (\"pt\")." },
        country: { ...countryProperty, description: "Code or name. wikipedia: readers' country; news: that country only." },
        sort: { type: "string", enum: ["views", "baselineRatio"], default: "views" },
        limit: limitProperty,
      },
      required: ["source"],
    },
    async run({ source, language, country, sort, limit }, api) {
      const trends = await api.trends();
      const week = trends.weeklyTrendsManifest.referencePeriod;
      const max = clampLimit(limit);
      if (sort !== undefined && sort !== "views" && sort !== "baselineRatio") return notFound("sort must be views or baselineRatio.");
      const order = (rows) => sort === "baselineRatio" ? [...rows].sort((a, b) => (b.baselineRatio ?? -1) - (a.baselineRatio ?? -1)) : [...rows];
      if (source === "news" && language !== undefined) return notFound("language applies to wikipedia only; for news, give a country or nothing.");
      if (source === "wikipedia" && country && language !== undefined) return notFound("Give a language or a country for wikipedia, not both.");
      let record;
      if (country) {
        const found = await findCountry(api, country);
        if (!found.record) return notFound(found.error);
        record = found.record;
      }
      if (source === "news") {
        const rows = record ? trends.getNewsAttention(record.codes.iso2) : order(trends.getNewsAttention()).slice(0, max);
        return { data: { week, countries: rows.map(({ countryId, ...row }) => ({ ...row, countryName: api.countries.getCountry(row.countryCode)?.name })) }, datasets: ["weekly-trends", "global-countries"] };
      }
      if (source !== "wikipedia") return notFound("source must be wikipedia or news.");
      if (record) {
        const rows = trends.getCountryWikipediaTrends(record.codes.iso2);
        if (!rows.length) return notFound(`Wikimedia publishes no reading list for ${record.name} (too few readers to share it safely). Try a language edition instead.`);
        const { common, rows: articles } = hoist(order(rows).slice(0, max).map(article), ["project"]);
        return { data: { week, country: summary(record), ...common, articles }, note: "Country reading lists have no weekly history: no weeklyViews or baselineRatio.", datasets: ["weekly-trends", "global-countries"] };
      }
      if (!language) return notFound(`Give a language (${trends.wikipediaTrendLanguages.join(", ")}) or a country.`);
      const rows = trends.getWikipediaTrends(language);
      if (!rows.length) return notFound(`No weekly list for the "${language}" Wikipedia. Editions: ${trends.wikipediaTrendLanguages.join(", ")}.`);
      const { common, rows: articles } = hoist(order(rows).slice(0, max).map(article), ["project"]);
      // Said here rather than in the tool description, which every conversation carries.
      return { data: { week, language: rows[0].language, ...common, articles }, note: "views is the source's weekly total and can differ slightly from the last weeklyViews value.", datasets: ["weekly-trends"] };
    },
  },
  {
    name: "get_region_population",
    title: "European regional population",
    description: "Population on 1 January of European NUTS 3 regions (Eurostat; EU, EFTA and candidates): one region by code or name, or a country's regions, largest first.",
    inputSchema: {
      type: "object",
      properties: {
        region: { ...text, description: "NUTS 3 code (\"PT11A\") or part of the name, in the national language." },
        country: { ...countryProperty, description: "ISO or NUTS code (\"EL\"), or name." },
        limit: limitProperty,
      },
    },
    async run({ region, country, limit }, api) {
      const europe = await api.europe();
      let rows;
      const regionText = region === undefined ? "" : String(region).trim();
      if (regionText) {
        const code = regionText.toUpperCase();
        const wanted = normalize(region);
        const exact = europe.getEuropeanRegionalPopulation().filter((row) => row.regionCode === code || normalize(row.regionName) === wanted);
        // A two- or three-letter value that is no region is a country ("PT"), as in the library; only longer text is
        // searched inside names, so "PT" never finds "Kempten".
        rows = exact.length ? exact
          : regionText.length <= 3 ? europe.getEuropeanRegionalPopulation(regionText)
          : europe.getEuropeanRegionalPopulation().filter((row) => normalize(row.regionName).includes(wanted));
        if (country !== undefined) {
          // A country name ("Germany", "Alemanha") resolves like everywhere else; the library takes codes only.
          let countryCode = String(country).trim();
          if (!europe.getEuropeanRegionalPopulation(countryCode).length) countryCode = (await findCountry(api, country)).record?.codes.iso2 ?? countryCode;
          const inCountry = new Set(europe.getEuropeanRegionalPopulation(countryCode).map((row) => row.regionCode));
          rows = rows.filter((row) => inCountry.has(row.regionCode));
        }
        if (!rows.length) return notFound(`No NUTS 3 region matches "${region}"${country !== undefined ? ` in "${country}"` : ""}. Eurostat names are in the national language ("Lisboa", "München"); try that, or pass only a country to list its regions. NUTS 3 regions are districts: for a whole state or province ("Bavaria"), use get_states.`);
      } else if (country !== undefined) {
        rows = europe.getEuropeanRegionalPopulation(String(country).trim());
        if (!rows.length) {
          const { record } = await findCountry(api, country);
          rows = record ? europe.getEuropeanRegionalPopulation(record.codes.iso2) : [];
        }
        if (!rows.length) return notFound(`No Eurostat NUTS 3 data for "${country}". The dataset covers the EU, EFTA and candidate countries.`);
      } else {
        return notFound("Give a region (NUTS 3 code or name) or a country.");
      }
      const sorted = [...rows].sort((a, b) => (b.value ?? 0) - (a.value ?? 0));
      const shown = sorted.slice(0, clampLimit(limit)).map(({ regionCode, regionName, countryCode, value, referencePeriod, observationStatus }) => ({ regionCode, regionName, countryCode, population: value, year: referencePeriod, observationStatus }));
      const note = rows.length > shown.length ? `Showing the ${shown.length} most populous of ${rows.length} regions; raise limit (at most ${maxLimit}) to see more.` : undefined;
      return { data: { total: rows.length, ...(note ? { note } : {}), regions: shown }, datasets: ["eurostat-nuts3-population"] };
    },
  },
  {
    name: "list_sources",
    title: "Datasets and sources",
    description: "The datasets behind these tools: sources, licenses, versions and import dates. With dataset, one in full: license links, attribution and known limitations.",
    inputSchema: { type: "object", properties: { dataset: { ...text, description: "Dataset ID (\"bcb-ptax\")." } } },
    async run({ dataset }, api) {
      const ids = api.catalog.listDatasets().map((item) => item.id);
      if (dataset !== undefined && !ids.includes(dataset)) return notFound(`No dataset "${String(dataset).slice(0, 60)}". Datasets: ${ids.join(", ")}.`);
      // All seven in full are about 35 KB, mostly limitations: the overview is short, one dataset is complete.
      const full = dataset !== undefined;
      return { data: (full ? [dataset] : ids).map((id) => api.catalog.getDataset(id)).map((item) => ({
        id: item.id, name: item.name, version: item.version, importedAt: item.importedAt, counts: item.counts, cite: citeFor(item), attribution: item.attribution,
        sources: item.sources.map((source) => full
          ? { name: source.name, license: source.license, licenseUrl: source.licenseUrl, url: source.url, attribution: source.attribution }
          : { name: source.name, license: source.license }),
        ...(full ? { limitations: item.limitations, changes: "Adapted by Panorama: records selected and normalized; see the dataset's transformations." } : { limitationCount: item.limitations.length }),
      })), datasets: [] };
    },
  },
];

/** A trends row without what the answer states once: its ID, scope, language, country and country ID. */
function article({ id, scope, language, countryCode, countryId, ...rest }) {
  return rest;
}
/** Moves the fields every row shares to the top of the answer; rows keep the ones that differ. */
function hoist(rows, fields) {
  const common = {};
  for (const field of fields) {
    if (rows.length && rows.every((row) => row[field] === rows[0][field])) {
      common[field] = rows[0][field];
      rows = rows.map(({ [field]: _, ...rest }) => rest);
    }
  }
  return { common, rows };
}
function normalize(value) {
  return String(value).normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase();
}
function clampLimit(limit) {
  return Number.isInteger(limit) ? Math.min(Math.max(limit, 1), maxLimit) : 20;
}
function summary(country) {
  return { code: country.codes.iso2, iso3: country.codes.iso3, name: country.name, portugueseName: brazilianPortugueseName(country), flag: country.flagEmoji ?? null };
}
/** Wikidata facts of a country for get_country, with names in `language`; null and empty values left out. */
async function countryFacts(api, code, language) {
  const fact = (await api.facts()).getCountryFacts(code);
  if (!fact) return null;
  const [capitals, demonym, highestPoint] = await Promise.all([api.names.getCountryCapitalNames(code, language), api.names.getDemonym(code, language), api.names.getHighestPointName(code, language)]);
  return Object.fromEntries(Object.entries({
    capitals: capitals.length ? capitals : undefined, demonym, officialLanguages: fact.officialLanguages.length ? fact.officialLanguages : undefined,
    drivingSide: fact.drivingSide ?? undefined, landlocked: fact.landlocked ?? undefined,
    highestPoint: fact.highestPoint ? { name: highestPoint ?? null, elevationM: fact.highestPoint.elevationM } : undefined,
    population: fact.population ?? undefined, wikidataId: fact.wikidataId ?? undefined,
    namesLanguage: api.names.resolveCountryNameLocale(language) ?? null,
  }).filter(([, value]) => value !== undefined));
}
function unknownLanguage(api, language) {
  return `No names for the language "${String(language).slice(0, 40)}". Supported: ${api.names.countryNameLocales.join(", ")}.`;
}

function notFound(message) {
  // Messages quote the input; a huge argument must not come back in full.
  if (message.length > 600) message = `${message.slice(0, 600)}…`;
  return { error: message };
}
// Codes and names in English and Portuguese, as a person asks: "Europa", "América do Sul".
const continentCodes = { af: "AF", africa: "AF", an: "AN", antarctica: "AN", antartida: "AN", antartica: "AN", as: "AS", asia: "AS", eu: "EU", europe: "EU", europa: "EU", na: "NA", "north america": "NA", "america do norte": "NA", oc: "OC", oceania: "OC", sa: "SA", "south america": "SA", "america do sul": "SA" };
// Everyday words for the PTAX currencies, in English and Portuguese, so "dólar" works as well as "USD".
const currencyWords = { dolar: "USD", dollar: "USD", "dolar americano": "USD", "us dollar": "USD", euro: "EUR", libra: "GBP", "libra esterlina": "GBP", pound: "GBP", iene: "JPY", yen: "JPY", "franco suico": "CHF", "swiss franc": "CHF", "dolar canadense": "CAD", "canadian dollar": "CAD", "dolar australiano": "AUD", "australian dollar": "AUD", "coroa dinamarquesa": "DKK", "coroa norueguesa": "NOK", "coroa sueca": "SEK" };
// Common names that are not ISO codes ("UK", "EUA", "England") resolve in the library's getCountry; these get a note.
const ukNations = { england: "England", inglaterra: "England", scotland: "Scotland", escocia: "Scotland", wales: "Wales", "pais de gales": "Wales", "northern ireland": "Northern Ireland", "irlanda do norte": "Northern Ireland" };
/** The library's pt-BR rule (getCountry with locale "pt-BR"): CLDR, unless CLDR uses a disambiguation form. */
function brazilianPortugueseName(country) {
  const cldr = country.names.cldrPortuguese?.replace(/, RAE da China$/, ""); // "Hong Kong, RAE da China" is plain "Hong Kong"
  const naturalEarth = country.names.naturalEarthPortuguese;
  if (cldr && !(naturalEarth && /\s-\s|\(|, RAE /.test(cldr))) return cldr;
  return naturalEarth ?? cldr ?? null;
}
// A real calendar day written as YYYY-MM-DD: "2026-13-45" and "25/12/2025" are refused before any comparison.
const isCalendarDate = (value) => /^\d{4}-\d{2}-\d{2}$/.test(value) && (() => { const time = Date.parse(`${value}T00:00:00Z`); return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === value; })();
// "New York" is GeoNames' "New York City", as are Mexico City, Kuwait City and Panama City: the name plus "City" counts as exact.
const exactPlace = (place, query) => [place.name, place.asciiName ?? ""].some((name) => { const plain = normalize(name); return plain === query || plain === `${query} city`; });
/** Resolves a code or a name to one country; an ambiguous or unknown name gets an error that says what to pass. */
async function findCountry(api, value) {
  const query = String(value ?? "").trim();
  if (!query) return { error: "Give a country: an ISO code such as \"BR\" or a name." };
  const direct = api.countries.getCountry(/^\d{1,2}$/.test(query) ? query.padStart(3, "0") : query);
  if (direct) {
    // A constituent country resolves to the United Kingdom: say so, so "England" data is not taken for England alone.
    const key = normalize(query).replace(/[’']/g, "");
    if (Object.hasOwn(ukNations, key)) api.notes?.push(`${ukNations[key]} is part of the United Kingdom (GB); this answer is for the whole United Kingdom.`);
    return { record: direct };
  }
  if (/^[A-Za-z]{2,3}$/.test(query)) {
    // "SP", "MG": a Brazilian state's letters, the usual mix-up.
    const state = (await api.divisions()).getAdministrativeDivisions("BR").find((item) => item.isoCode === `BR-${query.toUpperCase()}`);
    if (state) return { error: `"${query}" is not a country code; ${state.isoCode} is ${state.name}, a state of Brazil. Pass "BR" for the country.` };
    return { error: `"${query}" is not an ISO 3166 country code. Use alpha-2 ("GB") or alpha-3 ("GBR"), or a name; search_countries finds codes.` };
  }
  for (const locale of ["en", "pt-BR"]) {
    const code = await api.names.findCountryCodeByName(query, locale) ?? await api.names.findCountryCodeByName(query.replace(/'/g, "’"), locale);
    if (code) return { record: api.countries.getCountry(code) };
  }
  const matches = api.countries.searchCountries(query);
  const exact = matches.filter((country) => [country.name, ...Object.values(country.names ?? {})].some((name) => typeof name === "string" && normalize(name) === normalize(query)));
  if (exact.length === 1) return { record: exact[0] };
  if (matches.length === 1) return { record: matches[0] };
  // "Deutschland", "Alemania", "Allemagne": an exact name in another common language, before guessing at typos.
  if (!matches.length) {
    for (const locale of ["es", "fr", "de", "it"]) {
      const code = await api.names.findCountryCodeByName(query, locale);
      if (code) return { record: api.countries.getCountry(code) };
    }
  }
  if (matches.length > 1) return { error: `"${query}" matches ${matches.slice(0, 8).map((country) => `${country.codes.iso2} (${country.name})`).join(", ")}${matches.length > 8 ? ", …" : ""}. Pass the code.` };
  // A capital typed as a country ("Londres", "Tokyo"): name the country rather than answer for it.
  const wanted = normalize(query);
  for (const country of api.countries.countries) {
    const capitals = [country.capital, ...(await api.names.getCountryCapitalNames(country.codes.iso2, "en")), ...(await api.names.getCountryCapitalNames(country.codes.iso2, "pt-BR"))];
    if (capitals.some((name) => name && normalize(name) === wanted)) {
      return { error: `"${query}" is the capital of ${country.name} (${country.codes.iso2}), not a country. Pass "${country.codes.iso2}" for the country, or ask find_places with country "${country.codes.iso2}" and name "${country.capital ?? query}" for the city.` };
    }
  }
  // A state typed as a country ("SP", "Bavaria", "California"): name it and its country.
  const division = (await api.divisions()).searchAdministrativeDivisions(query).find((item) => normalize(item.name) === wanted || normalize(item.asciiName) === wanted);
  if (division) return { error: `"${query}" is a state or province of ${api.countries.getCountry(division.countryCode)?.name ?? division.countryCode} (${division.isoCode ?? division.code}), not a country. Pass "${division.countryCode}" for the country.` };
  // A Brazilian city typed as a country ("Campinas"): the usual question from Brazil.
  const town = (await (await api.cityLoader()).loadCities("BR")).find((place) => normalize(place.name) === wanted);
  if (town) return { error: `"${query}" is a place in Brazil, not a country. Ask find_places with country "BR" and name "${query}".` };
  // A typo ("Brazl", "Germnay"): the nearest English or Portuguese names.
  const near = [];
  for (const country of api.countries.countries) {
    for (const name of [country.name, (await api.names.getCountryName?.(country.codes.iso2, "pt-BR"))]) {
      if (!name) continue;
      const gap = editDistance(normalize(name), wanted);
      if (gap <= Math.max(1, Math.floor(wanted.length / 4))) near.push({ gap, label: `${name} (${country.codes.iso2})`, code: country.codes.iso2 });
    }
  }
  near.sort((a, b) => a.gap - b.gap);
  // One clear nearest name is read as meant, and said ("Read "Brazl" as Brazil"); several stay a question.
  const best = near.filter((item) => item.gap === near[0]?.gap);
  if (best.length && new Set(best.map((item) => item.code)).size === 1) {
    api.notes?.push(`Read "${query}" as ${best[0].label}.`);
    return { record: api.countries.getCountry(best[0].code) };
  }
  const suggestions = [...new Map(near.map((item) => [item.code, item.label])).values()].slice(0, 3);
  return { error: `No country or territory matches "${query}".${suggestions.length ? ` Did you mean ${suggestions.join(" or ")}?` : " Try search_countries with part of the name."}` };
}
/** Edit distance between two folded names, a swap of two letters counting as one ("Germnay"), for "Did you mean". */
function editDistance(a, b) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => Array.from({ length: b.length + 1 }, (_, j) => (i === 0 ? j : j === 0 ? i : 0)));
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
  }
  return d[a.length][b.length];
}
/** Checks arguments against the tool's input schema, so a wrong type or name gets a clear error instead of a silent default. */
function invalidArguments(tool, args) {
  if (typeof args !== "object" || args === null || Array.isArray(args)) return "arguments must be an object.";
  const properties = tool.inputSchema.properties ?? {};
  for (const [name, value] of Object.entries(args)) {
    if (!Object.hasOwn(properties, name)) return `Unknown argument "${name}". ${tool.name} takes: ${Object.keys(properties).join(", ") || "no arguments"}.`;
    if (value === undefined || value === null) continue;
    const schema = properties[name];
    if (schema.type === "string" && typeof value !== "string" && typeof value !== "number") return `${name} must be a string.`;
    if (schema.type === "integer" && (!Number.isInteger(value) || (schema.minimum !== undefined && value < schema.minimum) || (schema.maximum !== undefined && value > schema.maximum))) {
      return `${name} must be an integer${schema.minimum !== undefined ? ` from ${schema.minimum}` : ""}${schema.maximum !== undefined ? ` to ${schema.maximum}` : ""}.`;
    }
    if (schema.type === "boolean" && typeof value !== "boolean") return `${name} must be true or false.`;
    if (schema.type === "array" && (!Array.isArray(value) || value.some((item) => typeof item !== "string"))) return `${name} must be a list of strings.`;
    // "Wikipedia" is "wikipedia": the case of a fixed value says nothing.
    if (schema.enum && typeof value === "string" && !schema.enum.includes(value)) {
      const same = schema.enum.find((item) => item.toLowerCase() === value.trim().toLowerCase());
      if (same) args[name] = same;
    }
    if (schema.enum && !schema.enum.includes(args[name])) return `${name} must be one of ${schema.enum.join(", ")}.`;
  }
  return undefined;
}
// The credit each dataset's terms ask for, in one line (DATA-LICENSES.md): CC BY sources are named with the license and
// "adapted", ODbL with its name, GDELT with its link. Full licenses, URLs and changes are in list_sources.
const cites = {
  "global-countries": "GeoNames, https://www.geonames.org/ (CC BY 4.0); names and conventions from the Unicode CLDR Project, © Unicode, Inc. (Unicode License v3); Twemoji graphics © Twitter, Inc. and other contributors (CC BY 4.0); Made with Natural Earth; facts from Wikidata (CC0). Adapted by Panorama.",
  "global-cities": "GeoNames, https://www.geonames.org/ (CC BY 4.0); Wikidata (CC0); Made with Natural Earth. Adapted by Panorama.",
  "bcb-ptax": "Banco Central do Brasil — PTAX, under the Open Database License (ODbL) 1.0. Adapted by Panorama.",
  "weekly-trends": "News event data from the GDELT Project, https://www.gdeltproject.org/; pageview data from the Wikimedia Foundation (CC0); FIPS to ISO country codes from GeoNames (CC BY 4.0). Adapted by Panorama.",
  "br-area-codes": "Area codes from Anatel (Agência Nacional de Telecomunicações), Códigos Nacionais open data. Adapted by Panorama.",
  "br-biomes": "Biomes per state compiled by Panorama from the official biome map (2019) (CC0); names from Wikidata (CC0).",
};
/** The one-line credit of a dataset; a dataset not in the table falls back on its sources' own attribution texts. */
function citeFor(dataset) {
  if (Object.hasOwn(cites, dataset.id)) return cites[dataset.id];
  // Eurostat's text carries its extraction date and asks for the changes to be stated: it is used as written.
  const credits = [...new Set(dataset.sources.map((source) => source.attribution ?? `${source.name} (${source.license})`))];
  return `${credits.join(" ")}${dataset.id.startsWith("eurostat") ? " Adapted by Panorama; Eurostat is not responsible for the adapted data." : ""}`;
}
/** Compact attribution, about 200 bytes per dataset instead of 0.8 to 1.8 KB: enough to cite, the rest in list_sources. */
function attributionFor(api, ids) {
  return ids.map((id) => api.catalog.getDataset(id)).filter(Boolean).map((dataset) => ({ dataset: dataset.id, version: dataset.version, importedAt: dataset.importedAt, cite: citeFor(dataset) }));
}

/** JSON.stringify replacer: drops object fields that are null; array items stay, so five weeks stay five. */
function withoutNulls(key, value) {
  return value === null && !Array.isArray(this) ? undefined : value;
}

/**
 * Runs one tool (an object of `tools`, or its name) with arguments as an MCP client sends them: checked against the
 * input schema, null left out, text trimmed. Returns `{ error }` with a message for the user, or `{ answer }` with
 * `data`, an optional `note` and `attribution`. Errors the tool throws propagate. Shared by the MCP server and the
 * CLI lookup commands, so both resolve countries, states and codes the same way.
 */
export async function callTool(toolOrName, given, api) {
  const tool = typeof toolOrName === "string" ? tools.find((candidate) => candidate.name === toolOrName) : toolOrName;
  if (!tool) throw new Error(`Unknown tool: ${String(toolOrName).slice(0, 100)}`);
  const invalid = invalidArguments(tool, given);
  if (invalid) return { error: invalid };
  // A null argument means "not given", and a number in a text field is that text: the tools then see one shape.
  const properties = tool.inputSchema.properties ?? {};
  // Text is trimmed like the library trims it; an empty text is refused rather than read as "no filter".
  const args = Object.fromEntries(Object.entries(given).filter(([, value]) => value !== null && value !== undefined)
    .map(([name, value]) => [name, properties[name]?.type === "string" ? String(value).trim() : Array.isArray(value) ? value.map((item) => String(item).trim()) : value]));
  const empty = Object.keys(args).find((name) => args[name] === "");
  if (empty) return { error: `${empty} is empty: give a value or leave it out.` };
  for (const field of tool.inputSchema.required ?? []) {
    // "country" is the one an agent leaves out: places and states are searched one country at a time.
    if (args[field] === undefined || args[field] === "") return { error: `Missing argument: ${field}${field === "country" ? `. ${tool.name} works within one country: pass its ISO code or name, such as "FR" or "France".` : ""}` };
  }
  // Notes the lookups raise along the way ("England is part of the United Kingdom") belong to this call only.
  const notes = [];
  const result = await tool.run(args, { ...api, notes });
  if (result.error) return { error: result.error };
  const note = [...notes, ...(result.note ? [result.note] : [])].join(" ");
  return { answer: { data: result.data, ...(note ? { note } : {}), attribution: attributionFor(api, result.datasets) } };
}

/**
 * Handles one parsed JSON-RPC message and returns the response object, or `undefined` for a notification.
 * Exported for tests; `api` holds the loaded modules (see runPublicMcp).
 */
export async function handleMcpMessage(message, api, version) {
  const isRequest = message && Object.hasOwn(message, "id");
  const reply = (result) => ({ jsonrpc: "2.0", id: message.id, result });
  const fail = (code, text) => ({ jsonrpc: "2.0", id: message?.id ?? null, error: { code, message: text } });
  // A response from the client (result or error, no method) is never answered: its id belongs to the client.
  if (message && typeof message === "object" && message.method === undefined && isRequest && (Object.hasOwn(message, "result") || Object.hasOwn(message, "error"))) return undefined;
  if (!message || message.jsonrpc !== "2.0" || typeof message.method !== "string") return fail(-32600, "Invalid request");
  if (isRequest && message.id === null) return fail(-32600, "Invalid request: id must not be null");
  if (isRequest && typeof message.id !== "string" && typeof message.id !== "number") return { jsonrpc: "2.0", id: null, error: { code: -32600, message: "Invalid request: id must be a string or a number" } };
  if (!isRequest) return undefined; // notifications/initialized, notifications/cancelled, …
  switch (message.method) {
    case "initialize": {
      const requested = message.params?.protocolVersion;
      return reply({
        protocolVersion: supportedVersions.includes(requested) ? requested : supportedVersions[0],
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: "panorama", title: "Panorama", version },
        instructions,
      });
    }
    case "ping":
      return reply({});
    case "tools/list":
      return reply({ tools: tools.map(({ name, title, description, inputSchema }) => ({ name, title, description, inputSchema, annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false } })) });
    case "tools/call": {
      const name = message.params?.name;
      if (typeof name !== "string") return fail(-32602, "Invalid params: name must be a tool name");
      const tool = tools.find((candidate) => candidate.name === name);
      if (!tool) return fail(-32602, `Unknown tool: ${name.slice(0, 100)}`);
      try {
        const result = await callTool(tool, message.params?.arguments ?? {}, api);
        if (result.error) return reply({ content: [{ type: "text", text: result.error }], isError: true });
        // The answer goes once, as JSON text. MCP 2025-06-18 also allows structuredContent, but without an outputSchema
        // it is optional, and clients that read it get the same object the text already holds: sending both doubled
        // every answer on the wire and, in clients that show both to the model, in its context. Text is what every
        // protocol version and client reads. Null fields are left out (never null array items, which keep positions).
        return reply({ content: [{ type: "text", text: JSON.stringify(result.answer, withoutNulls) }] });
      } catch (error) {
        // A TypeError or RangeError from the library explains a bad value; anything else could carry local file
        // paths, which must not reach the assistant: the details go to stderr only.
        if (error instanceof TypeError || error instanceof RangeError) return reply({ content: [{ type: "text", text: error.message }], isError: true });
        process.stderr.write(`panorama mcp: ${error instanceof Error ? error.stack : String(error)}\n`);
        return reply({ content: [{ type: "text", text: "Internal error in the Panorama server; the details are in its log." }], isError: true });
      }
    }
    default:
      return fail(-32601, `Method not found: ${message.method}`);
  }
}

/**
 * The modules the tools use. `eager` ones are loaded now (the tools read them directly); the rest load on first use.
 * The server loads countries, names and the catalog at start; a CLI lookup loads only what its command needs.
 */
export async function createToolApi(load, eager = ["countries", "names", "catalog"]) {
  const once = (loader) => { let pending; return () => (pending ??= loader()); };
  const direct = { countries: "src/global/countries.js", names: "src/global/country-names.js", catalog: "src/public.js" };
  const entries = await Promise.all(eager.map(async (key) => [key, await load(direct[key])]));
  return {
    ...Object.fromEntries(entries),
    // Places and rates load on first use: the server starts without them. Places load one country at a time.
    cityLoader: once(() => load("src/global/city-loader.js")),
    divisions: once(() => load("src/global/divisions.js")),
    ptax: once(() => load("src/economics/ptax.js")),
    trends: once(() => load("src/trends/index.js")),
    areaCodes: once(() => load("src/brazil/area-codes.js")),
    facts: once(() => load("src/global/facts.js")),
    conventions: once(() => load("src/global/conventions.js")),
    biomes: once(() => load("src/brazil/biomes.js")),
    europe: once(() => load("src/europe/index.js")),
  };
}

/** Runs the server on stdin and stdout until stdin closes. `load(path)` imports a module of the package. */
/** The longest message the server reads (4 MiB of text); real requests are a few hundred bytes. */
const maxMessageLength = 4 * 1024 * 1024;

/** The UTC offset ("UTC-03:00") and local time ("2026-12-30T14:05") of an IANA zone at the time of the call. */
function zoneNow(zone, now = new Date()) {
  try {
    const parts = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: zone, timeZoneName: "longOffset", hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" })
      .formatToParts(now).map((part) => [part.type, part.value]));
    const offset = parts.timeZoneName === "GMT" ? "UTC+00:00" : parts.timeZoneName.replace("GMT", "UTC");
    return { utcOffset: offset, localTime: `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}` };
  } catch { return {}; }
}

export async function runPublicMcp({ load, version, input = process.stdin, output = process.stdout }) {
  const api = await createToolApi(load);
  // A client that goes away closes the pipe: stop quietly instead of crashing on EPIPE.
  output.on("error", (error) => { if (error?.code === "EPIPE") process.exit(0); throw error; });
  // Messages end at "\n" only: readline also splits on U+2028 and U+2029, which JSON.stringify leaves unescaped.
  const lines = (async function* () {
    // Each chunk is searched once, and a line is capped: a client that never sends "\n" cannot make the server rescan
    // or hold an ever-growing buffer. An over-long line is answered as a parse error and dropped up to its "\n".
    let parts = []; let size = 0; let skipping = false;
    input.setEncoding("utf8");
    for await (const chunk of input) {
      let start = 0; let end;
      while ((end = chunk.indexOf("\n", start)) !== -1) {
        if (skipping) skipping = false;
        else { parts.push(chunk.slice(start, end)); yield parts.join("").replace(/\r$/, ""); }
        parts = []; size = 0; start = end + 1;
      }
      if (skipping || start === chunk.length) continue;
      parts.push(chunk.slice(start)); size += chunk.length - start;
      if (size > maxMessageLength) { parts = []; size = 0; skipping = true; yield "\u0000too long"; }
    }
    if (!skipping && parts.length) yield parts.join("").replace(/\r$/, "");
  })();
  // Settled requests leave the set, so a long session does not keep every answer in memory.
  const pending = new Set();
  for await (const line of lines) {
    if (!line.trim()) continue;
    let message;
    try {
      message = JSON.parse(line);
    } catch {
      output.write(`${JSON.stringify({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } })}\n`);
      continue;
    }
    // A batch (protocol 2025-03-26) gets one array of the responses, and nothing when it held only notifications.
    // An empty batch is one invalid request, answered with a single error object, not an array.
    const task = Array.isArray(message) && message.length
      ? Promise.all(message.map((item) => handleMcpMessage(item, api, version)))
        .then((responses) => { const answered = responses.filter(Boolean); if (answered.length) output.write(`${JSON.stringify(answered)}\n`); })
      : (Array.isArray(message) ? Promise.resolve({ jsonrpc: "2.0", id: null, error: { code: -32600, message: "Invalid request: empty batch" } }) : handleMcpMessage(message, api, version))
        .then((response) => { if (response) output.write(`${JSON.stringify(response)}\n`); });
    // An unexpected error answers that request instead of ending the session for every other one.
    const guarded = task.catch(() => {
      if (Array.isArray(message)) return;
      const id = message !== null && typeof message === "object" && (typeof message.id === "string" || typeof message.id === "number") ? message.id : null;
      output.write(`${JSON.stringify({ jsonrpc: "2.0", id, error: { code: -32603, message: "Internal error" } })}\n`);
    });
    pending.add(guarded);
    guarded.finally(() => pending.delete(guarded));
  }
  await Promise.all(pending);
  return 0;
}
