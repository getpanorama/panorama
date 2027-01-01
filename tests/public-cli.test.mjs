// SPDX-License-Identifier: Apache-2.0
import test from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { spreadsheetSafe } from "../scripts/panorama-public-cli.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const cli = resolve(root, "dist-public/panorama.mjs");
const invoke = (args, cwd = root) => spawnSync(process.execPath, ["--no-warnings", cli, ...args], { timeout: 600_000, killSignal: "SIGKILL", cwd, encoding: "utf8", maxBuffer: 512 * 1024 * 1024 });

async function inTemporaryDirectory(run) {
  const directory = await mkdtemp(join(tmpdir(), "panorama-public-cli-"));
  try { await run(directory); }
  finally { await rm(directory, { recursive: true, force: true }); }
}

function parseCsv(text) {
  const rows = [[]];
  for (const [, quoted, plain, separator] of text.matchAll(/(?:"((?:[^"]|"")*)"|([^",\r\n]*))(,|\r\n)/g)) {
    rows.at(-1).push(quoted === undefined ? plain : quoted.replaceAll('""', '"'));
    if (separator === "\r\n") rows.push([]);
  }
  rows.pop();
  const [header, ...records] = rows;
  return records.map((cells) => Object.fromEntries(header.map((column, index) => [column, cells[index]])));
}

test("--version prints only the package version", async () => {
  const { version } = JSON.parse(await readFile(resolve(root, "package.json"), "utf8"));
  const result = invoke(["--version"]);
  assert.deepEqual([result.status, result.stdout, result.stderr], [0, `${version}\n`, ""]);
});

test("invalid usage exits 2, explains the problem on stderr and writes nothing", async () => {
  await inTemporaryDirectory(async (directory) => {
    const cases = [
      [["export", "bcb-ptax", "--fromat", "csv"], /Unknown option: "--fromat"/],
      [["export", "bcb-ptax", "--json"], /Unknown option: "--json"/],
      [["export", "bcb-ptax", "--output", "--format", "csv"], /Missing value for --output/],
      [["export", "bcb-ptax", "--output"], /Missing value for --output/],
      [["export", "bcb-ptax", "--output", ""], /Missing value for --output/],
      [["export", "bcb-ptax", "--format"], /Missing value for --format/],
      [["export", "bcb-ptax", "--format", "xml"], /Unsupported format: xml/],
      [["export", "bcb-ptax", "--format", "csv", "--format", "json"], /more than once: --format/],
      [["export", "bcb-ptax", "global-cities"], /Unexpected argument: global-cities/],
      [["export"], /Missing dataset ID/],
      [["export", "--format", "csv"], /Missing dataset ID/],
      [["export", "missing"], /Dataset not found in this package: "missing"\. Available: global-countries, /],
      [["datasets", "missing"], /Dataset not found in this package: "missing"/],
      [["datasets", "--bogus"], /Unknown option: "--bogus"/],
      [["datasets", "bcb-ptax", "global-cities"], /Unexpected argument: global-cities/],
      [["unknown"], /Unknown command: "unknown"/],
      [["--bogus"], /Unknown option: "--bogus"/],
      [["--version", "extra"], /Unexpected argument: extra/],
    ];
    for (const [args, message] of cases) {
      const result = invoke(args, directory);
      assert.equal(result.status, 2, args.join(" "));
      assert.equal(result.stdout, "", args.join(" "));
      assert.match(result.stderr, message);
    }
    assert.deepEqual(await readdir(directory), []);
  });
});

test("write failures exit 1 with a message instead of a stack trace", async () => {
  await inTemporaryDirectory(async (directory) => {
    const result = invoke(["export", "bcb-ptax", "--output", "missing/quotes.json"], directory);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /^Error: Could not write export: ENOENT/);
    assert.doesNotMatch(result.stderr, /\n\s+at /);
  });
});

