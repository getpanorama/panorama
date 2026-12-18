// SPDX-License-Identifier: Apache-2.0
/** Keep a dataset version stable for identical payloads and bump its patch when data changes. */
export function nextDatasetVersion(previousManifest, nextContentSha256) {
  if (!previousManifest) return "0.1.0";
  if (previousManifest.contentSha256 === nextContentSha256) return previousManifest.datasetVersion;
  const match = /^(\d+)\.(\d+)\.(\d+)$/.exec(previousManifest.datasetVersion ?? "");
  if (!match) throw new Error(`Invalid previous dataset version: ${previousManifest.datasetVersion}`);
  return `${match[1]}.${match[2]}.${Number(match[3]) + 1}`;
}
