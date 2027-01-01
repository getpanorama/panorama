// SPDX-License-Identifier: Apache-2.0
// `panorama mcp`, driven as an AI client would: JSON-RPC messages on stdin, one response per request on stdout.
import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const cli = resolve(root, "dist-public/panorama.mjs");

/** Sends the messages, closes stdin and returns the responses by id, plus whatever reached stderr. */
function session(messages) {
  return new Promise((done, reject) => {
    const child = spawn(process.execPath, [cli, "mcp"], { timeout: 600_000, killSignal: "SIGKILL", cwd: root, stdio: ["pipe", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk) => { stdout += chunk; });
    child.stderr.on("data", (chunk) => { stderr += chunk; });
    child.on("error", reject);
    child.on("close", (status) => {
      const lines = stdout.split("\n").filter(Boolean);
      const responses = lines.map((line) => JSON.parse(line));
      done({ status, stderr, lines, byId: new Map(responses.map((response) => [response.id, response])) });
    });
    child.stdin.end(messages.map((message) => (typeof message === "string" ? message : JSON.stringify(message))).join("\n") + "\n");
  });
}
// PTAX history is a rolling year refreshed every week: take a range from the data, never a fixed month.
const { getCurrencyQuoteHistory } = await import(resolve(root, "dist-public/src/economics/ptax.js"));
const usdHistory = getCurrencyQuoteHistory("USD");
const [rangeFrom, rangeTo] = [usdHistory.at(-30).referenceDate, usdHistory.at(-10).referenceDate];
/** The answer of a tool call: JSON in the text content, the only copy on the wire (no structuredContent). */
const answer = (response) => JSON.parse(response.result.content[0].text);
const call = (id, name, args) => ({ jsonrpc: "2.0", id, method: "tools/call", params: { name, arguments: args } });
const initialize = { jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "test", version: "0" } } };

test("the MCP server negotiates the protocol and lists read-only tools with input schemas", async () => {
  const { status, byId, lines } = await session([initialize, { jsonrpc: "2.0", method: "notifications/initialized" }, { jsonrpc: "2.0", id: 2, method: "tools/list" }, { jsonrpc: "2.0", id: 3, method: "ping" }]);
  assert.equal(status, 0);
  assert.equal(lines.length, 3, "a notification gets no response");
  const init = byId.get(1).result;
  assert.equal(init.protocolVersion, "2025-06-18");
  assert.equal(init.serverInfo.name, "panorama");
  assert.ok(init.capabilities.tools);
  const tools = byId.get(2).result.tools;
  assert.deepEqual(tools.map((tool) => tool.name).sort(), ["find_places", "get_area_codes", "get_country", "get_exchange_rates", "get_region_population", "get_states", "get_trends", "list_countries", "list_sources", "search_countries", "translate_names"]);
  for (const tool of tools) {
    assert.equal(tool.inputSchema.type, "object", tool.name);
    assert.equal(tool.annotations.readOnlyHint, true, tool.name);
    assert.equal(tool.annotations.idempotentHint, true, tool.name);
    assert.equal(tool.annotations.openWorldHint, false, tool.name);
    assert.ok(tool.description.length > 30, tool.name);
  }
  assert.deepEqual(byId.get(3).result, {});
});

test("the tool list and instructions stay within their byte budgets", async () => {
  // Every client puts both into the model's context in every conversation: about 8 KB and 0.5 KB today (12.2 KB and
  // 1 KB before they were tightened). Long caveats belong in the answers' notes, not in the descriptions.
  const { byId } = await session([initialize, { jsonrpc: "2.0", id: 2, method: "tools/list" }]);
  const toolsBytes = Buffer.byteLength(JSON.stringify(byId.get(2).result));
  const instructionsBytes = Buffer.byteLength(byId.get(1).result.instructions);
  assert.ok(toolsBytes <= 8800, `tools/list is ${toolsBytes} bytes`);
  assert.ok(instructionsBytes <= 600, `instructions are ${instructionsBytes} bytes`);
});

test("an unknown protocol version gets the newest supported one", async () => {
  const { byId } = await session([{ ...initialize, params: { ...initialize.params, protocolVersion: "1999-01-01" } }, { ...initialize, id: 2, params: { ...initialize.params, protocolVersion: "2025-11-25" } }]);
  assert.equal(byId.get(1).result.protocolVersion, "2025-11-25");
  assert.equal(byId.get(2).result.protocolVersion, "2025-11-25");
});