test("a format that contradicts the output extension is written as requested, with a warning", async () => {
  await inTemporaryDirectory(async (directory) => {
    const mismatch = invoke(["export", "bcb-ptax", "--format", "json", "--output", "quotes.csv"], directory);
    assert.equal(mismatch.status, 0);
    assert.match(mismatch.stderr, /Warning: writing JSON to a \.csv file/);
    assert.ok(Array.isArray(JSON.parse(await readFile(join(directory, "quotes.csv"), "utf8"))));
    // Replacing a file says so; the temporary files leave nothing behind.
    const match = invoke(["export", "bcb-ptax", "--format", "csv", "--output", "quotes.csv"], directory);
    assert.equal(match.status, 0);
    assert.match(match.stderr, /^Replacing the existing file .*quotes\.csv\nReplacing the existing file .*quotes\.csv\.meta\.json\n$/);
    assert.deepEqual((await readdir(directory)).filter((name) => name.includes(".tmp")), []);
    // Without --format, a .csv name means CSV; "--format=csv", "CSV" and "help" are understood too.
    const inferred = invoke(["export", "bcb-ptax", "--output", "inferred.csv"], directory);
    assert.deepEqual([inferred.status, inferred.stderr], [0, ""]);
    assert.match(await readFile(join(directory, "inferred.csv"), "utf8"), /^"baseCurrency"/);
    const equals = invoke(["export", "BCB-PTAX", "--format=CSV", "--output", "equals.csv"], directory);
    assert.deepEqual([equals.status, equals.stderr], [0, ""]);
    assert.equal(invoke(["help"]).status, 0);
  });
});

test("dataset listings report the actual number of records", () => {
  const listing = invoke(["datasets"]).stdout;
  for (const dataset of JSON.parse(invoke(["datasets", "--json"]).stdout)) {
    const records = JSON.parse(invoke(["export", dataset.id]).stdout).length;
    assert.ok(listing.split("\n").some((line) => line.startsWith(`${dataset.id} `) && line.includes(`· ${records.toLocaleString("en-US")} record${records === 1 ? "" : "s"} ·`)), dataset.id);
    assert.match(invoke(["datasets", dataset.id]).stdout, new RegExp(`^Records: ${records}$`, "m"));
  }
});

test("the rights label follows each dataset's attribution terms", () => {
  const listing = invoke(["datasets"]).stdout.split("\n");
  assert.ok(listing.some((line) => line.startsWith("br-biomes ") && line.endsWith("· attribution recommended")));
  // PTAX is ODbL: the label names the share-alike obligation from the manifest, and the source line its licence.
  assert.ok(listing.some((line) => line.startsWith("bcb-ptax ") && line.endsWith("· attribution and share-alike required (ODbL)")));
  assert.ok(listing.some((line) => line.startsWith("global-countries ") && line.endsWith("· attribution required")));
  assert.match(invoke(["datasets", "br-biomes"]).stdout, /^Rights: attribution recommended · reviewed /m);
  const ptax = invoke(["datasets", "bcb-ptax"]).stdout;
  assert.match(ptax, /^Rights: attribution and share-alike required \(ODbL\) · reviewed /m);
  assert.match(ptax, /^Sources: Banco Central do Brasil, PTAX \(Open Database License \(ODbL\)\)$/m);
});

test("CSV cells that could run as a formula get a leading apostrophe in every column; plain codes stay as they are", () => {
  for (const [text, expected] of [
    ["=HYPERLINK(\"http://x\")", "'=HYPERLINK(\"http://x\")"],
    ["@SUM(A1)", "'@SUM(A1)"],
    ["+cmd|' /C calc'!A0", "'+cmd|' /C calc'!A0"],
    ["-2+3+cmd|' /C calc'!A0", "'-2+3+cmd|' /C calc'!A0"],
    ["\tname", "'\tname"],
    ["\rname", "'\rname"],
    ["=1+1", "'=1+1"],
    ["+1-242", "+1-242"],
    ["+1-809|+1-829|+1-849", "+1-809|+1-829|+1-849"],
    ["@@ ##", "@@ ##"],
    ["@#@ #@#", "@#@ #@#"],
    ["-", "-"],
    ["São Paulo", "São Paulo"],
    ["AD###", "AD###"],
    ["@# #@@|@## #@@|GIR0AA", "@# #@@|@## #@@|GIR0AA"],
    ["+cmd", "'+cmd"],
    ["-hello world", "'-hello world"],
  ]) assert.equal(spreadsheetSafe(text), expected, JSON.stringify(text));
  const countries = parseCsv(invoke(["export", "global-countries", "--format", "csv"]).stdout);
  assert.equal(countries.find((row) => row["codes.iso2"] === "BS").callingCodes, "+1-242");
  assert.ok(countries.some((row) => row["postalCode.format"] === "@@ ##"));
});

