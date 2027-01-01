// SPDX-License-Identifier: Apache-2.0
import { createHash, randomUUID } from "node:crypto";
import { open, rename, rm, stat, writeFile } from "node:fs/promises";
import { basename, extname, resolve } from "node:path";
import { Writable } from "node:stream";

export const publicCliUsage = `Panorama: offline public datasets, with sources

Usage:
  panorama datasets [--json]          list the datasets in this package
  panorama datasets <id> [--json]     show one dataset
  panorama export <id> [--format json|csv] [--output file]
  panorama mcp                        run an MCP server on stdio for AI assistants

Look things up (text by default; --json or --format csv for programs):
  panorama country <name|code> [--lang tag]     key facts about a country: "BR", "BRA", "76", "Brasil", "UK"
  panorama states <country> [--lang tag]        states and provinces, with ISO codes and capitals
  panorama places <country> [query] [--state X] [--limit N]
                                                cities and towns, largest first
  panorama ddd <code|phone|state|city>          Brazilian area codes: "61", "(21) 99999-0000", "SP"
  panorama rate [currency] [date] [--from D] [--to D]
                                                PTAX rates in reais: latest, on a date, or a history

  panorama --version
  panorama --help

Without installing, type "npx @getpanorama/data" instead of "panorama" (plain "npx panorama" is someone else's package).
Only the datasets bundled in this package are used, and every answer gives its data's date. Run "panorama <command> --help" for one command, and "panorama datasets <id>" for sources, rights and limitations.`;

/** Per-command help of the lookup commands. */
const lookupUsage = {
  country: `Usage: panorama country <name|code> [--lang tag] [--json | --format text|json|csv]
Key facts about one country or territory: codes, capital, population, area, currencies, languages, calling codes,
time zones, neighbors. Takes an ISO code ("BR", "BRA", "76") or a name in English or Portuguese ("Brazil", "Brasil", "UK").
--lang pt-BR gives the names (country, capital, neighbors) in another language; the default is English.`,
  states: `Usage: panorama states <country> [--lang tag] [--json | --format text|json|csv]
The states, provinces or regions of a country, with ISO 3166-2 codes and capitals (and, in --json, neighbors, coast,
area, population and the biomes of Brazil's states). --lang pt-BR gives the names in another language.`,
  places: `Usage: panorama places <country> [query] [--state X] [--limit N] [--json | --format text|json|csv]
Populated places of a country (over 1,000 inhabitants), largest first, with state, population, time zone and
coordinates. query keeps the places whose name contains it; --state takes an ISO code ("BR-SP"), its suffix ("SP") or
a name. Names are GeoNames English names ("Munich", "Rome"). --limit: 1 to 200, default 20.`,
  ddd: `Usage: panorama ddd <code|phone|state> [--json | --format text|json|csv]
Brazilian area codes (DDD), from Anatel. A code ("61") or a phone number ("(21) 99999-0000") gives the states the code
covers; a state ("SP", "BR-SP", "Minas Gerais") gives its codes. A city ("Campinas") gives its state's codes: the data
does not map cities to codes.`,
  rate: `Usage: panorama rate [currency] [date] [--from YYYY-MM-DD] [--to YYYY-MM-DD] [--json | --format text|json|csv]
Central Bank of Brazil PTAX closing rates, in reais per unit: USD, EUR, GBP, JPY, CHF, CAD, AUD, DKK, NOK or SEK.
Without dates, the latest closing in this version's snapshot (every currency when none is given); with --from or --to,
the daily history over the last year, with its mean, minimum and maximum. A date after the currency ("dólar 2026-03-15"
or "15/03/2026") gives the week up to it: the last line is the closing in force that day. There is no bulletin on
weekends or Brazilian holidays.`,
};

const isObject = (value) => typeof value === "object" && value !== null;

const isPlainObject = (value) => isObject(value) && !Array.isArray(value);

/**
 * Flat columns for spreadsheets: a nested object becomes dotted columns (`codes.iso2`), arrays of plain values are
 * joined with `|`, and only a column holding arrays of objects (or mixed shapes) stays JSON, the same way in every row.
 */
// Pipe-joined lists stay lossless only while no value holds a pipe itself.
const isRecordList = (value) => Array.isArray(value) && value.every((item) => isPlainObject(item)
  && Object.values(item).every((field) => field === null || (!isObject(field) && !String(field).includes("|"))));

function csvLayout(rows) {
  const columns = [];
  const jsonColumns = [];
  const lists = new Map();
  const visit = (values, prefix) => {
    const keys = [...new Set(values.flatMap((value) => (isPlainObject(value) ? Object.keys(value) : [])))];
    for (const key of keys) {
      const path = prefix ? `${prefix}.${key}` : key;
      const cells = values.map((value) => (isPlainObject(value) ? value[key] : undefined));
      const present = cells.filter((cell) => cell !== null && cell !== undefined);
      if (present.length && present.every(isPlainObject)) visit(cells, path);
      else if (present.some((cell) => Array.isArray(cell) && cell.length) && present.every(isRecordList)) {
        // A list of small records (currencies) becomes parallel pipe-joined columns: currencies.code, currencies.name.
        for (const field of [...new Set(present.flatMap((list) => list.flatMap((item) => Object.keys(item))))]) {
          columns.push(`${path}.${field}`);
          lists.set(`${path}.${field}`, { path, field });
        }
      } else {
        columns.push(path);
        if (present.some((cell) => (Array.isArray(cell) && cell.some(isObject)) || (isObject(cell) && !Array.isArray(cell)))) jsonColumns.push(path);
      }
    }
  };
  visit(rows, "");
  return { columns, jsonColumns, lists };
}