test("audit 7: a client response is not answered, an empty batch gets one error, and cut lists say so", async () => {
  const { lines, byId } = await session([initialize,
    { jsonrpc: "2.0", id: 21, result: {} },
    [],
    call(3, "list_countries", { language: "es" }),
    call(4, "find_places", { country: "BR", state: "MG", limit: 5 }),
    call(5, "find_places", { country: "BR", name: "Rio", limit: 2 }),
    call(6, "get_region_population", { country: "DE" }),
  ]);
  assert.ok(!lines.some((line) => line.includes('"id":21')), "a response from the client gets no reply");
  const empty = lines.map((line) => JSON.parse(line)).find((message) => !Array.isArray(message) && message.id === null);
  assert.equal(empty?.error.code, -32600);
  const result = (id) => answer(byId.get(id)).data;
  assert.match(result(3).note, /not only official/);
  assert.ok(result(3).countries.some((country) => country.code === "BR"));
  assert.equal(result(4).places.length, 5);
  assert.match(result(4).note, /Showing 5 of \d+ places/);
  assert.match(result(5).note, /these names contain it/);
  assert.equal(result(5).places[0].name, "Rio de Janeiro");
  assert.match(result(6).note, /Showing the 20 most populous of \d+ regions/);
});

test("a year of PTAX history stays small for an agent's context", async () => {
  const { byId } = await session([initialize, call(2, "get_exchange_rates", { currency: "USD", from: "1990-01-01", to: "2100-12-31" })]);
  const result = byId.get(2).result;
  assert.notEqual(result.isError, true, JSON.stringify(result).slice(0, 300));
  assert.ok(answer(byId.get(2)).data.count > 200, "a year of business days");
  // Full records were about 45 KB; date, buy and sell per day are about 17 KB.
  assert.ok(result.content[0].text.length < 25_000, `${result.content[0].text.length} characters`);
});