test("CSV exports are flat and preserve every nested value of every dataset", () => {
  const flatten = (value, prefix, into) => {
    for (const [key, inner] of Object.entries(value)) {
      const path = prefix ? `${prefix}.${key}` : key;
      if (inner !== null && typeof inner === "object" && !Array.isArray(inner)) flatten(inner, path, into);
      else if (Array.isArray(inner) && inner.some((item) => item !== null && typeof item === "object")) {
        for (const field of new Set(inner.flatMap((item) => Object.keys(item)))) into[`${path}.${field}`] = inner.map((item) => item[field] ?? "");
      } else into[path] = inner;
    }
    return into;
  };
  for (const { id } of JSON.parse(invoke(["datasets", "--json"]).stdout)) {
    const records = JSON.parse(invoke(["export", id]).stdout);
    const result = invoke(["export", id, "--format", "csv"]);
    const { jsonColumns, columns } = JSON.parse(result.stderr).export;
    assert.ok(!result.stdout.includes("[object Object]"), id);
    const rows = parseCsv(result.stdout);
    assert.equal(rows.length, records.length, id);
    // Cities hold no nested arrays of objects; comparing a sample keeps the test fast.
    records.slice(0, 2000).forEach((record, index) => {
      for (const [column, value] of Object.entries(flatten(record, "", {}))) {
        // An empty list of records, or a missing nested object, leaves its child columns empty.
        if ((value === null || (Array.isArray(value) && !value.length)) && !columns.includes(column)) {
          for (const list of columns.filter((name) => name.startsWith(`${column}.`))) assert.equal(rows[index][list], "", `${id}.${list}`);
          continue;
        }
        assert.ok(columns.includes(column), `${id}: missing column ${column}`);
        const cell = rows[index][column];
        if (value === null || value === undefined) assert.equal(cell, "");
        else if (jsonColumns.includes(column)) assert.deepEqual(JSON.parse(cell), value);
        else assert.equal(cell, Array.isArray(value) ? value.join("|") : String(value), `${id}.${column}`);
      }
    });
    if (id === "global-countries") {
      assert.deepEqual(jsonColumns, []);
      assert.ok(columns.includes("codes.iso2") && !columns.includes("codes"));
      assert.ok(columns.includes("currencies.code") && columns.includes("currencies.name") && !columns.includes("currencies"));
    }
  }
});

test("closing the output pipe early is not a failure", async () => {
  const child = spawn(process.execPath, ["--no-warnings", cli, "export", "global-countries"], { timeout: 600_000, killSignal: "SIGKILL", stdio: ["ignore", "pipe", "pipe"] });
  let stderr = "";
  child.stderr.on("data", (chunk) => { stderr += chunk; });
  child.stdout.once("data", () => child.stdout.destroy());
  const [code] = await once(child, "close");
  assert.equal(code, 0, stderr);
  assert.doesNotMatch(stderr, /EPIPE/);
  assert.doesNotMatch(stderr, /panorama-export-provenance/, "an export cut short gets no provenance line");
});

test("panorama mcp with arguments answers instead of waiting on stdin", () => {
  const help = spawnSync(process.execPath, [resolve(root, "dist-public/panorama.mjs"), "mcp", "--help"], { timeout: 600_000, killSignal: "SIGKILL", encoding: "utf8", input: "" });
  assert.deepEqual([help.status, /Usage: panorama mcp/.test(help.stdout)], [0, true]);
  const extra = spawnSync(process.execPath, [resolve(root, "dist-public/panorama.mjs"), "mcp", "bogus"], { timeout: 600_000, killSignal: "SIGKILL", encoding: "utf8", input: "" });
  assert.deepEqual([extra.status, /takes no arguments/.test(extra.stderr)], [2, true]);
});

