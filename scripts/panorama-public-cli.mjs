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
  panorama --version
  panorama --help

Without installing, type "npx @getpanorama/data" instead of "panorama" (plain "npx panorama" is someone else's package).
Only the datasets bundled in this package are used. Run "panorama datasets <id>" for sources, rights and limitations.`;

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
    if (Array.isArray(value)) return quote(value.join("|"));
    // A Wikipedia title anyone can edit must not run as a formula in a spreadsheet; codes such as "+55" stay as they are.
    if (column === "title" && /^[=+\-@\t\r]/.test(String(value))) return quote(`'${value}`);
    return quote(String(value));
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

class UsageError extends Error {}

/** Plain words for the rights review; the raw status and attribution stay in --json and in the sidecar. */
const rightsLabel = ({ rightsReview: { status }, attribution }) => status === "conditional" ? `attribution ${attribution === "recommended" ? "recommended" : "required"}` : status === "open" ? "open" : status;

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
    if (!flags.includes(argument) && !options.includes(argument)) throw new UsageError(`Unknown option: ${JSON.stringify(argument)}`);
    if (Object.hasOwn(values, argument)) throw new UsageError(`Option given more than once: ${argument}`);
    if (flags.includes(argument)) {
      values[argument] = true;
      continue;
    }
    const value = args[index + 1];
    if (!value || value.startsWith("-")) {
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
    stderr.write(`${error instanceof UsageError ? `${error.message}\nRun "panorama --help" for usage.` : `Error: ${error.message}`}\n`);
    return error instanceof UsageError ? 2 : 1;
  }
}

async function run({ args: given, api, loadDataset, version, cwd, stdout, stderr }) {
  // "--format=csv" means "--format csv".
  const args = given.flatMap((arg) => /^--(format|output)=/.test(arg) ? [arg.slice(0, arg.indexOf("=")), arg.slice(arg.indexOf("=") + 1)] : [arg]);
  // Asked on the arguments as typed, so "--output=-h" is not a request for help (it is refused as a missing value; use ./-h).
  // "-h" right after --format or --output is that option's value, not a request for help.
  const asksHelp = given.some((arg, index) => (arg === "--help" || arg === "-h") && given[index - 1] !== "--format" && given[index - 1] !== "--output");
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
    else if (Array.isArray(result)) stdout.write(`${result.map((row) => `${row.id} — ${row.name} · ${recordCount(row)} · ${rightsLabel(row)}`).join("\n")}\n`);
    else stdout.write(`${result.name} (${result.id})\nVersion: ${result.version}\nRecords: ${recordCount(result)}\nImported: ${result.importedAt}\nRights: ${rightsLabel(result)} · reviewed ${result.rightsReview.reviewedAt}\nSources: ${result.sources.map((source) => source.name).join(", ")}\nLimitations: ${result.limitations.join(" ")}\n${extraCounts(result)}${result.downloads?.length ? `Spreadsheets: ${result.downloads.join(", ")} (attached to each GitHub release)\n` : ""}`);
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
  throw new UsageError(`Unknown ${args[0].startsWith("-") ? "option" : "command"}: ${JSON.stringify(args[0])}`);
}