test("MCP tools answer with Panorama data and the attribution to keep", async () => {
  const { byId, stderr } = await session([initialize,
    call(2, "get_country", { country: "Etiópia", language: "ja" }),
    call(3, "find_places", { country: "BR", state: "BR-SP", minPopulation: 1000000 }),
    call(4, "list_countries", { currency: "EUR", namesLanguage: "pt-BR" }),
    call(5, "translate_names", { kind: "currency", language: "ja", codes: ["BRL"] }),
    call(6, "get_states", { country: "MX" }),
    call(7, "get_exchange_rates", { currency: "USD", from: rangeFrom, to: rangeTo }),
    call(8, "list_countries", { callingCode: "+1" }),
    call(9, "list_sources", {}),
    call(10, "search_countries", { query: "guine", limit: 2 }),
    call(11, "translate_names", { kind: "language", language: "es", codes: ["pt-BR", "ja"] }),
    call(12, "get_trends", { source: "wikipedia", language: "pt-BR", limit: 5 }),
    call(13, "get_trends", { source: "news", limit: 3 }),
    call(14, "get_trends", { source: "wikipedia", country: "Brasil" }),
    call(15, "get_trends", { source: "news", sort: "baselineRatio", limit: 5 }),
    call(16, "get_area_codes", { code: "(61)" }),
    call(17, "get_area_codes", { state: "sp" }),
    call(18, "get_region_population", { region: "PT11A" }),
    call(19, "get_region_population", { country: "EL", limit: 3 }),
    call(20, "get_area_codes", { code: null, state: "SP" }),
    call(21, "search_countries", { query: 5 }),
    call(22, "get_country", { country: "Holanda" }),
    call(23, "get_region_population", { region: "PT" }),
    call(24, "get_exchange_rates", { currency: "dólar", from: "2026-06-30", to: "2026-01-01" }),
    call(25, "list_countries", { currency: "  " }),
    call(26, "get_country", { country: "Czech Republic" }),
    call(27, "translate_names", { kind: "language", language: "es", codes: ["pt_BR"] }),
    call(28, "get_area_codes", { state: "campinas" }),
    call(29, "find_places", { country: "IT", name: "Roma", limit: 1 }),
    call(30, "find_places", { country: "US", name: "New York", limit: 1 }),
    call(31, "list_countries", { landlocked: true, continent: "SA" }),
    call(32, "list_countries", { drivingSide: "left", codes: ["GB", "BR", "JP"] }),
  ]);
  assert.equal(stderr, "");
  const data = (id) => {
    const result = byId.get(id).result;
    assert.notEqual(result.isError, true, `${id}: ${JSON.stringify(result)}`);
    assert.equal(result.structuredContent, undefined, "the answer goes once, as text");
    return answer(byId.get(id));
  };
  const ethiopia = data(2);
  assert.equal(ethiopia.data.codes.iso2, "ET");
  assert.equal(ethiopia.data.localName, "エチオピア");
  assert.match(ethiopia.attribution[0].cite, /GeoNames.*CC BY 4\.0/);
  assert.deepEqual(Object.keys(ethiopia.attribution[0]), ["dataset", "version", "importedAt", "cite"], "attribution is compact");
  assert.ok(ethiopia.data.neighbours.every((neighbour) => /^[A-Z]{2}$/.test(neighbour.code) && neighbour.name), "neighbours carry a code and a name");
  assert.equal(ethiopia.data.neighbourIds, undefined);
  assert.ok(ethiopia.data.facts.population.value > 50_000_000 && ethiopia.data.facts.population.year, "population with its year");
  const saoPaulo = data(3);
  assert.equal(saoPaulo.data.places[0].name, "São Paulo");
  assert.equal(saoPaulo.data.state, "São Paulo", "a state filter states the state once");
  assert.ok(saoPaulo.data.places.every((place) => place.population >= 1000000 && place.state === undefined && place.timezone === "America/Sao_Paulo"));
  assert.ok(!JSON.stringify(saoPaulo).includes("null"), "null fields are left out");
  assert.equal(saoPaulo.attribution[0].dataset, "global-cities");
  const euro = data(4);
  assert.ok(euro.data.count >= 20 && euro.data.countries.some((country) => country.code === "DE" && country.portugueseName === "Alemanha" && country.localName === undefined && country.capital === "Berlim"), "localName equal to portugueseName is left out");
  assert.equal(data(5).data.names.BRL, "ブラジル レアル");
  const mexico = data(6);
  assert.ok(mexico.data.count >= 30 && mexico.data.divisions.some((division) => division.isoCode === "MX-JAL"));
  const range = data(7);
  assert.equal(range.data.count, 21);
  assert.ok(range.data.quotes.every((quote) => quote.referenceDate >= rangeFrom && quote.referenceDate <= rangeTo));
  // Each day carries only what changes; the currency, quote currency and bulletin go once.
  assert.ok(range.data.quotes.every((quote) => JSON.stringify(Object.keys(quote)) === JSON.stringify(["referenceDate", "rateBuy", "rateSell"]) && quote.rateSell > 0));
  assert.equal(range.data.currency, "USD");
  assert.equal(range.data.bulletinType, "Fechamento");
  const plusOne = data(8).data.countries.map((country) => country.code);
  assert.ok(["CA", "US", "JM", "DO"].every((code) => plusOne.includes(code)), "+1 includes codes such as +1-876 (Jamaica)");
  assert.ok(data(9).data.length >= 4 && data(9).data.every((dataset) => dataset.sources.length && dataset.version && dataset.cite));
  assert.equal(data(10).data.length, 2);
  assert.deepEqual(data(11).data.names, { "pt-BR": "portugués", ja: "japonés" });
  const portuguese = data(12);
  assert.equal(portuguese.data.language, "pt");
  assert.equal(portuguese.data.articles.length, 5);
  assert.match(portuguese.data.week.from, /^\d{4}-\d{2}-\d{2}$/);
  assert.ok(portuguese.attribution[0].cite.includes("https://www.gdeltproject.org/"), "the GDELT citation travels with every trends answer");
  assert.equal(portuguese.data.project, "pt.wikipedia", "what every row shares is stated once");
  assert.ok(portuguese.data.articles.every((row) => !("id" in row) && !("scope" in row) && !("language" in row) && !("project" in row) && !("countryId" in row)));
  const news = data(13);
  assert.equal(news.data.countries.length, 3);
  assert.ok(news.data.countries[0].articles >= news.data.countries[1].articles && news.data.countries[0].countryName);
  assert.ok(news.data.countries.every((row) => !("countryId" in row)));
  assert.ok(data(14).data.articles.length > 0, "Brazil has a reading list");
  assert.match(data(14).note, /no weeklyViews or baselineRatio/, "caveats travel in the answer, not in the tool description");
  assert.match(portuguese.note, /weekly total/);
  const rising = data(15).data.countries.map((row) => row.baselineRatio);
  assert.deepEqual(rising, [...rising].sort((a, b) => (b ?? -1) - (a ?? -1)), "sort baselineRatio puts what stands out first");
  assert.deepEqual(data(16).data.states.map((state) => state.isoCode), ["BR-DF", "BR-GO"], "61 covers Goiás and the Federal District");
  assert.ok(data(16).attribution[0].cite.includes("Anatel"));
  assert.ok(!JSON.stringify(data(16).data).includes("countryId") && !JSON.stringify(data(16).data).includes("divisionCode"), "no UUIDs, no GeoNames code next to an ISO code");
  assert.deepEqual(data(17).data.areaCodes.map((row) => row.areaCode), ["11", "12", "13", "14", "15", "16", "17", "18", "19"]);
  // A city gives its state's codes, never one code as the city's; the largest town of the name wins and the others are named.
  assert.equal(data(28).data.state, "SP");
  assert.equal(data(28).data.areaCodes.length, 9);
  assert.match(data(28).data.note, /Campinas is in São Paulo .*Santa Catarina.*per state, not per city/);
  // A capital by its name in another language reads as GeoNames' English name, and says so.
  assert.equal(data(29).data.places[0].name, "Rome");
  assert.match(answer(byId.get(29)).note, /Read "Roma" as "Rome"/);
  // "New York" is GeoNames' "New York City": an exact match, so no "contains it" warning.
  assert.equal(data(30).data.places[0].name, "New York City");
  assert.doesNotMatch(answer(byId.get(30)).note ?? "", /No place is named exactly/);
  assert.deepEqual(data(31).data.countries.map((row) => row.code), ["BO", "PY"], "South America's landlocked countries");
  assert.deepEqual(data(32).data.countries.map((row) => row.code).sort(), ["GB", "JP"], "left-hand traffic");
  assert.ok(portuguese.data.articles.some((row) => row.weeklyViews?.length === 5), "language lists carry five weeks of views");
  assert.equal(data(18).data.regions[0].regionCode, "PT11A");
  assert.ok(data(18).attribution[0].cite.includes("Eurostat") && data(18).attribution[0].cite.includes("not responsible"));
  const greece = data(19).data;
  assert.ok(greece.total > 3 && greece.regions.length === 3 && greece.regions.every((row) => row.countryCode === "GR"));
  assert.ok(greece.regions[0].population >= greece.regions[1].population, "largest first");
  assert.equal(data(20).data.state, "SP", "a null argument counts as not given");
  assert.ok(!byId.get(21).result.isError, "a number in a text field is read as text");
  assert.equal(data(22).data.codes.iso2, "NL");
  assert.ok(data(23).data.regions.length > 0 && data(23).data.regions.every((row) => row.countryCode === "PT"), "a country code is a country, not a name search");
  assert.match(byId.get(24).result.content[0].text, /after "to"/);
  assert.match(byId.get(25).result.content[0].text, /currency is empty/);
  assert.equal(data(26).data.codes.iso2, "CZ");
  assert.equal(data(27).data.names.pt_BR, "portugués");
});

