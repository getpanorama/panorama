// SPDX-License-Identifier: Apache-2.0
const reviewedFields = ["redistribution", "rightsReview", "packageFiles"];

const declaredTerms = (manifest) => JSON.stringify((manifest.sources ?? [manifest.source])
  .map(({ name, license, licenseUrl, termsUrl }) => [name, license, licenseUrl, termsUrl]));

/**
 * Carry the human-reviewed distribution fields into a regenerated manifest, unchanged and with their original
 * review date. A review covers specific source terms, so an import that declares other terms must stop.
 */
export function withDistributionMetadata(previousManifest, manifest) {
  if (!previousManifest) return manifest;
  const reviewed = Object.fromEntries(reviewedFields
    .filter((field) => Object.hasOwn(previousManifest, field))
    .map((field) => [field, previousManifest[field]]));
  if (Object.keys(reviewed).length && declaredTerms(previousManifest) !== declaredTerms(manifest)) {
    throw new Error(`${manifest.id}: source terms differ from the reviewed manifest; review the rights and update the manifest before importing.`);
  }
  return { ...manifest, ...reviewed };
}