test("an export with a directory in the way changes nothing, and -h after --output is its value", async () => {
  await inTemporaryDirectory(async (directory) => {
    await writeFile(join(directory, "p.csv"), "OLD\n");
    await mkdir(join(directory, "p.csv.meta.json"));
    const blocked = invoke(["export", "br-area-codes", "--output", "p.csv"], directory);
    assert.equal(blocked.status, 1);
    assert.match(blocked.stderr, /is a directory\. Nothing was changed/);
    assert.equal(await readFile(join(directory, "p.csv"), "utf8"), "OLD\n");
    const value = invoke(["export", "br-area-codes", "--output", "-h"], directory);
    assert.equal(value.status, 2);
    assert.match(value.stderr, /Use \.\/-h/);
  });
});

test("an export names every file it replaces and leaves no temporary files", async () => {
  await inTemporaryDirectory(async (directory) => {
    await writeFile(join(directory, "out.json.meta.json"), "old\n");
    const result = invoke(["export", "br-area-codes", "--output", "out.json"], directory);
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stderr, /Replacing the existing file .*out\.json\.meta\.json/);
    assert.deepEqual((await readdir(directory)).sort(), ["out.json", "out.json.meta.json"]);
  });
});

test("lookups answer in text with the data's date, and in JSON with the same attribution as the MCP tools", () => {
  const country = invoke(["country", "Brasil"]);
  assert.equal(country.status, 0, country.stderr);
  assert.match(country.stdout, /^Brazil · BR · BRA · 076/);
  assert.match(country.stdout, /^Capital: Brasília$/m);
  assert.match(country.stdout, /^Data: global-countries \d+\.\d+\.\d+, imported \d{4}-\d{2}-\d{2}\.$/m);
  assert.match(country.stdout, /^Source: GeoNames/m);
  const source = country.stdout.match(/^Source: (.*)$/m)[1];
  assert.equal(source.split("GeoNames, https://www.geonames.org/").length, 2, "a credit two datasets share is printed once");
  // A date after the currency: the week up to it, last line the closing in force (here the snapshot's latest).
  const latest = JSON.parse(invoke(["rate", "USD", "--json"]).stdout).data[0].referenceDate;
  const onDate = invoke(["rate", "dólar", latest]);
  assert.equal(onDate.status, 0, onDate.stderr);
  assert.match(onDate.stdout.split("\n").filter((line) => /^\d{4}-/.test(line)).at(-1), new RegExp(`^${latest} `));
  assert.equal(country.stderr, "");
  // Codes, numeric codes and common names resolve as in the MCP server; --lang names the answer in another language.
  for (const value of ["BR", "bra", "76", "076", "Brazil"]) assert.match(invoke(["country", value]).stdout, /^Brazil · BR/, value);
  assert.match(invoke(["country", "UK"]).stdout, /^United Kingdom · GB/);
  assert.match(invoke(["country", "united", "kingdom"]).stdout, /^United Kingdom · GB/);
  const portuguese = invoke(["country", "DE", "--lang", "pt-BR"]).stdout;
  assert.match(portuguese, /^Alemanha · DE/);
  assert.match(portuguese, /^English name: Germany$/m);

  const json = JSON.parse(invoke(["country", "BR", "--json"]).stdout);
  assert.equal(json.data.codes.iso3, "BRA");
  assert.deepEqual(json.attribution.map((item) => item.dataset), ["global-countries"]);
  assert.match(json.attribution[0].importedAt, /^\d{4}-\d{2}-\d{2}T/);
  assert.deepEqual(JSON.parse(invoke(["country", "BR", "--format", "json"]).stdout), json);
  assert.deepEqual(JSON.parse(invoke(["country", "BR", "--format=JSON"]).stdout), json);
});