/**
 * A text cell that a spreadsheet would read as a formula gets a leading `'`, in every column. Code-like text that
 * starts with + - or @ (calling codes "+1-242", postal formats "@@ ##", "@# #@@|GIR0AA") stays exactly as in the JSON
 * when it holds only digits, capital letters, spaces and + - @ # |: with no parentheses, quotes, "!" or "=" it can
 * call no function and reach no other program. Cells starting with "=", a tab or a carriage return are always
 * guarded. Numbers are never touched.
 */
export function spreadsheetSafe(text) {
  if (!/^[=+\-@\t\r]/.test(text)) return text;
  return /^[+\-@][\dA-Z +\-@#|]*$/.test(text) ? text : `'${text}`;
}

function csvFor(rows, { columns, jsonColumns, lists }) {
  const quote = (text) => `"${text.replaceAll('"', '""')}"`;
  const path = (row, column) => column.split(".").reduce((value, key) => (isPlainObject(value) ? value[key] : undefined), row);
  const at = (row, column) => {
    const list = lists.get(column);
    if (!list) return path(row, column);
    const items = path(row, list.path);
    return Array.isArray(items) ? items.map((item) => item[list.field] ?? "") : undefined;
  };
  const cell = (value, column) => {
    if (value === null || value === undefined) return "";
    if (jsonColumns.includes(column)) return quote(JSON.stringify(value));
    if (typeof value === "number") return quote(String(value));
    return quote(spreadsheetSafe(Array.isArray(value) ? value.join("|") : String(value)));
  };
  return { header: `${columns.map(quote).join(",")}\r\n`, row: (row) => `${columns.map((column) => cell(at(row, column), column)).join(",")}\r\n` };
}

/**
 * The export text in pieces of a few thousand records, so the largest dataset is never held as one string. Joined,
 * the pieces are exactly `JSON.stringify(rows, null, 2)` plus a newline, or the CSV with a header and CRLF rows.
 */
function* exportChunks(rows, format, layout, size = 2000) {
  if (format === "json" && !rows.length) {
    yield "[]\n";
    return;
  }
  const csv = format === "csv" ? csvFor(rows, layout) : undefined;
  const record = csv ? csv.row : (row) => `  ${JSON.stringify(row, null, 2).replaceAll("\n", "\n  ")}`;
  yield csv ? csv.header : "[\n";
  for (let start = 0; start < rows.length; start += size) {
    const piece = rows.slice(start, start + size).map(record);
    yield csv ? piece.join("") : `${piece.join(",\n")}${start + size < rows.length ? ",\n" : ""}`;
  }
  yield csv ? (rows.length ? "" : "\r\n") : "\n]\n";
}

// Two datasets often credit the same sources ("GeoNames …; Made with Natural Earth"): each credit is printed once. A cite
// with its own wording after the credits (Eurostat's disclaimer) is kept whole.
function sources(cites) {
  const unique = [...new Set(cites)];
  const adapted = " Adapted by Panorama.";
  const plain = unique.filter((cite) => cite.endsWith(adapted) && !cite.slice(0, -adapted.length).includes("Adapted"));
  if (plain.length < 2) return unique.join(" ");
  const parts = [...new Set(plain.flatMap((cite) => cite.slice(0, -adapted.length).split("; ").map((part) => part.replace(/\.$/, ""))))];
  return [`${parts.join("; ")}.${adapted}`, ...unique.filter((cite) => !plain.includes(cite))].join(" ");
}

class UsageError extends Error {
  constructor(message, help = "panorama --help") {
    super(message);
    this.help = help;
  }
}

/** Plain words for the rights review; the raw status and attribution stay in --json and in the sidecar. */
// Share-alike comes from the manifest's redistribution terms (bcb-ptax is ODbL): an obligation the label must not hide.
const shareAlikeLicense = (row) => row.sources.map((source) => source.license ?? "")
  .find((license) => /ODbL|BY-SA|share-?alike/i.test(license))?.match(/\(([^()]+)\)$/)?.[1];
function rightsLabel(row, manifest) {
  const { rightsReview: { status }, attribution } = row;
  if (status !== "conditional") return status === "open" ? "open" : status;
  if (manifest?.redistribution?.shareAlike === "required") {
    const license = shareAlikeLicense(row);
    return `attribution and share-alike required${license ? ` (${license})` : ""}`;
  }
  return `attribution ${attribution === "recommended" ? "recommended" : "required"}`;
}
const sourceLabel = (source) => source.license ? `${source.name} (${source.license})` : source.name;

/** Reject anything not declared, so a typo never silently changes the output. */
function parseArguments(args, { flags = [], options = [], maxPositionals }) {
  const values = {};
  const positionals = [];
  for (let index = 0; index < args.length; index += 1) {
    const argument = args[index];
    if (!argument.startsWith("-")) {
      positionals.push(argument);
      continue;
    }
    if (!flags.includes(argument) && !options.includes(argument)) {
      const hint = /^--(?:last|days)$/.test(argument) && options.includes("--from") ? '. For a period, use --from YYYY-MM-DD (and --to)'
        : /^--(?:region|continent)$/.test(argument) ? '. The command line looks up one country; for lists by region, use the MCP tool list_countries or "panorama export global-countries"' : "";
      throw new UsageError(`Unknown option: ${JSON.stringify(argument)}${hint}`);
    }
    if (Object.hasOwn(values, argument)) throw new UsageError(`Option given more than once: ${argument}`);
    if (flags.includes(argument)) {
      values[argument] = true;
      continue;
    }
    const value = args[index + 1];
    // A negative number ("--limit -1") is a value, so its range error is shown, not "missing value".
    if (!value || (value.startsWith("-") && !/^-\d+(?:\.\d+)?$/.test(value))) {
      throw new UsageError(`Missing value for ${argument}.${value && argument === "--output" ? ` Use ./${value} for a file whose name starts with "-".` : ""}`);
    }
    values[argument] = value;
    index += 1;
  }
  if (positionals.length > maxPositionals) throw new UsageError(`Unexpected argument: ${positionals[maxPositionals]}`);
  return { values, positionals };
}

function recordCount({ counts }) {
  const count = counts.observations ?? counts.countriesOrAreas ?? counts.places ?? counts.areaCodes ?? counts.records ?? counts.states;
  if (!Number.isInteger(count)) throw new Error("Dataset manifest has no recognized record count.");
  return count;
}

/** Records a dataset holds besides the ones "export" writes, such as the PTAX history and the states of global-cities. */
function extraCounts({ counts }) {
  const lines = [];
  if (Number.isInteger(counts.history)) lines.push(`History: ${counts.history} daily closings over the last year, in getCurrencyQuoteHistory`);
  if (Number.isInteger(counts.newsCountries)) lines.push(`News attention: ${counts.newsCountries} countries, in getNewsAttention (not in this export; see the spreadsheet atencao-do-noticiario-por-pais.csv)`);
  if (Number.isInteger(counts.biomes)) lines.push(`Biomes: ${counts.biomes}, in biomes and getBiome`);
  if (Number.isInteger(counts.administrativeDivisions)) lines.push(`States and provinces: ${counts.administrativeDivisions}, in getAdministrativeDivisions`);
  return lines.map((line) => `${line}\n`).join("");
}

/**
 * Writes text and waits until the stream has taken it. False when the reader closed the pipe (EPIPE); a stand-in
 * stream that is not a Node.js Writable is written to without waiting.
 */
function writeOut(stream, text) {
  if (!(stream instanceof Writable)) {
    stream.write(text);
    return Promise.resolve(true);
  }
  return new Promise((resolve, reject) => {
    stream.write(text, (error) => {
      if (!error) resolve(true);
      else if (error.code === "EPIPE") resolve(false);
      else reject(new Error(`could not write the output: ${error.message}`, { cause: error }));
    });
  });
}

/** Exit codes: 0 success, 1 read/write or integrity failure, 2 invalid usage. */
export async function runPublicCli(context) {
  const stderr = context.stderr ?? process.stderr;
  try {
    return await run({ cwd: process.cwd(), stdout: process.stdout, ...context, stderr });
  } catch (error) {
    // Messages may quote what was typed: control characters (terminal escapes) are shown as \u escapes, never sent raw.
    const message = String(error.message).replace(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, "0")}`);
    stderr.write(`${error instanceof UsageError ? `${message}\nRun "${error.help}" for usage.` : `Error: ${message}`}\n`);
    return error instanceof UsageError ? 2 : 1;
  }
}

// Words people guess first: the command they mean, or a pointer to where the answer is.
const commandAliases = { city: "places", cities: "places", town: "places", towns: "places", place: "places", state: "states", province: "states", provinces: "states", countries: "country", currency: "rate", rates: "rate", exchange: "rate", dataset: "datasets", "area-code": "ddd" };
const commandHints = {
  time: 'Time zones are in "panorama country JP" (the country\'s zones) and "panorama places JP Tokyo" (a city\'s zone).',
  timezone: 'Time zones are in "panorama country JP" (the country\'s zones) and "panorama places JP Tokyo" (a city\'s zone).',
  timezones: 'Time zones are in "panorama country JP" (the country\'s zones) and "panorama places JP Tokyo" (a city\'s zone).',
  search: 'Search by what you want: "panorama country Brasil", "panorama places BR Campinas", "panorama states US", "panorama ddd 21".',
  find: 'Search by what you want: "panorama country Brasil", "panorama places BR Campinas", "panorama states US", "panorama ddd 21".',
  lookup: 'Search by what you want: "panorama country Brasil", "panorama places BR Campinas", "panorama states US", "panorama ddd 21".',
  info: 'Search by what you want: "panorama country Brasil", "panorama places BR Campinas", "panorama states US", "panorama ddd 21".',
  list: 'Lists: "panorama datasets", "panorama states US", "panorama places BR", "panorama rate" (every currency).',
  trends: 'Wikipedia trends are a dataset: "panorama export weekly-trends" (or the MCP tool get_trends).',
  wiki: 'Wikipedia trends are a dataset: "panorama export weekly-trends" (or the MCP tool get_trends).',
  news: 'News attention is a dataset: "panorama export weekly-trends" (or the MCP tool get_trends with source "news").',
  biome: 'Biomes are per state: "panorama states BR" lists each state\'s biomes; "panorama export br-biomes" has them all.',
  biomes: 'Biomes are per state: "panorama states BR" lists each state\'s biomes; "panorama export br-biomes" has them all.',
  nuts: 'European regional population is a dataset: "panorama export eurostat-nuts3-population".',
  europe: 'European regional population is a dataset: "panorama export eurostat-nuts3-population".',
};
// Questions typed as they are said, in Portuguese or English: "populacao do japao", "capital da franca", "cotacao do
// dolar ontem", "estados do brasil". The first word picks the command; the connecting words after it are dropped. A
// currency name is kept, as the currency.
const questionWords = {
  country: ["pais", "populacao", "habitantes", "capital", "moeda", "idioma", "idiomas", "lingua", "fuso", "fusos", "bandeira", "vizinhos", "area", "population", "capital", "language", "languages", "neighbors", "neighbours", "flag"],
  states: ["estados", "estado", "provincias", "regioes", "divisoes"],
  places: ["cidades", "cidade", "municipios", "municipio", "lugares"],
  rate: ["cotacao", "cambio", "taxa"],
};
const currencyWords = ["dolar", "dolares", "euro", "euros", "libra", "libras", "iene", "franco", "coroa", "dollar", "pound", "yen"];
const foldWord = (word) => word.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const connectors = new Set(["de", "do", "da", "dos", "das", "no", "na", "em", "of", "the", "in", "o", "a", "os", "as"]);
// Lowercase only, and only before another word: "DE" and "DO" are country codes (Germany, the Dominican Republic).
const isConnector = (word, next) => connectors.has(word) && next !== undefined && !next.startsWith("-");
function fromQuestion(typed) {
  if (!typed.length) return typed;
  const first = foldWord(typed[0]);
  const command = currencyWords.includes(first) ? "rate" : Object.keys(questionWords).find((name) => questionWords[name].includes(first));
  if (!command) return typed;
  const rest = currencyWords.includes(first) ? typed : typed.slice(1);
  let start = 0;
  while (start < rest.length - 1 && isConnector(rest[start], rest[start + 1])) start += 1;
  return [command, ...rest.slice(start)];
}
const commandNames = ["country", "states", "places", "ddd", "rate", "datasets", "export", "mcp", "help"];

/** Levenshtein distance, for "Did you mean" on a mistyped command. */
function distance(a, b) {
  const row = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 1; i <= a.length; i++) {
    let previous = row[0]++;
    for (let j = 1; j <= b.length; j++) {
      const current = row[j];
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, previous + (a[i - 1] === b[j - 1] ? 0 : 1));
      previous = current;
    }
  }
  return row[b.length];
}

async function run({ args: typed, api, loadDataset, readManifest = async () => undefined, loadLookup, version, cwd, stdout, stderr }) {
  // "panorama help country" is "panorama country --help"; "city" is "places"; "--csv" is "--format csv".
  const aliased = typed.length && Object.hasOwn(commandAliases, typed[0].toLowerCase()) ? [commandAliases[typed[0].toLowerCase()], ...typed.slice(1)] : fromQuestion(typed);
  // "ddd de campinas", "states of brazil": the words joining the command to what it is about.
  let skip = 1;
  while (commandNames.includes(aliased[0]) && isConnector(aliased[skip], aliased[skip + 1])) skip += 1;
  const renamed = skip > 1 ? [aliased[0], ...aliased.slice(skip)] : aliased;
  const given = (renamed[0] === "help" && renamed.length > 1 ? [commandAliases[renamed[1].toLowerCase()] ?? renamed[1], "--help", ...renamed.slice(2)] : renamed)
    .flatMap((arg) => arg === "--csv" ? ["--format", "csv"] : [arg]);
  // "--format=csv" means "--format csv".
  const args = given.flatMap((arg) => /^--(format|output|lang|state|limit|from|to)=/.test(arg) ? [arg.slice(0, arg.indexOf("=")), arg.slice(arg.indexOf("=") + 1)] : [arg]);
  // Asked on the arguments as typed, so "--output=-h" is not a request for help (it is refused as a missing value; use ./-h).
  // "-h" right after --format or --output is that option's value, not a request for help.
  const valueOptions = ["--format", "--output", "--lang", "--state", "--limit", "--from", "--to"];
  const asksHelp = given.some((arg, index) => (arg === "--help" || arg === "-h") && !valueOptions.includes(given[index - 1]));
  if (asksHelp && Object.hasOwn(lookupUsage, given[0])) {
    stdout.write(`${lookupUsage[given[0]]}\n`);
    return 0;
  }
  if (!given.length || given[0] === "help" || asksHelp) {
    stdout.write(`${publicCliUsage}\n`);
    return 0;
  }
  if (args[0] === "--version") {
    parseArguments(args, { flags: ["--version"], maxPositionals: 0 });
    if (!version) throw new Error("Package version is unavailable.");
    stdout.write(`${version}\n`);
    return 0;
  }
  if (args[0] === "datasets") {
    const { values, positionals: [id] } = parseArguments(args.slice(1), { flags: ["--json"], maxPositionals: 1 });
    const result = id === undefined ? api.listDatasets() : api.getDataset(id.toLowerCase());
    if (!result) throw new UsageError(`Dataset not found in this package: ${JSON.stringify(id)}. Available: ${api.listDatasets().map((row) => row.id).join(", ")}`);
    if (values["--json"]) stdout.write(`${JSON.stringify(result, null, 2)}\n`);
    else if (Array.isArray(result)) {
      const manifests = await Promise.all(result.map((row) => readManifest(row.id)));
      stdout.write(`${result.map((row, index) => `${row.id} — ${row.name} · ${plural(recordCount(row), "record")} · ${rightsLabel(row, manifests[index])}`).join("\n")}\n`);
    } else stdout.write(`${result.name} (${result.id})\nVersion: ${result.version}\nRecords: ${recordCount(result)}\nImported: ${result.importedAt}\nRights: ${rightsLabel(result, await readManifest(result.id))} · reviewed ${result.rightsReview.reviewedAt}\nSources: ${[...new Set(result.sources.map(sourceLabel))].join(", ")}\nLimitations: ${result.limitations.join(" ")}\n${extraCounts(result)}${result.downloads?.length ? `Spreadsheets: ${result.downloads.join(", ")} (attached to each GitHub release)\n` : ""}`);
    return 0;
  }
  if (args[0] === "export") {
    const { values: options, positionals: [requestedId] } = parseArguments(args.slice(1), { options: ["--format", "--output"], maxPositionals: 1 });
    if (requestedId === undefined) throw new UsageError(`Missing dataset ID for export. Available: ${api.listDatasets().map((row) => row.id).join(", ")}`);
    const dataset = api.getDataset(requestedId.toLowerCase());
    if (!dataset) throw new UsageError(`Dataset not found in this package: ${JSON.stringify(requestedId)}. Available: ${api.listDatasets().map((row) => row.id).join(", ")}`);
    const { id } = dataset;
    // Without --format, a .csv output file means CSV; everything else defaults to JSON.
    const format = options["--format"]?.toLowerCase() ?? (extname(options["--output"] ?? "").toLowerCase() === ".csv" ? "csv" : "json");
    if (format !== "json" && format !== "csv") throw new UsageError(`Unsupported format: ${format}. Choose json or csv.`);
    const output = options["--output"];
    if (typeof loadDataset !== "function") throw new Error("Dataset loader is unavailable in this CLI context.");
    const loaded = await loadDataset(id);
    if (!loaded || !Array.isArray(loaded.records) || loaded.manifest?.id !== id
      || loaded.manifest.contentSha256 !== dataset.contentSha256) {
      throw new Error(`Dataset data and catalog metadata do not match: ${id}`);
    }
    const values = loaded.records;
    const layout = format === "csv" ? csvLayout(values) : undefined;
    // The hash is taken while the export is written; the provenance gets it once the last piece is out.
    const hash = createHash("sha256");
    const pieces = function* () {
      for (const chunk of exportChunks(values, format, layout)) {
        hash.update(chunk, "utf8");
        yield chunk;
      }
    };
    const provenance = {
      formatVersion: "1.2.0",
      dataset,
      snapshotManifest: loaded.manifest,
      export: {
        format,
        // The name only: the sidecar travels with the file, and a full path would reveal the user's directories.
        fileName: output === undefined ? null : basename(output),
        recordCount: values.length,
        exportSha256: null,
        ...(format === "csv" ? {
          encoding: "utf-8",
          delimiter: ",",
          lineEnding: "CRLF",
          header: true,
          columns: layout.columns,
          jsonColumns: layout.jsonColumns,
          nullRepresentation: "empty cell",
          missingFieldRepresentation: "empty cell",
          objectRepresentation: "nested fields as dotted columns, such as codes.iso2",
          arrayRepresentation: "pipe-separated values; a list of records becomes parallel pipe-separated columns (currencies.code, currencies.name); JSON only in the columns listed in jsonColumns",
        } : { encoding: "utf-8", jsonShape: "array of records" }),
      },
    };
    if (output !== undefined) {
      const path = resolve(cwd, output);
      const metadataPath = `${path}.meta.json`;
      const extension = extname(path).toLowerCase();
      if ((extension === ".csv" || extension === ".json") && extension !== `.${format}`) {
        stderr.write(`Warning: writing ${format.toUpperCase()} to a ${extension} file. Use --format ${extension.slice(1)} to match the extension.\n`);
      }
      // A directory in the way would only fail at the rename, after one of the two files was already replaced.
      const [existing, existingMetadata] = await Promise.all([path, metadataPath].map((target) => stat(target).catch(() => undefined)));
      for (const [target, info] of [[path, existing], [metadataPath, existingMetadata]]) {
        if (info?.isDirectory()) throw new Error(`Could not write export: ${target} is a directory. Nothing was changed.`);
      }
      if (existing) stderr.write(`Replacing the existing file ${path}\n`);
      if (existingMetadata) stderr.write(`Replacing the existing file ${metadataPath}\n`);
      // Both files go to temporary names first and are renamed only when both are written, so a failure or Ctrl+C
      // never leaves a truncated export or an export next to a sidecar that describes another file.
      // A random name opened with "wx" never follows a link or overwrites a file someone else placed there.
      const temporary = `.panorama-${randomUUID()}.tmp`;
      try {
        const file = await open(path + temporary, "wx");
        try { for (const chunk of pieces()) await file.write(chunk, null, "utf8"); }
        finally { await file.close(); }
      } catch (error) { await rm(path + temporary, { force: true }); throw new Error(`Could not write export: ${error.message}`, { cause: error }); }
      provenance.export.exportSha256 = hash.digest("hex");
      try { await writeFile(metadataPath + temporary, `${JSON.stringify(provenance, null, 2)}\n`, { encoding: "utf8", flag: "wx" }); }
      catch (error) {
        await Promise.all([rm(path + temporary, { force: true }), rm(metadataPath + temporary, { force: true })]);
        throw new Error(`Could not write the export's provenance (${metadataPath}): ${error.message}. Nothing was changed.`, { cause: error });
      }
      try { await rename(path + temporary, path); }
      catch (error) {
        await Promise.all([rm(path + temporary, { force: true }), rm(metadataPath + temporary, { force: true })]);
        throw new Error(`Could not write export: ${error.message}. Nothing was changed.`, { cause: error });
      }
      try { await rename(metadataPath + temporary, metadataPath); }
      catch (error) {
        await rm(metadataPath + temporary, { force: true });
        throw new Error(`The export was saved to ${path}, but its provenance could not be written (${metadataPath}): ${error.message}`, { cause: error });
      }
      stdout.write(`Export saved: ${path}\nProvenance saved: ${metadataPath}\n`);
    } else {
      // A reader such as `head` may close the pipe before the end: the export did not reach it, so no provenance.
      for (const chunk of pieces()) if (!(await writeOut(stdout, chunk))) return 0;
      const exportSha256 = provenance.export.exportSha256 = hash.digest("hex");
      // A person at a terminal gets one line; a script reading stderr still gets the full provenance JSON.
      if (stderr.isTTY) stderr.write(`Provenance: ${id} ${dataset.version}, ${values.length} records, sha256 ${exportSha256.slice(0, 12)}…. Use --output to save it next to the file.\n`);
      else stderr.write(`${JSON.stringify({ type: "panorama-export-provenance", ...provenance })}\n`);
    }
    return 0;
  }
  if (Object.hasOwn(lookups, args[0])) {
    try { return await lookup(args[0], args.slice(1), { loadLookup, stdout, stderr }); }
    catch (error) { throw error instanceof UsageError ? new UsageError(error.message, `panorama ${args[0]} --help`) : error; }
  }
  if (args[0].startsWith("-")) throw new UsageError(`Unknown option: ${JSON.stringify(args[0])}`);
  const word = args[0].toLowerCase();
  if (Object.hasOwn(commandHints, word)) throw new UsageError(`Unknown command: ${JSON.stringify(args[0])}. ${commandHints[word]}`);
  const near = commandNames.filter((name) => distance(word, name) <= (name.length > 4 ? 2 : 1));
  throw new UsageError(`Unknown command: ${JSON.stringify(args[0])}${near.length ? `. Did you mean "panorama ${near[0]}"?` : ""}`);
}