test("MCP errors are reported to the model, not thrown", async () => {
  const { status, byId } = await session([initialize, "not json",
    call(2, "get_country", { country: "Atlantis" }),
    call(3, "get_country", {}),
    call(4, "no_such_tool", {}),
    { jsonrpc: "2.0", id: 5, method: "resources/list" },
    call(6, "find_places", { country: "BR", state: "Narnia" }),
    call(7, "translate_names", { kind: "country", language: "tlh" }),
    call(8, "get_country", { country: "UK" }),
    call(9, "get_country", { country: "EL" }),
    call(10, "get_country", { country: "Congo" }),
    call(11, "translate_names", { kind: "toString", language: "pt" }),
    call(12, "find_places", { country: "US", minPopulation: "abc" }),
    call(13, "get_exchange_rates", { from: rangeFrom }),
    call(14, "get_exchange_rates", { currency: "ARS" }),
    call(15, "get_area_codes", { areaCode: "11" }),
    call(16, "find_places", { country: "BR", state: "SP", limit: 1 }),
    call(17, "get_area_codes", { code: "+55" }),
  ]);
  assert.equal(status, 0);
  assert.equal(byId.get(null).error.code, -32700);
  for (const id of [2, 3, 6, 7, 9, 10, 11, 12, 13, 14, 15, 17]) assert.equal(byId.get(id).result.isError, true, String(id));
  assert.equal(answer(byId.get(8)).data.codes.iso2, "GB", "UK is the United Kingdom, not a name search");
  assert.match(byId.get(9).result.content[0].text, /not an ISO 3166 country code/);
  assert.match(byId.get(10).result.content[0].text, /CD .*CG|CG .*CD/, "an ambiguous name lists the candidates");
  assert.match(byId.get(12).result.content[0].text, /minPopulation must be an integer/);
  assert.match(byId.get(15).result.content[0].text, /Unknown argument "areaCode".*code, state/);
  assert.equal(answer(byId.get(16)).data.places[0].name, "São Paulo", "a bare state suffix works");
  assert.match(byId.get(3).result.content[0].text, /Missing argument: country/);
  assert.equal(byId.get(4).error.code, -32602);
  assert.equal(byId.get(5).error.code, -32601);
});

