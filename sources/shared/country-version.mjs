// SPDX-License-Identifier: Apache-2.0
import { createHash } from "node:crypto";

const sha256 = (value) => createHash("sha256").update(value).digest("hex");

/** The countries dataset ships three files; its version follows all of them: records, flag images and boundaries. */
export function countryVersionHash({ contentSha256, flagImageAssetsSha256 = null, boundariesSha256 = null }) {
  return sha256(JSON.stringify({ contentSha256, flagImageAssetsSha256, boundariesSha256 }));
}

/** SHA-256 of a snapshot as the manifests record it: of its JSON text without the trailing newline. */
export const snapshotSha256 = (value) => sha256(JSON.stringify(value));