// Lookups. Each command calls the MCP server's tool of the same question (scripts/panorama-public-mcp.mjs), so the
// CLI and the server resolve "UK", "Brasil", "SP" or "dólar" the same way, and loads only the modules that tool reads:
// "panorama ddd 61" loads the area codes alone, "panorama places BR" one country's places.

const number = (value) => (typeof value === "number" ? value.toLocaleString("en-US", { maximumFractionDigits: 6 }) : "");
const plural = (count, word, many = `${word}s`) => `${number(count)} ${count === 1 ? word : many}`;
const continents = { AF: "Africa", AN: "Antarctica", AS: "Asia", EU: "Europe", NA: "North America", OC: "Oceania", SA: "South America" };
const line = (label, value) => (value === undefined || value === null || value === "" ? "" : `${label}: ${value}\n`);

let requestedDay; // set by "rate <currency> <date>", for the line that answers it
const lookups = {
  country: {
    tool: "get_country", eager: ["countries", "names", "catalog"], options: ["--lang"], positionals: "all", required: "a country code or name, such as BR or Brasil",
    args: ([country], options) => ({ country, language: options["--lang"] }),
    rows: (data) => [data],
    text(data) {
      const { facts = {}, conventions } = data;
      const weekdays = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
      const name = data.localName ?? data.name;
      const capital = facts.capitals?.join(", ") || data.capital;
      const population = facts.population ? `${number(facts.population.value)} (${facts.population.year}, Wikidata)` : "";
      const languages = data.languages?.length ? `${data.languages.join(", ")}${facts.officialLanguages?.length ? ` (official: ${facts.officialLanguages.join(", ")})` : ""}` : "";
      return `${name} · ${data.codes.iso2} · ${data.codes.iso3} · ${data.codes.isoNumeric}${data.flagEmoji ? ` ${data.flagEmoji}` : ""}\n`
        + (data.localName && data.localName !== data.name ? line("English name", data.name) : "")
        + line("Capital", capital) + line("Continent", continents[data.continent] ?? data.continent) + line("Population", population)
        + line("Area", data.areaKm2 ? `${number(data.areaKm2)} km²` : "")
        + line("Currencies", data.currencies?.map((currency) => `${currency.code} (${currency.name})`).join(", "))
        + line("Languages", languages) + line("Calling codes", data.callingCodes?.join(", ")) + line("Internet domain", data.topLevelDomain)
        + line("Postal code format", data.postalCode?.format) + line("Time zones", data.timeZones?.join(", "))
        + line("Driving side", facts.drivingSide) + line("Landlocked", facts.landlocked === undefined ? "" : facts.landlocked ? "yes" : "no")
        + line("Highest point", facts.highestPoint ? `${facts.highestPoint.name ?? "unnamed"}, ${number(facts.highestPoint.elevationM)} m` : "")
        + line("Demonym", facts.demonym)
        + (conventions ? line("UN region", [conventions.subregion?.name, conventions.region?.name].filter(Boolean).join(", "))
          + line("Week", `starts ${weekdays[conventions.week.firstDay - 1]}, weekend ${conventions.week.weekend.map((day) => weekdays[day - 1]).join("-")}`)
          + line("Clock", conventions.hourCycle === "h12" || conventions.hourCycle === "h11" ? "12-hour" : "24-hour")
          + line("Units", `${conventions.measurementSystem}, ${conventions.temperatureUnit}, ${conventions.paperSize} paper`) : "")
        + line("Neighbors", data.neighbours?.length ? data.neighbours.map((item) => `${item.name} (${item.code})`).join(", ") : "none");
    },
  },
  states: {
    tool: "get_states", eager: ["countries", "names", "catalog"], options: ["--lang"], positionals: "all", required: "a country code or name, such as BR",
    args: ([country], options) => ({ country, language: options["--lang"], limit: 500 }),
    rows: (data) => data.divisions,
    text(data) {
      const width = Math.max(0, ...data.divisions.map((row) => (row.isoCode ?? row.code).length));
      return `${data.country.name}: ${plural(data.count, "state or province", "states and provinces")}\n`
        + data.divisions.map((row) => `${(row.isoCode ?? row.code).padEnd(width)}  ${row.localName ?? row.name}${row.capital ? ` · capital ${row.capital}` : ""}${row.biomes ? ` · ${row.biomes.join(", ")}` : ""}\n`).join("");
    },
  },
  places: {
    tool: "find_places", eager: ["countries", "names", "catalog"], options: ["--state", "--limit"], positionals: "first", required: "a country code or name, such as BR",
    args: ([country, name], options) => ({ country, name, state: options["--state"], limit: options["--limit"] }),
    rows: (data) => data.places,
    text(data) {
      const where = data.state ? `${data.state}${data.stateIsoCode ? ` (${data.stateIsoCode})` : ""}, ${data.country.name}` : data.country.name;
      return `${where}: ${plural(data.total, "place")}, largest first${data.places.length < data.total ? ` (showing ${data.places.length})` : ""}\n`
        + data.places.map((place) => `${place.name}${place.state ? `, ${place.state}` : ""} · ${place.population ? `population ${number(place.population)}` : "population unknown"} · ${place.timezone} · ${place.latitude}, ${place.longitude}\n`).join("");
    },
  },
  ddd: {
    tool: "get_area_codes", eager: ["catalog"], options: [], positionals: "all", required: "an area code, a phone number or a state, such as 61 or SP",
    // Digits mean a code or a phone number; anything else is a state.
    args: ([value]) => (/\d/.test(value) ? { code: value } : { state: value }),
    rows: (data) => (data.areaCodes ?? [data]).flatMap(({ areaCode, states }) => states.map((state) => ({ areaCode, ...state }))),
    text(data) {
      const states = (row) => row.states.map((state) => `${state.name} (${state.isoCode ?? state.divisionCode}, ${plural(state.municipalities, "municipality", "municipalities")})`).join(", ");
      if (!data.areaCodes) return `${data.areaCode}: ${states(data)}\n`;
      return `${data.state}: ${plural(data.areaCodes.length, "area code")}\n${data.areaCodes.map((row) => `${row.areaCode}  ${states(row)}\n`).join("")}`;
    },
  },
  rate: {
    tool: "get_exchange_rates", eager: ["catalog"], options: ["--from", "--to"], positionals: "all",
    args: ([typedCurrency], options) => {
      let currency = typedCurrency;
      // "franco suíço" is one name; "USD EUR" is two currencies.
      if (/^[A-Za-z]{3}(?: [A-Za-z]{3})+$/.test(currency ?? "")) throw new UsageError(`One currency at a time: "${currency.split(" ")[0]}", then "${currency.split(" ")[1]}".`);
      // "rate dólar 2026-03-15" (or 15/03/2026): the week up to that day, so the last line is the closing in force on it,
      // the previous business day's on a weekend or holiday.
      // "today", "hoje", "latest": the newest closing, which is what no date means.
      const latest = /(?:^| )(?:today|hoje|latest|now|agora)$/i.exec(currency ?? "");
      if (latest) return { currency: currency.slice(0, latest.index).trim() || undefined, from: options["--from"], to: options["--to"] };
      // "ontem", "yesterday": the day before today on this computer's calendar, as a date.
      const yesterday = /(?:^| )(?:yesterday|ontem)$/i.exec(currency ?? "");
      if (yesterday) {
        const day = new Date(Date.now() - 86_400_000);
        const iso = `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, "0")}-${String(day.getDate()).padStart(2, "0")}`;
        currency = `${currency.slice(0, yesterday.index).trim()} ${iso}`.trim();
      }
      const date = /(?:^| )(?:(\d{4})-(\d{2})-(\d{2})|(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}))$/.exec(currency ?? "");
      if (!date && /(?:^| )[\d/.-]*\d[\d/.-]*$/.test(currency ?? "")) throw new UsageError(`"${/[\d/.-]+$/.exec(currency)[0]}" is not a date. Use YYYY-MM-DD or DD/MM/YYYY, such as 2026-03-15.`);
      if (date && (options["--from"] !== undefined || options["--to"] !== undefined)) throw new UsageError(`Give a date after the currency or --from/--to, not both: "rate ${currency}" is the week up to that day.`);
      if (date) {
        const iso = date[1] ? `${date[1]}-${date[2]}-${date[3]}` : `${date[6]}-${date[5].padStart(2, "0")}-${date[4].padStart(2, "0")}`;
        const day = new Date(`${iso}T00:00:00Z`);
        if (Number.isNaN(day.getTime()) || day.toISOString().slice(0, 10) !== iso) throw new UsageError(`"${date[0].trim()}" is not a date. Use YYYY-MM-DD, such as 2026-03-15.`);
        const weekBefore = new Date(day.getTime() - 6 * 86_400_000).toISOString().slice(0, 10);
        requestedDay = iso;
        return { currency: currency.slice(0, date.index).trim() || undefined, from: weekBefore, to: iso };
      }
      return { currency, from: options["--from"], to: options["--to"] };
    },
    rows: (data) => (Array.isArray(data) ? data : data.quotes),
    text(data) {
      if (Array.isArray(data)) {
        return data.map((quote) => `${quote.baseCurrency}  ${quote.rateSell} BRL (sell) · ${quote.rateBuy} BRL (buy) · PTAX closing of ${quote.referenceDate}\n`).join("")
          + "Rates are reais per 1 unit of the currency, from the newest bulletin in this snapshot, not necessarily today's.\n";
      }
      const { rateSell } = data.summary;
      // A date asked: its answer first, the closing in force that day (the previous business day's on a weekend).
      const inForce = requestedDay && data.quotes.at(-1);
      const weekday = requestedDay && new Date(`${requestedDay}T00:00:00Z`).toLocaleDateString("en-US", { weekday: "long", timeZone: "UTC" });
      return (inForce ? `${data.currency} on ${requestedDay} (${weekday}): ${inForce.rateSell} BRL (sell) · ${inForce.rateBuy} BRL (buy), PTAX closing of ${inForce.referenceDate}${inForce.referenceDate === requestedDay ? "" : requestedDay > data.coverage.to ? ` (the newest in this snapshot; a later bulletin may exist that it does not have)` : " (no bulletin that day)"}\n\nThe week up to it:\n` : "")
        + `${data.currency} in BRL, PTAX closings from ${data.quotes[0].referenceDate} to ${data.quotes.at(-1).referenceDate} (${plural(data.count, "day")})\n`
        + `Sell rate: mean ${rateSell.mean}, min ${rateSell.min}, max ${rateSell.max}, first ${rateSell.first}, last ${rateSell.last}\n`
        + data.quotes.map((quote) => `${quote.referenceDate}  ${quote.rateSell} (sell) · ${quote.rateBuy} (buy)\n`).join("");
    },
  },
};