test("MCP refuses malformed dates, says when a range is clipped, and flags names that match only in part", async () => {
  const text = (response) => response.result.content[0].text;
  const data = (response) => JSON.parse(text(response)).data;
  const { status, byId } = await session([initialize,
    call(2, "get_exchange_rates", { currency: "USD", from: "2026-13-45", to: "2026-14-01" }),
    call(3, "get_exchange_rates", { currency: "USD", from: "12/25/2025", to: rangeTo }),
    call(4, "get_exchange_rates", { currency: "USD", from: "2000-01-01", to: rangeTo }),
    call(5, "get_exchange_rates", { currency: "USD", from: "2000-01-01", to: "2000-02-01" }),
    call(6, "find_places", { country: "IT", name: "Firenze", limit: 1 }),
    call(7, "find_places", { country: "IT", name: "Rome", limit: 1 }),
    call(8, "list_countries", { callingCode: "+" }),
    call(9, "get_region_population", { region: "Berlin", country: "Germany" }),
  ]);
  assert.equal(status, 0);
  for (const id of [2, 3]) {
    assert.equal(byId.get(id).result.isError, true);
    assert.match(text(byId.get(id)), /YYYY-MM-DD/);
    assert.doesNotMatch(text(byId.get(id)), /Invalid time value|swap/);
  }
  assert.match(data(byId.get(4)).note, /Only .* is covered/);
  assert.equal(data(byId.get(4)).coverage.from, usdHistory[0].referenceDate);
  assert.match(text(byId.get(5)), /outside the history/);
  assert.doesNotMatch(text(byId.get(5)), /weekends/);
  assert.match(data(byId.get(6)).note, /English names/);
  assert.doesNotMatch(data(byId.get(7)).note ?? "", /English names/);
  assert.equal(byId.get(8).result.isError, true);
  assert.equal(data(byId.get(9)).regions[0].regionCode, "DE300");
});

test("MCP refuses a null id, answers a batch, and refuses unknown languages and arguments it would ignore", async () => {
  const call = (id, name, args) => ({ jsonrpc: "2.0", id, method: "tools/call", params: { name, arguments: args } });
  const { status, lines, byId } = await session([
    { jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-03-26", capabilities: {}, clientInfo: { name: "test", version: "0" } } },
    { jsonrpc: "2.0", id: null, method: "ping" },
    [{ jsonrpc: "2.0", id: 2, method: "ping" }, { jsonrpc: "2.0", method: "notifications/initialized" }],
    call(3, "get_country", { country: "BR", language: "xx" }),
    call(4, "list_countries", { currency: "EUR", namesLanguage: "xx" }),
    call(5, "get_trends", { source: "news", language: "pt" }),
    call(6, "get_area_codes", { code: "11", state: "RJ" }),
    call(7, "translate_names", { kind: "country", language: "pt", codes: Array.from({ length: 301 }, (_, index) => `C${index}`) }),
  ]);
  assert.equal(status, 0);
  assert.equal(byId.get(null).error.code, -32600, "a request id must not be null");
  const batch = lines.map((line) => JSON.parse(line)).find(Array.isArray);
  assert.deepEqual(batch.map((response) => response.id), [2], "one response per request in the batch, none for the notification");
  for (const id of [3, 4, 5, 6, 7]) assert.equal(byId.get(id).result.isError, true, `call ${id}`);
});

test("a malformed tool name gets an error and the session goes on", async () => {
  const { status, byId } = await session([initialize, { jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: { toString: 1 } } }, { jsonrpc: "2.0", id: 3, method: "ping" }]);
  assert.equal(status, 0);
  assert.equal(byId.get(2).error.code, -32602);
  assert.deepEqual(byId.get(3).result, {});
});

