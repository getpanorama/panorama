// SPDX-License-Identifier: Apache-2.0
// `panorama mcp`, driven as an AI client would: JSON-RPC messages on stdin, one response per request on stdout.
import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const cli = resolve(root, "dist-public/panorama.mjs");

/** Sends the messages, closes stdin and returns the responses by id, plus whatever reached stderr. */
function session(messages) {
  return new Promise((done, reject) => {
    const child = spawn(process.execPath, [cli, "mcp"], { cwd: root, stdio: ["pipe", "pipe", "pipe"] });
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
  assert.deepEqual(tools.map((tool) => tool.name).sort(), ["find_places", "get_area_codes", "get_country", "get_exchange_rates", "get_states", "get_trends", "list_countries", "list_sources", "search_countries", "translate_names"]);
  for (const tool of tools) {
    assert.equal(tool.inputSchema.type, "object", tool.name);
    assert.equal(tool.annotations.readOnlyHint, true, tool.name);
    assert.ok(tool.description.length > 30, tool.name);
  }
  assert.deepEqual(byId.get(3).result, {});
});

test("an unknown protocol version gets the newest supported one", async () => {
  const { byId } = await session([{ ...initialize, params: { ...initialize.params, protocolVersion: "1999-01-01" } }]);
  assert.equal(byId.get(1).result.protocolVersion, "2025-06-18");
});

test("MCP tools answer with Panorama data and the attribution to keep", async () => {
  const { byId, stderr } = await session([initialize,
    call(2, "get_country", { country: "Etiópia", language: "ja" }),
    call(3, "find_places", { country: "BR", state: "BR-SP", minPopulation: 1000000 }),
    call(4, "list_countries", { currency: "EUR", namesLanguage: "pt-BR" }),
    call(5, "translate_names", { kind: "currency", language: "ja", codes: ["BRL"] }),
    call(6, "get_states", { country: "MX" }),
    call(7, "get_exchange_rates", { currency: "USD", from: "2026-01-01", to: "2026-01-31" }),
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
  ]);
  assert.equal(stderr, "");
  const data = (id) => {
    const result = byId.get(id).result;
    assert.notEqual(result.isError, true, `${id}: ${JSON.stringify(result)}`);
    assert.deepEqual(JSON.parse(result.content[0].text), result.structuredContent);
    return result.structuredContent;
  };
  const ethiopia = data(2);
  assert.equal(ethiopia.data.codes.iso2, "ET");
  assert.equal(ethiopia.data.localName, "エチオピア");
  assert.ok(ethiopia.attribution[0].credits.some((credit) => /GeoNames/.test(credit)));
  const saoPaulo = data(3);
  assert.equal(saoPaulo.data.places[0].name, "São Paulo");
  assert.ok(saoPaulo.data.places.every((place) => place.population >= 1000000 && place.state === "São Paulo"));
  assert.equal(saoPaulo.attribution[0].dataset, "global-cities");
  const euro = data(4);
  assert.ok(euro.data.count >= 20 && euro.data.countries.some((country) => country.code === "DE" && country.localName === "Alemanha"));
  assert.equal(data(5).data.names.BRL, "ブラジル レアル");
  const mexico = data(6);
  assert.ok(mexico.data.count >= 30 && mexico.data.divisions.some((division) => division.isoCode === "MX-JAL"));
  const january = data(7);
  assert.ok(january.data.count > 15 && january.data.quotes.every((quote) => quote.referenceDate.startsWith("2026-01")));
  assert.ok(data(8).data.countries.some((country) => country.code === "CA"));
  assert.ok(data(9).data.length >= 4 && data(9).data.every((dataset) => dataset.sources.length && dataset.version));
  assert.equal(data(10).data.length, 2);
  assert.deepEqual(data(11).data.names, { "pt-BR": "portugués", ja: "japonés" });
  const portuguese = data(12);
  assert.equal(portuguese.data.language, "pt");
  assert.equal(portuguese.data.articles.length, 5);
  assert.match(portuguese.data.week.from, /^\d{4}-\d{2}-\d{2}$/);
  assert.ok(portuguese.attribution[0].credits.some((credit) => credit.includes("https://www.gdeltproject.org/")), "the GDELT citation travels with every trends answer");
  const news = data(13);
  assert.equal(news.data.countries.length, 3);
  assert.ok(news.data.countries[0].articles >= news.data.countries[1].articles && news.data.countries[0].countryName);
  assert.ok(data(14).data.articles.length > 0, "Brazil has a reading list");
  const rising = data(15).data.countries.map((row) => row.baselineRatio);
  assert.deepEqual(rising, [...rising].sort((a, b) => (b ?? -1) - (a ?? -1)), "sort baselineRatio puts what stands out first");
  assert.deepEqual(data(16).data.states.map((state) => state.isoCode), ["BR-GO", "BR-DF"], "61 covers Goiás and the Federal District");
  assert.ok(data(16).attribution[0].credits.some((credit) => credit.includes("Anatel")));
  assert.deepEqual(data(17).data.areaCodes.map((row) => row.areaCode), ["11", "12", "13", "14", "15", "16", "17", "18", "19"]);
  assert.ok(portuguese.data.articles.some((row) => row.weeklyViews?.length === 5), "language lists carry five weeks of views");
});

test("MCP errors are reported to the model, not thrown", async () => {
  const { status, byId } = await session([initialize, "not json",
    call(2, "get_country", { country: "Atlantis" }),
    call(3, "get_country", {}),
    call(4, "no_such_tool", {}),
    { jsonrpc: "2.0", id: 5, method: "resources/list" },
    call(6, "find_places", { country: "BR", state: "Narnia" }),
    call(7, "translate_names", { kind: "country", language: "tlh" }),
  ]);
  assert.equal(status, 0);
  assert.equal(byId.get(null).error.code, -32700);
  for (const id of [2, 3, 6, 7]) assert.equal(byId.get(id).result.isError, true, String(id));
  assert.match(byId.get(3).result.content[0].text, /Missing argument: country/);
  assert.equal(byId.get(4).error.code, -32602);
  assert.equal(byId.get(5).error.code, -32601);
});
