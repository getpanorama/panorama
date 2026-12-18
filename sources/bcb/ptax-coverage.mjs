// SPDX-License-Identifier: Apache-2.0
/** Currencies the PTAX importer requests: the ones the service itself lists (its `Moedas` resource). */
export const ptaxCurrencies = ["USD", "EUR", "GBP", "JPY", "AUD", "CAD", "CHF", "DKK", "NOK", "SEK"];

/** Manifests written before `queriedCurrencies` asked for this list; ARS and CNY are not published by PTAX. */
const firstQuery = ["USD", "EUR", "GBP", "JPY", "ARS", "CAD", "CHF", "CNY"];
export const queriedCurrencies = (manifest) => manifest.queriedCurrencies ?? firstQuery;

const list = (codes) => codes.length > 1 ? `${codes.slice(0, -1).join(", ")} and ${codes.at(-1)}` : codes.join("");

export function missingCurrencies(observations, queried) {
  const observed = new Set(observations.map((row) => row.baseCurrency));
  return queried.filter((code) => !observed.has(code)).sort();
}

/** Exact note the manifest must carry for currencies without a bulletin; empty when coverage is complete. */
export function missingCurrencyNote(observations, queried) {
  const missing = missingCurrencies(observations, queried);
  return missing.length ? `${list(missing)} ${missing.length > 1 ? "have" : "has"} no observations in this snapshot.` : "";
}

export function coverageLimitation(observations, queried) {
  return [
    `${queried.length} currencies were queried; ${observations.length} have a closing bulletin in the retrieval window: ${list(observations.map((row) => row.baseCurrency).sort())}.`,
    missingCurrencyNote(observations, queried),
    "Dates may differ by currency and non-business days have no bulletin.",
  ].filter(Boolean).join(" ");
}
