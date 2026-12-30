// SPDX-License-Identifier: Apache-2.0
import test from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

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
    assert.ok(listing.split("\n").some((line) => line.startsWith(`${dataset.id} `) && line.includes(`· ${records} ·`)), dataset.id);
    assert.match(invoke(["datasets", dataset.id]).stdout, new RegExp(`^Records: ${records}$`, "m"));
  }
});

test("the rights label follows each dataset's attribution terms", () => {
  const listing = invoke(["datasets"]).stdout.split("\n");
  assert.ok(listing.some((line) => line.startsWith("br-biomes ") && line.endsWith("· attribution recommended")));
  assert.ok(listing.some((line) => line.startsWith("bcb-ptax ") && line.endsWith("· attribution required")));
  assert.match(invoke(["datasets", "br-biomes"]).stdout, /^Rights: attribution recommended · reviewed /m);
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
