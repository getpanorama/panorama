// SPDX-License-Identifier: Apache-2.0
import { appendFileSync } from "node:fs";

export async function load(url, context, nextLoad) {
  if (url.includes("/datasets/") && /\/(?:countries|cities|observations|works)\.json(?:\?|$)/.test(url)) {
    appendFileSync(process.env.PANORAMA_IMPORT_LOG, `${url}\n`);
  }
  return nextLoad(url, context);
}
