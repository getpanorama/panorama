// SPDX-License-Identifier: Apache-2.0
// Time and memory budgets for the common first calls, each measured in a fresh child process so module caches and
// other tests do not blur the numbers. The budgets catch a regression of several times (a light subpath that starts
// loading every place, a cache that keeps a copy per call), not small drifts. How they were chosen: each scenario was
// measured on a 16-core Linux machine with Node.js 26 (best of 3 runs, three times, 2026-12-29; the numbers are in the
// comments below). Heap budgets are about 4x the heap kept, rounded up; time budgets are at least 200 ms, far above 4x,
// because a first import is mostly disk and module parsing and a shared CI runner with a cold cache is many times
// slower. Each check takes the best of 3 runs, since noise only adds. Heap is measured after a forced garbage
// collection: what the calls keep, not what they allocated on the way. Set PANORAMA_PERF_REPORT=1 to print the numbers.
import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const mcp = pathToFileURL(resolve(root, "scripts/panorama-public-mcp.mjs")).href;
const dist = pathToFileURL(resolve(root, "dist-public")).href;

/** Runs `code` in a new Node.js process; returns the milliseconds it took and the heap it kept, in MB. */
function measure(code) {
  const script = `
    globalThis.gc(); const heapBefore = process.memoryUsage().heapUsed; const started = performance.now();
    ${code}
    const ms = performance.now() - started; globalThis.gc();
    process.stdout.write(JSON.stringify({ ms, heapMB: (process.memoryUsage().heapUsed - heapBefore) / 1e6 }));
  `;
  const result = spawnSync(process.execPath, ["--expose-gc", "--no-warnings", "--input-type=module", "-e", script], {
    cwd: root, encoding: "utf8", timeout: 120_000, killSignal: "SIGKILL",
  });
  assert.equal(result.status, 0, result.stderr);
  return JSON.parse(result.stdout);
}

// [name, code, budget in ms, budget in MB of heap kept]. Measured: ms / MB (see the header).
const scenarios = [
  // 3 ms / 0.6 MB: the catalog only.
  ["root import and listDatasets", `const m = await import("@getpanorama/data"); m.listDatasets();`, 200, 3],
  // 7 to 10 ms / 1.1 MB: the 250 country records.
  ["global/countries and getCountry", `const m = await import("@getpanorama/data/global/countries"); m.getCountry("BR");`, 250, 5],
  // 6 ms / 1.0 MB: one name file and the code table, no country records.
  ["global/names getCountryName by alpha-3", `const m = await import("@getpanorama/data/global/names"); await m.getCountryName("BRA", "pt-BR");`, 200, 4],
  // 5 ms / 0.8 MB: the country facts.
  ["global/facts getCountryFacts", `const m = await import("@getpanorama/data/global/facts"); m.getCountryFacts("BR");`, 200, 4],
  // 14 to 16 ms / 4.4 MB: Brazil's places only (every place at once is about 200 MB).
  ["loadCities for one country", `const m = await import("@getpanorama/data/global/cities/load"); await m.loadCities("BR");`, 400, 18],
  // 36 ms / 7.5 MB: the MCP server answering one place lookup through the per-country loader.
  ["MCP find_places for one place", `
    const { runPublicMcp } = await import(${JSON.stringify(mcp)});
    const { Readable, Writable } = await import("node:stream");
    const message = { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "find_places", arguments: { country: "BR", name: "Campinas", limit: 1 } } };
    let text = "";
    const output = new Writable({ write(chunk, _encoding, done) { text += chunk; done(); } });
    await runPublicMcp({ load: (path) => import(${JSON.stringify(dist)} + "/" + path), version: "0", input: Readable.from([JSON.stringify(message) + "\\n"]), output });
    if (!text.includes("Campinas")) throw new Error(text);`, 1000, 30],
];

for (const [name, code, budgetMs, budgetMB] of scenarios) {
  test(`budget: ${name}`, () => {
    const runs = Array.from({ length: 3 }, () => measure(code));
    // The fastest run for time (scheduling noise only adds) and the smallest for memory.
    const ms = Math.min(...runs.map((run) => run.ms));
    const heapMB = Math.min(...runs.map((run) => run.heapMB));
    if (process.env.PANORAMA_PERF_REPORT) console.log(`${name}: ${ms.toFixed(1)} ms, ${heapMB.toFixed(2)} MB`);
    assert.ok(ms <= budgetMs, `${name} took ${ms.toFixed(0)} ms; budget ${budgetMs} ms`);
    assert.ok(heapMB <= budgetMB, `${name} kept ${heapMB.toFixed(1)} MB of heap; budget ${budgetMB} MB`);
  });
}
