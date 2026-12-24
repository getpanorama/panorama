// SPDX-License-Identifier: Apache-2.0
// `panorama mcp`: a Model Context Protocol server over stdio, with no dependencies. AI assistants (Claude, ChatGPT,
// Cursor, …) call its tools to answer with Panorama's offline data, and every answer carries its source and license.
// Protocol: JSON-RPC 2.0, one message per line on stdin and stdout; logs go to stderr only.
import { createInterface } from "node:readline";

const supportedVersions = ["2025-06-18", "2025-03-26", "2024-11-05"];
const maxLimit = 200;

const instructions = `Panorama: offline reference data with sources. Use these tools for facts about countries and territories (ISO codes, capital, currencies, languages, calling codes, Brazilian area codes (DDD), time zones, postal code formats), their states and provinces (ISO 3166-2), populated places over 1,000 inhabitants, country, currency and language names in about 100 languages, Central Bank of Brazil PTAX exchange rates, and last week's trends: the most read Wikipedia articles by language and by country, and how much the news covered each country.
The data are dated snapshots, not live: each answer says when it was imported. Each answer includes "attribution": keep it when you publish the data.`;

const text = { type: "string" };
const languageProperty = { type: "string", description: "BCP 47 language tag for names, such as \"pt-BR\", \"es\", \"ja\" or \"zh-TW\"." };
const countryProperty = { type: "string", description: "ISO alpha-2 or alpha-3 code (\"BR\", \"BRA\"), ISO numeric code (\"076\") or an English or Portuguese name (\"Brazil\", \"Alemanha\")." };
const limitProperty = { type: "integer", minimum: 1, maximum: maxLimit, description: `Most results to return (default 20, at most ${maxLimit}).` };

