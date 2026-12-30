// SPDX-License-Identifier: Apache-2.0
import { appendFileSync } from "node:fs";

export async function load(url, context, nextLoad) {
  if (url.endsWith("/src/global/country-records.json") || url.includes("/datasets/") && /\/(?:countries|boundaries|cities|divisions|observations|history|works|news|area-codes|biomes|states|facts|conventions|division-facts\/[A-Z]{2}|(?:fact|division)-names\/[A-Za-z0-9-]+|(?:divisions-)?by-country\/[A-Z]{2}|(?:currency-|language-)?names\/[A-Za-z0-9-]+)\.json(?:\?|$)/.test(url)) {
    appendFileSync(process.env.PANORAMA_IMPORT_LOG, `${url}\n`);
  }
  return nextLoad(url, context);
}