test("find_places takes a state by its GeoNames code without the country, as the library does", async () => {
  const { byId } = await session([initialize, call(2, "find_places", { country: "BR", state: "27", limit: 1 }), call(3, "find_places", { country: "BR", state: "SP", limit: 1 })]);
  assert.notEqual(byId.get(2).result.isError, true, byId.get(2).result.content?.[0]?.text);
  assert.deepEqual(byId.get(2).result.content, byId.get(3).result.content);
});

test("the MCP server exits quietly when the client stops reading", async () => {
  const child = spawn(process.execPath, [cli, "mcp"], { timeout: 600_000, killSignal: "SIGKILL", cwd: root, stdio: ["pipe", "pipe", "pipe"] });
  let stderr = "";
  child.stderr.on("data", (chunk) => { stderr += chunk; });
  child.stdout.once("data", () => child.stdout.destroy());
  const request = (id) => JSON.stringify({ jsonrpc: "2.0", id, method: "tools/call", params: { name: "list_countries", arguments: {} } });
  child.stdin.end(`${Array.from({ length: 300 }, (_, index) => request(index)).join("\n")}\n`);
  const [status] = await once(child, "close");
  assert.equal(status, 0, stderr);
  assert.doesNotMatch(stderr, /EPIPE/);
});

test("the MCP server splits messages on newlines only, reads a state code as the library does and refuses object ids", async () => {
  const raw = JSON.stringify(call(2, "search_countries", { query: "Brazil\u2028" }));
  const { byId, lines } = await session([initialize, raw, call(3, "find_places", { country: "JP", state: "13", limit: 1 }),
    call(4, "find_places", { country: "BR", state: "Minas", limit: 1 }), { jsonrpc: "2.0", id: { x: 1 }, method: "ping" }]);
  assert.equal(answer(byId.get(2)).data[0].code, "BR", "U+2028 inside a string is not a line break");
  assert.equal(answer(byId.get(3)).data.state, "Tokyo");
  assert.equal(answer(byId.get(4)).data.state, "Minas Gerais");
  assert.ok(lines.some((line) => line.includes("id must be a string or a number")));
});

test("common answers stay within a size budget, and the answer goes once", async () => {
  // Bytes on the wire per response line; before the compaction they were 7, 56, 14, 24, 60 and 38 KB.
  const budgets = [
    ["get_country", { country: "BR" }, 3_500],
    ["list_countries", {}, 9_000],
    ["get_trends", { source: "wikipedia", language: "pt", limit: 20 }, 6_000],
    ["find_places", { country: "BR", limit: 50 }, 12_000],
    ["get_states", { country: "RU" }, 20_000],
    ["list_sources", {}, 8_000],
  ];
  const { byId, lines } = await session([initialize, ...budgets.map(([name, args], index) => call(index + 2, name, args))]);
  budgets.forEach(([name, args, budget], index) => {
    const line = lines.find((item) => JSON.parse(item).id === index + 2);
    assert.ok(Buffer.byteLength(line) < budget, `${name} ${JSON.stringify(args)}: ${Buffer.byteLength(line)} bytes, budget ${budget}`);
    assert.equal(byId.get(index + 2).result.structuredContent, undefined, name);
  });
});

