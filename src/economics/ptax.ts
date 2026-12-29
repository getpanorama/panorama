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
  const { from: fromOption, to: toOption } = options ?? {};
  const from = isoDate(fromOption, "from");
  const to = isoDate(toOption, "to");
  return freezeSnapshot(currencyQuoteHistory.filter((quote) => quote.baseCurrency === code
    && (from === undefined || quote.referenceDate >= from) && (to === undefined || quote.referenceDate <= to)));
}
