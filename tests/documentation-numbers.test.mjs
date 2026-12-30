// SPDX-License-Identifier: Apache-2.0
// The same counts are written by hand in several documents and used to go stale one file at a time. This test reads
// every count those documents state and compares it with the data, so a stale number fails the build.
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const packageJson = JSON.parse(await readFile(resolve(root, "package.json"), "utf8"));
// Shipped documents plus the AI guide and the spreadsheet notes; the changelog records past numbers on purpose.
const documents = [...packageJson.files.filter((path) => /\.(md|txt)$/.test(path) && !path.startsWith("LICENSES/")), "docs/agents.md", "downloads/LEIA-ME.md"]
  .filter((path, index, all) => path !== "CHANGELOG.md" && all.indexOf(path) === index && existsSync(resolve(root, path)));

const { countries } = await import("@getpanorama/data/global/countries");
const { administrativeDivisions, citiesManifest } = await import("@getpanorama/data/global/cities");
const { countryNameLocales } = await import("@getpanorama/data/global/names");
const { countryBoundaries } = await import("@getpanorama/data/global/boundaries");
const { currencyQuotesManifest } = await import("@getpanorama/data/economics/ptax");
const { areaCodes } = await import("@getpanorama/data/brazil/area-codes");
const { europeanRegionalPopulation } = await import("@getpanorama/data/europe");
const { wikipediaTrendLanguages } = await import("@getpanorama/data/trends");

// Each pattern captures one count; `expected` lists what it may be (a phrase like "N languages" can mean names or editions).
const claims = [
  [/(\d[\d,.]*) countries and territories/g, [countries.length]],
  [/(\d[\d,.]*) places\b/g, [citiesManifest.counts.places]],
  [/(?<!admin-)(\d[\d,.]*) states and provinces/g, [administrativeDivisions.length]],
  [/names in (\d+) languages/g, [countryNameLocales.length]],
  [/(\d+) languages/g, [countryNameLocales.length, wikipediaTrendLanguages.length]],
  [/(\d+) (?:Wikipedia )?editions/g, [wikipediaTrendLanguages.length]],
  [/outlines for (\d+)/g, [countryBoundaries.length]],
  [/(\d+) (?:area codes|DDDs)/g, [areaCodes.length]],
  [/(\d[\d,.]*) European regions/g, [europeanRegionalPopulation.length]],
  [/(\d+) currencies/g, [currencyQuotesManifest.counts.currencies, countryNameLocales.length]],
];

test("every count stated in the documents matches the data", async () => {
  const stale = [];
  for (const path of documents) {
    const lines = (await readFile(resolve(root, path), "utf8")).split("\n");
    lines.forEach((line, index) => {
      for (const [pattern, expected] of claims) {
        for (const match of line.matchAll(pattern)) {
          const value = Number(match[1].replace(/[,.]/g, ""));
          if (!expected.includes(value)) stale.push(`${path}:${index + 1}: "${match[0]}" (data: ${expected.join(" or ")})`);
        }
      }
    });
  }
  assert.deepEqual(stale, []);
});
