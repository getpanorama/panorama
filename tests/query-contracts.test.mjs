// SPDX-License-Identifier: Apache-2.0
import test from "node:test";
import assert from "node:assert/strict";
import * as all from "@getpanorama/data/all";

test("country queries accept Panorama IDs, ISO codes and surrounding whitespace in every domain", () => {
  for (const code of new Set(all.europeanRegionalPopulation.map((row) => row.countryCode))) {
    const country = all.getCountry(code);
    const expected = all.europeanRegionalPopulation.filter((row) => row.countryId === country.id);
    for (const identifier of [country.id, ` ${country.id} `, code, code.toLowerCase(), country.codes.iso3]) {
      assert.deepEqual(all.getEuropeanRegionalPopulation(identifier), expected, identifier);
    }
  }
  const brazil = all.getCountry("BR");
  assert.deepEqual(all.getCitiesByCountry(brazil.id), all.getCitiesByCountry("bra"));
});

test("European query resolves the NUTS country prefix where it differs from ISO", () => {
  const greece = all.getEuropeanRegionalPopulation("GR");
  assert.ok(greece.length > 0);
  assert.deepEqual(all.getEuropeanRegionalPopulation("EL"), greece);
  assert.deepEqual(all.getEuropeanRegionalPopulation(""), []);
  assert.deepEqual(all.getEuropeanRegionalPopulation("DE21"), [], "NUTS2 codes are not part of this snapshot");
});

test("an empty filter is an unknown value, not a request for every record", () => {
  assert.equal(all.getCurrencyQuotes().length, all.currencyQuotes.length);
  assert.deepEqual(all.getCurrencyQuotes(" "), []);
  assert.equal(all.getCountry(""), undefined);
});

test("missing or non-text arguments fail with the parameter name", () => {
  const calls = {
    identifier: [all.getCountry, all.getCitiesByCountry],
    query: [all.searchCountries],
    id: [all.getDataset],
  };
  for (const [parameter, functions] of Object.entries(calls)) {
    for (const call of functions) {
      for (const value of [undefined, null, 76, {}]) {
        assert.throws(() => call(value), { name: "TypeError", message: new RegExp(`^${parameter} must be a string`) });
      }
    }
  }
  assert.throws(() => all.getEuropeanRegionalPopulation(null), /identifier must be a string; received null/);
  assert.throws(() => all.getCurrencyQuotes(null), /baseCurrency must be a string/);
});
