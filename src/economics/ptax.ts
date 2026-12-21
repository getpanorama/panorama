// SPDX-License-Identifier: Apache-2.0
import observationsJson from "../../datasets/economics/bcb-ptax/observations.json" with { type: "json" };
import historyJson from "../../datasets/economics/bcb-ptax/history.json" with { type: "json" };
import manifestJson from "../../datasets/economics/bcb-ptax/manifest.json" with { type: "json" };
import type { CurrencyQuote, GlobalDatasetManifest } from "../global/types.js";
import { freezeSnapshot, type DeepReadonly } from "../shared/immutable.js";
import { requireText } from "../shared/input.js";

export const currencyQuotes = freezeSnapshot(observationsJson as CurrencyQuote[]);
/** Every daily closing in the snapshot, sorted by currency and then date. */
export const currencyQuoteHistory = freezeSnapshot(historyJson as CurrencyQuote[]);
export const currencyQuotesManifest = freezeSnapshot(manifestJson as GlobalDatasetManifest);
export type { CurrencyQuote, GlobalDatasetManifest } from "../global/types.js";
/** Returns the latest PTAX closing of a currency code (or of every available currency). */
export function getCurrencyQuotes(baseCurrency?: string): DeepReadonly<CurrencyQuote[]> {
  const code = baseCurrency === undefined ? undefined : requireText(baseCurrency, "baseCurrency").toUpperCase();
  return freezeSnapshot(currencyQuotes.filter((quote) => code === undefined || quote.baseCurrency === code));
}

/** Inclusive date range for {@link getCurrencyQuoteHistory}; dates are `YYYY-MM-DD`. */
export interface CurrencyQuoteHistoryOptions {
  readonly from?: string;
  readonly to?: string;
}

const isoDate = (value: unknown, parameter: string): string | undefined => {
  if (value === undefined) return undefined;
  const text = requireText(value, parameter);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) throw new RangeError(`${parameter} must be a date in YYYY-MM-DD format; received "${text}".`);
  return text;
};

/** Returns the daily PTAX closings of one currency, oldest first, optionally within an inclusive date range. */
export function getCurrencyQuoteHistory(baseCurrency: string, options: CurrencyQuoteHistoryOptions = {}): DeepReadonly<CurrencyQuote[]> {
  const code = requireText(baseCurrency, "baseCurrency").toUpperCase();
  const from = isoDate(options.from, "from");
  const to = isoDate(options.to, "to");
  return freezeSnapshot(currencyQuoteHistory.filter((quote) => quote.baseCurrency === code
    && (from === undefined || quote.referenceDate >= from) && (to === undefined || quote.referenceDate <= to)));
}