// The tools' messages name MCP tools and arguments; at the shell they name the commands and options instead.
const inCliWords = (message) => message
  .replace(/; search_countries finds codes\./, ".")
  .replace(/Try search_countries with part of the name\./, "Try the English name or the ISO code.")
  .replace(/or ask find_places with country "([A-Z]{2})" and name "([^"]+)" for the city\./, 'or run "panorama places $1 $2" for the city.')
  .replace(/Ask find_places with country "([A-Z]{2})" and name "([^"]+)"\./, 'Run "panorama places $1 $2".')
  .replace(/Try get_states\./, 'Run "panorama states <country>" for the list.')
  .replace(/use get_states or find_places with country "US" and state "Georgia"/, 'run "panorama places US --state Georgia"')
  .replace(/^(limit|from|to) must/, "--$1 must").replace(/^"(from|to)" must/, "--$1 must")
  .replace(/"from" \(([^)]*)\) is after "to" \(([^)]*)\)/, "--from ($1) is after --to ($2)")
  .replace(/raise limit/g, "raise --limit")
  .replace(/; pass offset \d+ for the next page/, "");

const dropNulls = (value) => JSON.parse(JSON.stringify(value, function (key, inner) { return inner === null && !Array.isArray(this) ? undefined : inner; }));

async function lookup(command, args, { loadLookup, stdout, stderr }) {
  const spec = lookups[command];
  const { values: options, positionals } = parseArguments(args, { flags: ["--json"], options: ["--format", ...spec.options], maxPositionals: Infinity });
  if (options["--json"] && options["--format"]) throw new UsageError("Give --json or --format, not both.");
  const format = options["--json"] ? "json" : options["--format"]?.toLowerCase() ?? "text";
  if (!["text", "json", "csv"].includes(format)) throw new UsageError(`Unsupported format: ${format}. Choose text, json or csv.`);
  if (spec.required && !positionals.length) throw new UsageError(`Missing argument for ${command}: ${spec.required}.`);
  // Words typed without quotes are one value: "panorama country united kingdom", "panorama ddd 21 99999-0000",
  // "panorama rate franco suíço".
  // places takes the country first and the rest as the name to find.
  const values = spec.positionals === "first" ? [positionals[0], positionals.slice(1).join(" ") || undefined] : [positionals.join(" ") || undefined];
  const toolArgs = spec.args(values, { ...options, "--limit": options["--limit"] === undefined ? undefined : Number(options["--limit"]) });
  if (typeof loadLookup !== "function") throw new Error("Lookups are unavailable in this CLI context.");
  const { callTool, api } = await loadLookup(spec.eager);
  const result = await callTool(spec.tool, toolArgs, api);
  // A value that matches nothing is a usage error, like an unknown dataset ID: the message says what to pass.
  if (result.error) throw new UsageError(inCliWords(result.error));
  const answer = dropNulls(result.answer);
  if (answer.note) answer.note = inCliWords(answer.note);
  if (typeof answer.data?.note === "string") answer.data.note = inCliWords(answer.data.note);
  const dates = answer.attribution.map((item) => `${item.dataset} ${item.version}, imported ${item.importedAt.slice(0, 10)}`).join("; ");
  if (format === "json") {
    stdout.write(`${JSON.stringify(answer, null, 2)}\n`);
    return 0;
  }
  if (format === "csv") {
    const rows = spec.rows(answer.data);
    const layout = csvLayout(rows);
    for (const chunk of exportChunks(rows, "csv", layout)) if (!(await writeOut(stdout, chunk))) return 0;
    // As in export: one line for a person at a terminal, the JSON object for a script reading stderr.
    if (stderr.isTTY) stderr.write(`Data: ${dates}.${answer.note ? ` ${answer.note}` : ""}\n`);
    else stderr.write(`${JSON.stringify({ type: "panorama-lookup-provenance", ...(answer.note ? { note: answer.note } : {}), attribution: answer.attribution })}\n`);
    return 0;
  }
  // Some tools put their note inside the data (find_places, get_states); both are shown.
  const notes = [answer.note, answer.data?.note].filter(Boolean).join(" ");
  const footer = `${notes ? `\nNote: ${notes}\n` : "\n"}Data: ${dates}.\nSource: ${sources(answer.attribution.map((item) => item.cite))}\n`;
  await writeOut(stdout, `${spec.text(answer.data)}${footer}`);
  return 0;
}