/** Tool definitions; `run` receives the arguments and the loaded API, and returns `{ data, datasets }`. */
const tools = [
  {
    name: "get_country",
    title: "Country facts",
    description: "Facts about one country or territory: ISO codes, capital, area, continent, currencies, languages, calling codes, top-level domain, postal code format, time zones, neighbors and flag. Optionally the name in another language.",
    inputSchema: { type: "object", properties: { country: countryProperty, language: languageProperty }, required: ["country"] },
    async run({ country, language }, api) {
      const record = await findCountry(api, country);
      if (!record) return notFound(`No country or territory matches "${country}". Try search_countries.`);
      const localName = language ? await api.names.getCountryName(record.codes.iso2, language) : undefined;
      return { data: { ...record, ...(language ? { localName: localName ?? null, localNameLanguage: api.names.resolveCountryNameLocale(language) ?? null } : {}) }, datasets: ["global-countries"] };
    },
  },
  {
    name: "search_countries",
    title: "Search countries",
    description: "Finds countries and territories by part of their name, in English or Portuguese, ignoring case and accents. Returns codes and names.",
    inputSchema: { type: "object", properties: { query: { ...text, description: "Part of the name: \"guinea\", \"são tomé\"." }, limit: limitProperty }, required: ["query"] },
    async run({ query, limit }, api) {
      const results = api.countries.searchCountries(query).slice(0, clampLimit(limit)).map(summary);
      return { data: results, datasets: ["global-countries"] };
    },
  },
  {
    name: "list_countries",
    title: "List countries",
    description: "Lists countries and territories, optionally filtered by continent, currency, language or calling code, with names in a chosen language. Use it to answer questions such as \"which countries use the euro\" or \"which countries share +1\".",
    inputSchema: {
      type: "object",
      properties: {
        continent: { ...text, description: "Continent code: AF, AN, AS, EU, NA, OC or SA." },
        currency: { ...text, description: "ISO 4217 currency code, such as \"EUR\"." },
        language: { ...text, description: "Language code spoken in the country, such as \"pt\" or \"es\"." },
        callingCode: { ...text, description: "Calling code, such as \"+1\" or \"351\"." },
        namesLanguage: languageProperty,
      },
    },
    async run({ continent, currency, language, callingCode, namesLanguage }, api) {
      const digits = callingCode ? String(callingCode).replace(/\D/g, "") : "";
      const lang = language ? String(language).toLowerCase() : "";
      const list = api.countries.countries.filter((country) => (!continent || country.continent === String(continent).toUpperCase())
        && (!currency || country.currencies.some((entry) => entry.code === String(currency).toUpperCase()))
        && (!lang || country.languages.some((tag) => tag.toLowerCase() === lang || tag.toLowerCase().startsWith(`${lang}-`)))
        && (!digits || country.callingCodes.some((code) => code.replace(/\D/g, "") === digits)));
      const names = namesLanguage ? await api.names.loadCountryNames(namesLanguage) : undefined;
      return { data: { count: list.length, countries: list.map((country) => ({ ...summary(country), ...(names ? { localName: names[country.codes.iso2] ?? null } : {}) })) }, datasets: ["global-countries"] };
    },
  },
  {
    name: "translate_names",
    title: "Names in another language",
    description: "Names of countries (ISO alpha-2), currencies (ISO 4217) or languages (ISO 639) in about 100 languages, from Unicode CLDR. Leave codes out to get every name of that kind.",
    inputSchema: {
      type: "object",
      properties: { kind: { type: "string", enum: ["country", "currency", "language"] }, language: languageProperty, codes: { type: "array", items: text, description: "Codes to translate; all when omitted." } },
      required: ["kind", "language"],
    },
    async run({ kind, language, codes }, api) {
      const loaders = { country: api.names.loadCountryNames, currency: api.names.loadCurrencyNames, language: api.names.loadLanguageNames };
      const load = loaders[kind];
      if (!load) return notFound(`kind must be country, currency or language.`);
      const names = await load(language);
      if (!names) return notFound(`No names for the language "${language}". Supported: ${api.names.countryNameLocales.join(", ")}.`);
      const wanted = Array.isArray(codes) && codes.length ? codes.map(String) : Object.keys(names);
      const data = Object.fromEntries(wanted.map((code) => {
        const key = kind === "language" ? code.toLowerCase() : code.toUpperCase();
        return [code, names[key] ?? names[key.split("-")[0]] ?? null];
      }));
      return { data: { language: api.names.resolveCountryNameLocale(language), names: data }, datasets: ["global-countries"] };
    },
  },
  {
    name: "get_states",
    title: "States and provinces",
    description: "First-level divisions of a country (states, provinces, regions) with their ISO 3166-2 codes where known.",
    inputSchema: { type: "object", properties: { country: countryProperty }, required: ["country"] },
    async run({ country }, api) {
      const record = await findCountry(api, country);
      if (!record) return notFound(`No country or territory matches "${country}".`);
      const cities = await api.cities();
      const divisions = cities.getAdministrativeDivisions(record.codes.iso2).map((division) => ({ name: division.name, isoCode: division.isoCode ?? null, code: division.code }));
      return { data: { country: summary(record), count: divisions.length, divisions }, datasets: ["global-cities"] };
    },
  },
  {
    name: "get_area_codes",
    title: "Brazilian area codes (DDD)",
    description: "Brazilian area codes (DDD) from Anatel: the states one code covers (code), or the codes used in a state (state). Pair it with the calling code +55. A few codes cover two states (61: Goiás and the Federal District).",
    inputSchema: {
      type: "object",
      properties: {
        code: { ...text, description: "Area code, such as \"11\", \"(61)\" or \"+55 21\"." },
        state: { ...text, description: "Brazilian state: ISO 3166-2 code (\"BR-SP\") or abbreviation (\"SP\")." },
      },
    },
    async run({ code, state }, api) {
      const areaCodes = await api.areaCodes();
      if (code !== undefined) {
        const record = areaCodes.getAreaCode(String(code));
        if (!record) return notFound(`"${code}" is not a Brazilian area code. Codes run from 11 to 99.`);
        return { data: record, datasets: ["br-area-codes"] };
      }
      if (state === undefined) return notFound("Give a code or a state.");
      const rows = areaCodes.getAreaCodesByState(String(state));
      if (!rows.length) return notFound(`No Brazilian state matches "${state}". Use an abbreviation such as "SP" or an ISO code such as "BR-SP".`);
      return { data: { state: String(state).toUpperCase(), areaCodes: rows }, datasets: ["br-area-codes"] };
    },
  },
  {
    name: "find_places",
    title: "Cities and places",
    description: "Populated places of one country (over 1,000 inhabitants, plus division seats), largest first. Filter by part of the name, by state (ISO 3166-2 code or name) or by minimum population.",
    inputSchema: {
      type: "object",
      properties: {
        country: countryProperty,
        name: { ...text, description: "Part of the place name, ignoring case and accents." },
        state: { ...text, description: "State or province: ISO 3166-2 code (\"BR-SP\") or name." },
        minPopulation: { type: "integer", minimum: 0 },
        limit: limitProperty,
      },
      required: ["country"],
    },
    async run({ country, name, state, minPopulation, limit }, api) {
      const record = await findCountry(api, country);
      if (!record) return notFound(`No country or territory matches "${country}".`);
      const cities = await api.cities();
      let division;
      if (state) {
        const wanted = normalize(state);
        division = cities.getAdministrativeDivisions(record.codes.iso2).find((item) => normalize(item.isoCode ?? "") === wanted || normalize(item.name) === wanted || normalize(item.code) === wanted);
        if (!division) return notFound(`No state or province of ${record.name} matches "${state}". Try get_states.`);
      }
      const query = name ? normalize(name) : "";
      const places = cities.getCitiesByCountry(record.codes.iso2)
        .filter((place) => place.featureCode !== "PPLX"
          && (!division || place.administrativeCodes.level1 === division.admin1Code)
          && (!query || normalize(place.name).includes(query))
          && (minPopulation === undefined || (place.population ?? 0) >= minPopulation))
        .sort((a, b) => (b.population ?? 0) - (a.population ?? 0));
      const shown = places.slice(0, clampLimit(limit)).map((place) => ({
        name: place.name, state: cities.getCityAdministrativeDivision(place)?.name ?? null, municipality: place.administrativeLevel2Name ?? null,
        population: place.population, latitude: place.latitude, longitude: place.longitude, timezone: place.timezone,
      }));
      return { data: { country: summary(record), total: places.length, places: shown }, datasets: ["global-cities"] };
    },
  },
  {
    name: "get_exchange_rates",
    title: "PTAX exchange rates",
    description: "Central Bank of Brazil PTAX closing rates in Brazilian reais (BRL) for 10 currencies: the latest closing, or the daily history over the last year between two dates.",
    inputSchema: {
      type: "object",
      properties: {
        currency: { ...text, description: "ISO 4217 code: USD, EUR, GBP, JPY, CHF, CAD, AUD, DKK, NOK or SEK. All when omitted (latest only)." },
        from: { ...text, description: "First day of the history, YYYY-MM-DD." },
        to: { ...text, description: "Last day of the history, YYYY-MM-DD." },
      },
    },
    async run({ currency, from, to }, api) {
      const ptax = await api.ptax();
      if (currency && (from || to)) {
        const history = ptax.getCurrencyQuoteHistory(String(currency).toUpperCase(), { from, to });
        return { data: { currency: String(currency).toUpperCase(), count: history.length, quotes: history }, datasets: ["bcb-ptax"] };
      }
      return { data: ptax.getCurrencyQuotes(currency ? String(currency).toUpperCase() : undefined), datasets: ["bcb-ptax"] };
    },
  },
  {
    name: "get_trends",
    title: "Weekly trends",
    description: "What people read and what the news covered last week (a weekly snapshot; the answer gives the week). Wikipedia: the most read articles in a language edition (language) or among readers in a country (country). News: how much the news covered each country (GDELT events, articles and average tone, -10 negative to +10 positive), most covered first, or for one country. Rows carry the four previous weeks (weeklyViews, weeklyArticles) and baselineRatio: this week divided by the average of the four before (3 means three times the usual; null when there is nothing to compare with, as in country reading lists). Use sort \"baselineRatio\" to find what stands out rather than what is always big. Combine with the other tools, for example to compare what a country read with how much it was in the news.",
    inputSchema: {
      type: "object",
      properties: {
        source: { type: "string", enum: ["wikipedia", "news"], description: "wikipedia: most read articles; news: news attention by country." },
        language: { ...text, description: "For wikipedia: language edition, such as \"pt\", \"en\" or \"ja\"." },
        country: { ...countryProperty, description: `${countryProperty.description} For wikipedia: what readers in that country read. For news: that country only.` },
        sort: { type: "string", enum: ["views", "baselineRatio"], description: "views (default): most read or most covered first. baselineRatio: most above its usual level first; rows without a baseline go last." },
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
      let record;
      if (country) {
        record = await findCountry(api, country);
        if (!record) return notFound(`No country or territory matches "${country}".`);
      }
      if (source === "news") {
        const rows = record ? trends.getNewsAttention(record.codes.iso2) : order(trends.getNewsAttention()).slice(0, max);
        return { data: { week, countries: rows.map((row) => ({ ...row, countryName: api.countries.getCountry(row.countryCode)?.name ?? null })) }, datasets: ["weekly-trends"] };
      }
      if (source !== "wikipedia") return notFound("source must be wikipedia or news.");
      if (record) {
        const rows = trends.getCountryWikipediaTrends(record.codes.iso2);
        if (!rows.length) return notFound(`Wikimedia publishes no reading list for ${record.name} (too few readers to share it safely). Try a language edition instead.`);
        return { data: { week, country: summary(record), articles: order(rows).slice(0, max) }, datasets: ["weekly-trends"] };
      }
      if (!language) return notFound(`Give a language (${trends.wikipediaTrendLanguages.join(", ")}) or a country.`);
      const rows = trends.getWikipediaTrends(language);
      if (!rows.length) return notFound(`No weekly list for the "${language}" Wikipedia. Editions: ${trends.wikipediaTrendLanguages.join(", ")}.`);
      return { data: { week, language: rows[0].language, articles: order(rows).slice(0, max) }, datasets: ["weekly-trends"] };
    },
  },
  {
    name: "list_sources",
    title: "Datasets and sources",
    description: "The datasets behind these tools: what they hold, their sources, licenses, versions, import dates and known limitations.",
    inputSchema: { type: "object", properties: {} },
    async run(_, api) {
      return { data: api.catalog.listDatasets().map((dataset) => api.catalog.getDataset(dataset.id)).map((dataset) => ({
        id: dataset.id, name: dataset.name, version: dataset.version, importedAt: dataset.importedAt, counts: dataset.counts,
        sources: dataset.sources.map((source) => ({ name: source.name, license: source.license, url: source.url, attribution: source.attribution ?? null })),
        limitations: dataset.limitations,
      })), datasets: [] };
    },
  },
];

function normalize(value) {
  return String(value).normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase();
}
function clampLimit(limit) {
  return Number.isInteger(limit) ? Math.min(Math.max(limit, 1), maxLimit) : 20;
}
function summary(country) {
  return { code: country.codes.iso2, iso3: country.codes.iso3, name: country.name, portugueseName: country.names.cldrPortuguese ?? null, flag: country.flagEmoji ?? null };
}
function notFound(message) {
  return { error: message };
}
async function findCountry(api, value) {
  const query = String(value ?? "").trim();
  if (!query) return undefined;
  return api.countries.getCountry(query) ?? api.countries.searchCountries(query)[0];
}
function attributionFor(api, ids) {
  return ids.map((id) => api.catalog.getDataset(id)).filter(Boolean).map((dataset) => ({
    dataset: dataset.id, version: dataset.version, importedAt: dataset.importedAt,
    credits: dataset.sources.map((source) => source.attribution ?? `${source.name} (${source.license})`),
  }));
}

/**
 * Handles one parsed JSON-RPC message and returns the response object, or `undefined` for a notification.
 * Exported for tests; `api` holds the loaded modules (see runPublicMcp).
 */
export async function handleMcpMessage(message, api, version) {
  const isRequest = message && Object.hasOwn(message, "id") && message.id !== null;
  const reply = (result) => ({ jsonrpc: "2.0", id: message.id, result });
  const fail = (code, text) => ({ jsonrpc: "2.0", id: message?.id ?? null, error: { code, message: text } });
  if (!message || message.jsonrpc !== "2.0" || typeof message.method !== "string") return fail(-32600, "Invalid request");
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
      return reply({ tools: tools.map(({ name, title, description, inputSchema }) => ({ name, title, description, inputSchema, annotations: { readOnlyHint: true, openWorldHint: false } })) });
    case "tools/call": {
      const tool = tools.find((candidate) => candidate.name === message.params?.name);
      if (!tool) return fail(-32602, `Unknown tool: ${message.params?.name}`);
      const args = message.params?.arguments ?? {};
      for (const field of tool.inputSchema.required ?? []) {
        if (args[field] === undefined || args[field] === "") return reply({ content: [{ type: "text", text: `Missing argument: ${field}` }], isError: true });
      }
      try {
        const result = await tool.run(args, api);
        if (result.error) return reply({ content: [{ type: "text", text: result.error }], isError: true });
        const structured = { data: result.data, attribution: attributionFor(api, result.datasets) };
        return reply({ content: [{ type: "text", text: JSON.stringify(structured) }], structuredContent: structured });
      } catch (error) {
        return reply({ content: [{ type: "text", text: error instanceof Error ? error.message : String(error) }], isError: true });
      }
    }
    default:
      return fail(-32601, `Method not found: ${message.method}`);
  }
}

/** Runs the server on stdin and stdout until stdin closes. `load(path)` imports a module of the package. */
export async function runPublicMcp({ load, version, input = process.stdin, output = process.stdout }) {
  const once = (loader) => { let pending; return () => (pending ??= loader()); };
  const api = {
    countries: await load("src/global/countries.js"),
    names: await load("src/global/country-names.js"),
    catalog: await load("src/public.js"),
    // Places and rates load on first use: the server starts without them.
    cities: once(() => load("src/global/cities.js")),
    ptax: once(() => load("src/economics/ptax.js")),
    trends: once(() => load("src/trends/index.js")),
    areaCodes: once(() => load("src/brazil/area-codes.js")),
  };
  const lines = createInterface({ input, crlfDelay: Infinity });
  const pending = [];
  for await (const line of lines) {
    if (!line.trim()) continue;
    let message;
    try {
      message = JSON.parse(line);
    } catch {
      output.write(`${JSON.stringify({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } })}\n`);
      continue;
    }
    const task = handleMcpMessage(message, api, version).then((response) => { if (response) output.write(`${JSON.stringify(response)}\n`); });
    pending.push(task);
  }
  await Promise.all(pending);
  return 0;
}
