// SPDX-License-Identifier: Apache-2.0
import test from "node:test";
import assert from "node:assert/strict";
import {
  europeanRegionalPopulation,
  europeanRegionalPopulationManifest,
  getEuropeanRegionalPopulation,
} from "../dist-public/src/europe/index.js";

test("Eurostat query returns NUTS3 observations by exact code and parent country", () => {
  const munich = getEuropeanRegionalPopulation("DE212");
  assert.equal(munich.length, 1);
  assert.equal(munich[0].regionName, "München, Kreisfreie Stadt");
  assert.equal(munich[0].countryCode, "DE");
  assert.equal(munich[0].referencePeriod, "2025");
  assert.ok(getEuropeanRegionalPopulation("DE").length > 30);
  assert.deepEqual(getEuropeanRegionalPopulation("not-a-country-or-region"), []);
});

test("Eurostat snapshots preserve status, zero-valued areas and snapshot identity", () => {
  assert.equal(europeanRegionalPopulationManifest.id, "eurostat-nuts3-population");
  assert.equal(europeanRegionalPopulationManifest.counts.regions, europeanRegionalPopulation.length);
  assert.match(europeanRegionalPopulationManifest.contentSha256, /^[a-f0-9]{64}$/);
  assert.ok(europeanRegionalPopulation.some((row) => row.observationStatus !== null));
  assert.ok(europeanRegionalPopulation.some((row) => row.regionCode === "NO0B1" && row.value === 0));
});

test("regional query results are frozen views that preserve snapshot record identity", () => {
  const first = getEuropeanRegionalPopulation("DE212");
  assert.ok(Object.isFrozen(first));
  assert.ok(Object.isFrozen(first[0]));
  assert.equal(first[0], europeanRegionalPopulation.find((row) => row.regionCode === "DE212"));
  assert.throws(() => { first[0].regionName = "mutated"; }, TypeError);
  assert.equal(getEuropeanRegionalPopulation("DE212")[0].regionName, "München, Kreisfreie Stadt");
});