test("paging, filters and notes that save an agent a call", async () => {
  const { byId } = await session([initialize,
    call(2, "list_countries", {}),
    call(3, "list_countries", { offset: 240 }),
    call(4, "list_countries", { codes: ["AR", "PRY", "UY"], namesLanguage: "pt-BR" }),
    call(5, "list_countries", { continent: "América do Sul" }),
    call(6, "list_countries", { continent: "Europa", limit: 3 }),
    call(7, "list_countries", { codes: ["AR", "XX"] }),
    call(8, "get_area_codes", { state: "São Paulo" }),
    call(9, "get_area_codes", { state: "distrito federal" }),
    call(10, "get_area_codes", {}),
    call(11, "get_country", { country: "Inglaterra" }),
    call(12, "get_country", { country: "Georgia" }),
    call(13, "get_region_population", { region: "Lisbon" }),
    call(14, "list_sources", { dataset: "bcb-ptax" }),
    call(15, "list_sources", { dataset: "nope" }),
    call(16, "get_states", { country: "RU", limit: 10, offset: 80 }),
    call(17, "get_country", { country: "BR", language: "pt-BR" }),
    call(18, "get_exchange_rates", { currency: "USD", from: rangeFrom, to: rangeTo }),
    call(19, "get_states", { country: "RU" }),
    call(20, "get_states", { country: "MT" }),
    call(21, "list_sources", {}),
  ]);
  const data = (id) => { assert.notEqual(byId.get(id).result.isError, true, byId.get(id).result.content[0].text); return answer(byId.get(id)).data; };
  const text = (id) => byId.get(id).result.content[0].text;
  assert.equal(data(2).countries.length, 50);
  assert.match(data(2).note, /Showing 1 to 50 of \d+ countries; pass offset 50/);
  assert.ok(data(3).countries.length > 0 && data(3).countries.length <= 10);
  const neighbours = data(4).countries;
  assert.deepEqual(neighbours.map((country) => country.code), ["AR", "PY", "UY"]);
  assert.equal(neighbours.find((country) => country.code === "PY").capital, "Assunção");
  assert.equal(neighbours.find((country) => country.code === "AR").capital, "Buenos Aires");
  assert.ok(data(5).countries.some((country) => country.code === "BR") && data(5).countries.every((country) => country.code !== "PT"));
  assert.equal(data(6).countries.length, 3);
  assert.equal(byId.get(7).result.isError, true);
  assert.match(text(7), /"XX"/);
  assert.equal(data(8).state, "SP");
  assert.deepEqual(data(8).areaCodes.map((row) => row.areaCode), ["11", "12", "13", "14", "15", "16", "17", "18", "19"]);
  assert.deepEqual(data(9).areaCodes.map((row) => row.areaCode), ["61"]);
  assert.equal(text(10), 'Pass code (e.g. "61" or a phone number) or state (e.g. "SP").');
  assert.equal(data(11).codes.iso2, "GB");
  assert.match(answer(byId.get(11)).note, /England is part of the United Kingdom \(GB\)/);
  assert.equal(data(12).codes.iso2, "GE");
  assert.match(answer(byId.get(12)).note, /US state.*"US"/);
  assert.match(text(13), /national language \("Lisboa", "München"\)/);
  const ptax = data(14);
  assert.equal(ptax.length, 1);
  assert.ok(ptax[0].limitations.length && ptax[0].sources[0].licenseUrl && /ODbL/.test(ptax[0].cite));
  assert.match(text(15), /Datasets: global-countries/);
  assert.equal(data(16).divisions.length, 3);
  assert.equal(data(16).count, data(19).count);
  assert.match(data(19).note, /Showing 1 to 60 of \d+ divisions; pass offset 60/);
  assert.match(data(19).note, /capital, population and area come from Wikidata/);
  assert.ok(data(20).divisions.length > 0 && !("note" in data(20)), "no facts note when no division shown has facts");
  assert.equal(data(21).find((row) => row.id === "br-biomes").attribution, "recommended");
  assert.equal(data(21).find((row) => row.id === "bcb-ptax").attribution, "required");
  // Neighbours use the ISO codes the rows carry, and the GeoNames code goes only where there is no ISO code.
  const isoCodes = new Set(data(19).divisions.map((row) => row.isoCode));
  const altai = data(19).divisions.find((row) => row.isoCode === "RU-AL");
  assert.ok(altai.neighbours.includes("RU-ALT") && !("code" in altai) && !("neighbourCount" in altai));
  assert.ok(isoCodes.has("RU-ALT"));
  const brazil = data(17);
  assert.ok(brazil.neighbours.some((neighbour) => neighbour.code === "AR" && neighbour.name === "Argentina"));
  assert.ok(brazil.neighbours.some((neighbour) => neighbour.code === "GF" && neighbour.name === "Guiana Francesa"), "named in the requested language");
  assert.equal(brazil.localName, "Brasil");
  assert.ok(brazil.facts.population.value > 200_000_000);
  const range = data(18);
  const sells = range.quotes.map((quote) => quote.rateSell);
  assert.equal(range.summary.rateSell.min, Math.min(...sells));
  assert.equal(range.summary.rateSell.max, Math.max(...sells));
  assert.equal(range.summary.rateSell.first, sells[0]);
  assert.equal(range.summary.rateSell.last, sells.at(-1));
  assert.ok(Math.abs(range.summary.rateSell.mean - sells.reduce((sum, value) => sum + value, 0) / sells.length) < 1e-4);
  assert.ok(range.summary.rateBuy.mean > 0);
});