test("states, places, area codes and rates answer from the bundled snapshots", () => {
  const states = invoke(["states", "BR"]);
  assert.equal(states.status, 0, states.stderr);
  assert.match(states.stdout, /^Brazil: 27 states and provinces$/m);
  assert.match(states.stdout, /^BR-DF {2}Distrito Federal · capital Brasília/m);
  assert.match(states.stdout, /^Data: global-cities .*global-countries .*br-biomes /m);

  const places = invoke(["places", "BR", "rio", "--state", "RJ", "--limit", "3"]);
  assert.equal(places.status, 0, places.stderr);
  assert.match(places.stdout, /^Rio de Janeiro \(BR-RJ\), Brazil: \d+ places, largest first \(showing 3\)$/m);
  assert.match(places.stdout, /^Rio de Janeiro · population [\d,]+ · America\/Sao_Paulo/m);
  assert.match(places.stdout, /Showing 3 of \d+ places; raise --limit/);
  const named = JSON.parse(invoke(["places", "PT", "lisbon", "--json"]).stdout);
  assert.equal(named.data.places[0].name, "Lisbon");

  assert.match(invoke(["ddd", "61"]).stdout, /^61: Distrito Federal \(BR-DF, 1 municipality\), Goiás \(BR-GO, \d+ municipalities\)$/m);
  assert.match(invoke(["ddd", "(21) 99999-0000"]).stdout, /^21: Rio de Janeiro \(BR-RJ/m);
  assert.match(invoke(["ddd", "21", "99999-0000"]).stdout, /^21: Rio de Janeiro \(BR-RJ/m);
  const byState = invoke(["ddd", "minas", "gerais"]).stdout;
  assert.match(byState, /^MG: 7 area codes$/m);
  assert.match(byState, /^31 {2}Minas Gerais/m);
  assert.match(byState, /^Data: br-area-codes \d+\.\d+\.\d+, imported /m);

  const rate = invoke(["rate", "USD"]);
  assert.equal(rate.status, 0, rate.stderr);
  assert.match(rate.stdout, /^USD {2}[\d.]+ BRL \(sell\) · [\d.]+ BRL \(buy\) · PTAX closing of \d{4}-\d{2}-\d{2}$/m);
  assert.match(rate.stdout, /^Data: bcb-ptax /m);
  assert.equal(invoke(["rate"]).stdout.split("\n").filter((row) => /PTAX closing of/.test(row)).length, 10);
  const history = JSON.parse(invoke(["rate", "dólar", "--json"]).stdout);
  const latest = history.data[0].referenceDate;
  const range = JSON.parse(invoke(["rate", "USD", "--from", "2000-01-01", "--to", latest, "--json"]).stdout);
  assert.equal(range.data.quotes.at(-1).referenceDate, latest);
  assert.match(range.note ?? range.data.note, /Only .* is covered/);
});

test("lookups write CSV rows with the provenance on stderr", () => {
  const result = invoke(["places", "BR", "--limit", "2", "--format", "csv"]);
  assert.equal(result.status, 0, result.stderr);
  const rows = parseCsv(result.stdout);
  assert.equal(rows.length, 2);
  assert.equal(rows[0].name, "São Paulo");
  const provenance = JSON.parse(result.stderr);
  assert.equal(provenance.type, "panorama-lookup-provenance");
  assert.deepEqual(provenance.attribution.map((item) => item.dataset), ["global-cities", "global-countries"]);
  const areaCodes = parseCsv(invoke(["ddd", "SP", "--format", "csv"]).stdout);
  assert.ok(areaCodes.some((row) => row.areaCode === "11" && row.isoCode === "BR-SP"));
  assert.ok(parseCsv(invoke(["rate", "--format", "csv"]).stdout).some((row) => row.baseCurrency === "EUR"));
});

test("lookup errors exit 2 with a message for the shell, and help is per command", () => {
  const cases = [
    [["country"], /Missing argument for country/, "country"],
    [["country", "XX"], /"XX" is not an ISO 3166 country code/, "country"],
    [["states", "Narnia"], /No country or territory matches "Narnia"\. Try the English name/, "states"],
    [["places"], /Missing argument for places/, "places"],
    [["places", "BR", "--state", "ZZ"], /No state or province of Brazil matches "ZZ"\. Run "panorama states <country>"/, "places"],
    [["places", "BR", "--limit", "0"], /--limit must be an integer from 1 to 200/, "places"],
    [["places", "BR", "--limit", "abc"], /--limit must be an integer/, "places"],
    [["ddd", "10"], /No Brazilian area code found in "10"/, "ddd"],
    [["ddd", "Texas"], /No Brazilian state or city matches "Texas"/, "ddd"],
    [["country", "Londres"], /"Londres" is the capital of United Kingdom \(GB\), not a country\. Pass "GB"/, "country"],
    [["ddd", "61", "--lang", "pt-BR"], /Unknown option: "--lang"/, "ddd"],
    [["rate", "BTC"], /"BTC" is not one of them/, "rate"],
    [["rate", "USD", "--from", "2026-13-01"], /--from must be a date in YYYY-MM-DD format/, "rate"],
    [["rate", "USD", "--from", "2026-12-05", "--to", "2026-12-01"], /--from \(2026-12-05\) is after --to \(2026-12-01\)/, "rate"],
    [["rate", "USD", "EUR"], /One currency at a time: "USD", then "EUR"/, "rate"],
    [["rate", "USD", "2026-02-31"], /"2026-02-31" is not a date/, "rate"],
    [["country", "BR", "--format", "xml"], /Unsupported format: xml\. Choose text, json or csv/, "country"],
    [["country", "BR", "--json", "--format", "csv"], /Give --json or --format, not both/, "country"],
    [["country", "BR", "--lang", "xx-nope"], /No names for the language "xx-nope"/, "country"],
  ];
  for (const [args, message, command] of cases) {
    const result = invoke(args);
    assert.equal(result.status, 2, args.join(" "));
    assert.equal(result.stdout, "", args.join(" "));
    assert.match(result.stderr, message, args.join(" "));
    assert.match(result.stderr, new RegExp(`Run "panorama ${command} --help" for usage\\.\\n$`), args.join(" "));
    assert.doesNotMatch(result.stderr, /search_countries|get_states|find_places/, args.join(" "));
  }
  for (const command of ["country", "states", "places", "ddd", "rate"]) {
    const help = invoke([command, "--help"]);
    assert.deepEqual([help.status, help.stderr], [0, ""]);
    assert.match(help.stdout, new RegExp(`^Usage: panorama ${command} `));
  }
  // -h right after an option is that option's value, not a request for help.
  assert.match(invoke(["places", "BR", "--state", "-h"]).stderr, /Missing value for --state/);
  const usage = invoke(["--help"]).stdout;
  for (const command of ["country", "states", "places", "ddd", "rate"]) assert.match(usage, new RegExp(`^  panorama ${command} `, "m"));
});

test("each lookup loads only the snapshots it needs", async () => {
  await inTemporaryDirectory(async (directory) => {
    const log = join(directory, "modules.log");
    await writeFile(join(directory, "hooks.mjs"), `import { appendFileSync } from "node:fs";\nexport async function resolve(specifier, context, next) { const result = await next(specifier, context); if (result.url.includes("/datasets/")) appendFileSync(${JSON.stringify(log)}, result.url + "\\n"); return result; }\n`);
    await writeFile(join(directory, "register.mjs"), `import { register } from "node:module";\nregister("./hooks.mjs", import.meta.url);\n`);
    const loaded = async (args) => {
      await rm(log, { force: true });
      const result = spawnSync(process.execPath, ["--no-warnings", "--import", join(directory, "register.mjs"), cli, ...args], { encoding: "utf8", timeout: 600_000 });
      assert.equal(result.status, 0, result.stderr);
      return (await readFile(log, "utf8").catch(() => "")).split("\n").filter(Boolean).map((url) => url.replace(/^.*\/datasets\//, ""));
    };
    assert.deepEqual([...new Set(await loaded(["ddd", "61"]))].sort(), ["geography/br-area-codes/area-codes.json", "geography/br-area-codes/manifest.json"]);
    assert.ok((await loaded(["rate", "USD"])).every((path) => path.startsWith("economics/bcb-ptax/")));
    const places = await loaded(["places", "BR", "--limit", "1"]);
    assert.ok(places.includes("geography/global-cities/by-country/BR.json"));
    assert.ok(!places.some((path) => /global-cities\/(cities|places)\.json$/.test(path) || /by-country\/(?!BR\.json)/.test(path)), places.join(", "));
  });
});

test("guesses lead somewhere: aliases, help per command, did you mean, and hints for what has no command", () => {
  assert.match(invoke(["city", "BR", "Campinas"]).stdout, /^Campinas, São Paulo/m);
  assert.match(invoke(["help", "rate"]).stdout, /^Usage: panorama rate/);
  assert.match(invoke(["contry", "BR"]).stderr, /Did you mean "panorama country"\?/);
  assert.match(invoke(["time", "Tokyo"]).stderr, /panorama places JP Tokyo/);
  const typo = invoke(["country", "Germnay"]);
  assert.match(typo.stdout, /^Germany · DE/);
  assert.match(typo.stdout + typo.stderr, /Read "Germnay" as Germany \(DE\)/);
  assert.match(invoke(["country", "Iram"]).stderr, /Did you mean .*Iraq \(IQ\)/);
  assert.match(invoke(["states", "SP"]).stderr, /BR-SP is São Paulo, a state of Brazil/);
  assert.match(invoke(["country", "Bavaria"]).stderr, /state or province of Germany \(DE-BY\)/);
  assert.match(invoke(["places", "Tokyo"]).stderr, /run "panorama places JP Tokyo"/);
  assert.match(invoke(["country", "Campinas"]).stderr, /Run "panorama places BR Campinas"/);
  // Questions as they are said.
  assert.match(invoke(["populacao", "do", "japao"]).stdout, /^Japan · JP/);
  assert.match(invoke(["estados", "do", "brasil"]).stdout, /^Brazil: 27 states/);
  assert.match(invoke(["dolar", "hoje"]).stdout, /^USD  /);
  assert.match(invoke(["ddd", "de", "campinas"]).stdout, /^SP: 9 area codes/);
  assert.match(invoke(["trends"]).stderr, /panorama export weekly-trends/);
  assert.match(invoke(["rate", "USD", "--last", "7"]).stderr, /use --from YYYY-MM-DD/);
  const newest = JSON.parse(invoke(["rate", "USD", "--json"]).stdout).data[0].referenceDate;
  const after = new Date(Date.parse(`${newest}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
  assert.match(invoke(["rate", "USD", after]).stdout, /the newest in this snapshot; a later bulletin may exist/);
});

test("rate on a date answers first, reads today and day-month-year, and names a bad date as a date", () => {
  const history = JSON.parse(invoke(["rate", "USD", "--from", "2000-01-01", "--json"]).stdout).data.quotes;
  const friday = history.find((quote) => new Date(`${quote.referenceDate}T00:00:00Z`).getUTCDay() === 5 && history.some((next) => next.referenceDate > quote.referenceDate)).referenceDate;
  const sunday = new Date(Date.parse(`${friday}T00:00:00Z`) + 2 * 86_400_000).toISOString().slice(0, 10);
  const [y, m, d] = sunday.split("-");
  const answer = invoke(["rate", "USD", `${d}-${m}-${y}`]).stdout.split("\n")[0];
  assert.match(answer, new RegExp(`^USD on ${sunday} \\(Sunday\\): .*PTAX closing of ${friday} \\(no bulletin that day\\)$`));
  assert.match(invoke(["rate", "dólar", "hoje"]).stdout, /^USD {2}/);
  assert.match(invoke(["rate", "USD", "15-3-26"]).stderr, /"15-3-26" is not a date/);
  assert.match(invoke(["rate", "USD", "2026-03-15", "--to", "2026-03-20"]).stderr, /not both/);
});
