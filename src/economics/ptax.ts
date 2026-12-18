// SPDX-License-Identifier: Apache-2.0
import observationsJson from "../../datasets/economics/bcb-ptax/observations.json" with { type: "json" };
import manifestJson from "../../datasets/economics/bcb-ptax/manifest.json" with { type: "json" };
import type { CurrencyQuote, GlobalDatasetManifest } from "../global/types.js";
import { freezeSnapshot, type DeepReadonly } from "../shared/immutable.js";
import { requireText } from "../shared/input.js";

export const currencyQuotes = freezeSnapshot(observationsJson as CurrencyQuote[]);
export const currencyQuotesManifest = freezeSnapshot(manifestJson as GlobalDatasetManifest);
export type { CurrencyQuote, GlobalDatasetManifest } from "../global/types.js";
/** Returns snapshot PTAX rates for a currency code (or all available currencies). */
export function getCurrencyQuotes(baseCurrency?: string): DeepReadonly<CurrencyQuote[]> {
  const code = baseCurrency === undefined ? undefined : requireText(baseCurrency, "baseCurrency").toUpperCase();
  return freezeSnapshot(currencyQuotes.filter((quote) => code === undefined || quote.baseCurrency === code));
}