test("place and state lookups load one country's places, never the whole global/cities module", async () => {
  // Every place at once is about 200 MB of memory for the rest of the session; one country is a few MB.
  const { runPublicMcp } = await import(resolve(root, "scripts/panorama-public-mcp.mjs"));
  const { Readable, Writable } = await import("node:stream");
  const loaded = [];
  const load = (path) => { loaded.push(path); return import(resolve(root, "dist-public", path)); };
  const messages = [initialize, call(2, "find_places", { country: "BR", name: "Campinas", limit: 1 }), call(3, "get_states", { country: "BR", limit: 2 }),
    call(4, "get_area_codes", { state: "Minas" }), call(5, "find_places", { country: "JP", state: "13", limit: 1 })];
  let text = "";
  const output = new Writable({ write(chunk, _encoding, done) { text += chunk; done(); } });
  await runPublicMcp({ load, version: "0", input: Readable.from([messages.map((message) => JSON.stringify(message)).join("\n") + "\n"]), output });
  const byId = new Map(text.split("\n").filter(Boolean).map((line) => JSON.parse(line)).map((response) => [response.id, response]));
  assert.equal(answer(byId.get(2)).data.places[0].name, "Campinas");
  assert.equal(answer(byId.get(3)).data.count, 27);
  assert.equal(answer(byId.get(4)).data.state, "MG");
  assert.equal(answer(byId.get(5)).data.state, "Tokyo");
  assert.ok(loaded.includes("src/global/city-loader.js"), loaded.join(", "));
  assert.ok(!loaded.includes("src/global/cities.js"), `global/cities loaded: ${loaded.join(", ")}`);
});

test("forgiving input: a typo is read as meant, a state or city typed as a country is named, a day without a bulletin gets the one in force", async () => {
  const friday = usdHistory.find((quote, index) => new Date(`${quote.referenceDate}T00:00:00Z`).getUTCDay() === 5 && usdHistory[index + 1]).referenceDate;
  const sunday = new Date(Date.parse(`${friday}T00:00:00Z`) + 2 * 86_400_000).toISOString().slice(0, 10);
  const { byId } = await session([initialize, call(2, "get_country", { country: "Brazl" }), call(3, "get_country", { country: "Bavaria" }), call(4, "get_country", { country: "Campinas" }), call(5, "get_exchange_rates", { currency: "EUR", from: sunday, to: sunday }), call(6, "find_places", { name: "Paris" }), call(7, "get_country", { country: "BR" })]);
  const typo = answer(byId.get(2));
  assert.equal(typo.data.codes.iso2, "BR");
  assert.match(typo.note, /Read "Brazl" as Brazil \(BR\)/);
  assert.match(byId.get(3).result.content[0].text, /state or province of Germany \(DE-BY\)/);
  assert.match(byId.get(4).result.content[0].text, /place in Brazil.*find_places with country "BR" and name "Campinas"/);
  const rate = answer(byId.get(5));
  assert.equal(rate.data.quotes.at(-1).referenceDate, friday);
  assert.match(rate.data.note, new RegExp(`No bulletin on ${sunday}`));
  assert.match(byId.get(6).result.content[0].text, /works within one country/);
  assert.equal(answer(byId.get(7)).data.capital, "Brasília");
  const more = await session([initialize, call(2, "get_country", { country: "Deutschland" }), call(3, "get_exchange_rates", { currency: "USD", from: sunday.split("-").reverse().join("/"), to: sunday.split("-").reverse().join("/") }), call(4, "get_trends", { source: "Wikipedia", country: "BR" })]);
  assert.equal(answer(more.byId.get(2)).data.codes.iso2, "DE");
  assert.equal(answer(more.byId.get(3)).data.quotes.at(-1).referenceDate, friday);
  assert.ok(answer(more.byId.get(4)).data.articles.length);
});
