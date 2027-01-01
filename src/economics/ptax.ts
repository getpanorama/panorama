// SPDX-License-Identifier: Apache-2.0
import observationsJson from "../../datasets/economics/bcb-ptax/observations.json" with { type: "json" };
import historyJson from "../../datasets/economics/bcb-ptax/history.json" with { type: "json" };
import manifestJson from "../../datasets/economics/bcb-ptax/manifest.json" with { type: "json" };
import type { CurrencyQuote, GlobalDatasetManifest } from "../global/types.js";
import { freezeSnapshot, type DeepReadonly } from "../shared/immutable.js";
import { requireText } from "../shared/input.js";

export const currencyQuotes: DeepReadonly<CurrencyQuote[]> = /* @__PURE__ */ freezeSnapshot(observationsJson as CurrencyQuote[]);
/** Every daily closing in the snapshot, sorted by currency and then date. */
export const currencyQuoteHistory: DeepReadonly<CurrencyQuote[]> = /* @__PURE__ */ freezeSnapshot(historyJson as CurrencyQuote[]);
export const currencyQuotesManifest: DeepReadonly<GlobalDatasetManifest> = /* @__PURE__ */ freezeSnapshot(manifestJson as GlobalDatasetManifest);
export type { CurrencyQuote, GlobalDatasetManifest } from "../global/types.js";
export type { DeepReadonly } from "../shared/immutable.js";
/**
 * Returns the latest PTAX closing (buy and sell rates in BRL, with its reference date) of one currency, or of every currency.
 * @param baseCurrency ISO 4217 code such as `"USD"` (case-insensitive); omit it for all currencies.
 * @returns Frozen quotes; `[]` for a currency the snapshot does not have.
 * @throws {TypeError} When `baseCurrency` is given and is not a string.
 * @example getCurrencyQuotes("USD")[0]?.rateSell
 */
export function getCurrencyQuotes(baseCurrency?: string): DeepReadonly<CurrencyQuote[]> {
  const code = baseCurrency === undefined ? undefined : requireText(baseCurrency, "baseCurrency").toUpperCase();
  return freezeSnapshot(currencyQuotes.filter((quote) => code === undefined || quote.baseCurrency === code));
}

/** Inclusive date range for {@link getCurrencyQuoteHistory}; dates are `YYYY-MM-DD`. */
export interface CurrencyQuoteHistoryOptions {
  readonly from?: string | undefined;
  readonly to?: string | undefined;
}

const isoDate = (value: unknown, parameter: string): string | undefined => {
  if (value === undefined) return undefined;
  if (value instanceof Date) throw new TypeError(`${parameter} must be a YYYY-MM-DD string, such as "2026-01-31"; for a Date, pass date.toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" }), the day in Brasília (toISOString() gives the UTC day, already tomorrow after 21:00 there).`);
  const text = requireText(value, parameter);
  // The round trip rejects dates that do not exist, such as 2026-02-30.
  const time = Date.parse(`${text}T00:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text) || !Number.isFinite(time) || new Date(time).toISOString().slice(0, 10) !== text) {
    throw new RangeError(`${parameter} must be a real date in YYYY-MM-DD format, such as "2026-01-31"; received "${text}".`);
  }
  return text;
};

/**
 * Returns the daily PTAX closings of one currency over the last year, oldest first, optionally within an inclusive date range.
 * Days without a bulletin (weekends, holidays) have no row; nothing is filled in.
 * @param baseCurrency ISO 4217 code such as `"EUR"` (case-insensitive).
 * @param options `from` and `to` as `YYYY-MM-DD`, both inclusive.
 * @returns Frozen quotes; `[]` for an unknown currency, a range with no bulletin, or `from` after `to`.
 * @throws {TypeError} When `baseCurrency`, `from` or `to` is not a string, or `options` is not an object.
 * @throws {RangeError} When `from` or `to` is not a real `YYYY-MM-DD` date.
 * @example getCurrencyQuoteHistory("USD", { from: "2026-12-01", to: "2026-12-31" })
 */
export function getCurrencyQuoteHistory(baseCurrency: string, options: CurrencyQuoteHistoryOptions = {}): DeepReadonly<CurrencyQuote[]> {
  const code = requireText(baseCurrency, "baseCurrency").toUpperCase();
  if (options !== null && options !== undefined && (typeof options !== "object" || Array.isArray(options))) {
    throw new TypeError("options must be an object such as { from: \"2026-12-01\" }");
  }
  // { date } is the usual guess for one day: that is getCurrencyQuote, which also covers weekends and holidays.
  if (options && Object.hasOwn(options, "date")) throw new TypeError(`getCurrencyQuoteHistory takes { from, to }; for one day, use getCurrencyQuote("${code}", date).`);
  const { from: fromOption, to: toOption } = options ?? {};
  const from = isoDate(fromOption, "from");
  const to = isoDate(toOption, "to");
  return freezeSnapshot(currencyQuoteHistory.filter((quote) => quote.baseCurrency === code
    && (from === undefined || quote.referenceDate >= from) && (to === undefined || quote.referenceDate <= to)));
}

/**
 * Returns the PTAX closing in force on a date: that day's, or on a weekend or Brazilian holiday the previous business
 * day's (compare `referenceDate` with the date asked). Covers the history in this snapshot, about the last year.
 * @param baseCurrency ISO 4217 code such as `"USD"` (case-insensitive).
 * @param date `YYYY-MM-DD`. Left out, the newest closing in this snapshot (not necessarily today's).
 * @returns The frozen quote; `undefined` for an unknown currency, or a date before the history starts or after the
 * snapshot's import date (a later bulletin may exist that it does not have: call without a date for its newest).
 * @throws {TypeError} When `baseCurrency` or `date` is not a string.
 * @throws {RangeError} When `date` is not a real `YYYY-MM-DD` date.
 * @example getCurrencyQuote("USD", "2026-03-15")?.referenceDate // "2026-03-13", the Friday before that Sunday
 * @example getCurrencyQuote("USD")?.rateSell // the newest closing's selling rate
 */
export function getCurrencyQuote(baseCurrency: string, date?: string): DeepReadonly<CurrencyQuote> | undefined {
  const code = requireText(baseCurrency, "baseCurrency").toUpperCase();
  const day = isoDate(date, "date") ?? currencyQuotesManifest.importedAt.slice(0, 10);
  // After the import, a later bulletin may exist that this snapshot does not have.
  if (day > currencyQuotesManifest.importedAt.slice(0, 10)) return undefined;
  let found: DeepReadonly<CurrencyQuote> | undefined;
  for (const quote of currencyQuoteHistory) {
    if (quote.baseCurrency !== code || quote.referenceDate > day) continue;
    if (!found || quote.referenceDate > found.referenceDate) found = quote;
  }
  return found;
}
