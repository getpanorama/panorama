// SPDX-License-Identifier: Apache-2.0
// Every public function, fed odd inputs, keeps the documented contract: it returns a frozen value, `undefined` or a
// primitive, or it fails with a TypeError or RangeError (a promise rejects with one). Never another error, never a
// mutable result. One test for a whole class of bugs that audits kept finding one function at a time.
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const packageJson = JSON.parse(await readFile(resolve(root, "package.json"), "utf8"));
const subpaths = Object.keys(packageJson.exports).filter((path) => !path.includes("*") && !path.endsWith(".json") && !path.endsWith(".svg"));

const odd = [undefined, null, "", "   ", "BR", "br", " BR ", "BRA", "076", 76, "xx", "BR-SP", "SP", "pt-BR", "pt_br", "zh-Hant-TW",
  "en-x-test", "Côte d'Ivoire", "ıran", "Ｂｒａｚｉｌ", "2026-12-01", "2026-02-30", "x".repeat(10_000), "\u0000", "__proto__",
  "constructor", "%", "*", true, 0, -1, NaN, {}, [], ["BR"], { countryCode: "BR" }, () => "BR", Symbol("x")];
const second = [undefined, null, "BR", "pt-BR", "xx", {}, { locale: "pt-BR" }, { locale: "xx" }, { from: "2026-12-01" }, { from: 1 }, "2026-12-01", 3];

const isFrozenDeep = (value, seen = new Set()) => {
  if (value === null || typeof value !== "object" || seen.has(value)) return true;
  seen.add(value);
  if (!Object.isFrozen(value)) return false;
  return Object.values(value).slice(0, 50).every((item) => isFrozenDeep(item, seen));
};

test("every public function keeps its input contract on odd arguments", async () => {
  const problems = [];
  for (const subpath of subpaths) {
    const module = await import(`@getpanorama/data${subpath === "." ? "" : subpath.slice(1)}`);
    for (const [name, fn] of Object.entries(module)) {
      if (typeof fn !== "function") continue;
      const arities = fn.length >= 2 ? second : [undefined];
      for (const first of odd) {
        for (const other of arities) {
          const label = `${subpath} ${name}(${String(typeof first === "symbol" ? "Symbol" : JSON.stringify(first) ?? first).slice(0, 30)}, ${JSON.stringify(other)})`;
          const started = performance.now();
          try {
            const result = await fn(first, other);
            // A fresh copy may be mutable; shared data may not: changing what one call returned must not change the next.
            if (result !== null && typeof result === "object" && !isFrozenDeep(result)) {
              const before = JSON.stringify(await fn(first, other));
              try { Object.assign(result, { __probe: 1 }); if (Array.isArray(result)) result.length = 0; } catch { /* frozen part */ }
              if (JSON.stringify(await fn(first, other)) !== before) problems.push(`${label}: a mutation of the result leaks into later calls`);
            }
          } catch (error) {
            if (!(error instanceof TypeError || error instanceof RangeError)) problems.push(`${label}: ${error?.constructor?.name}: ${String(error?.message).slice(0, 120)}`);
            else if (/Cannot read properties|is not a function|is not iterable|undefined/.test(error.message) && !/must|expected|should|is not a string|Use /.test(error.message)) problems.push(`${label}: internal TypeError leaked: ${error.message.slice(0, 120)}`);
          }
          if (performance.now() - started > 2000) problems.push(`${label}: took ${Math.round(performance.now() - started)} ms`);
        }
      }
    }
  }
  // One line per function is enough to act on.
  const byFunction = new Map(problems.map((problem) => [problem.split("(")[0], problem]));
  assert.deepEqual([...byFunction.values()], []);
});
