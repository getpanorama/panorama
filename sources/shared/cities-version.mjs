// SPDX-License-Identifier: Apache-2.0
import { createHash } from "node:crypto";

/**
 * The cities dataset's version follows its places, its divisions and, once present, the division facts (left out when
 * null, so versions from before the fact files keep their hash).
 */
export function citiesVersionHash({ contentSha256, divisionsSha256, factsSha256 = null }) {
  return createHash("sha256").update(JSON.stringify({ contentSha256, divisionsSha256, ...(factsSha256 ? { factsSha256 } : {}) })).digest("hex");
}
