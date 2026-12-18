// SPDX-License-Identifier: Apache-2.0
import { readdir, readFile } from "node:fs/promises";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");

async function findManifests(directory) {
  let entries;
  try {
    entries = await readdir(directory, { withFileTypes: true });
  } catch (error) {
    if (error && typeof error === "object" && "code" in error && error.code === "ENOENT") return [];
    throw error;
  }

  const nested = await Promise.all(entries.map(async (entry) => {
    const entryPath = join(directory, entry.name);
    if (entry.isDirectory()) return findManifests(entryPath);
    return entry.isFile() && entry.name === "manifest.json" ? [entryPath] : [];
  }));
  return nested.flat();
}

/** Find datasets that are not explicitly cleared for inclusion in a public package. */
export async function findBlockedPackageDatasets(distDirectory) {
  const datasetDirectory = join(distDirectory, "datasets");
  const manifests = await findManifests(datasetDirectory);
  const blocked = [];

  if (manifests.length === 0) {
    return [{ id: "package-datasets", path: "datasets/ (no manifests found)", reasons: ["no dataset manifests found"] }];
  }

  for (const manifestPath of manifests) {
    let manifest;
    try {
      manifest = JSON.parse(await readFile(manifestPath, "utf8"));
    } catch (error) {
      throw new Error(`Cannot read dataset manifest ${manifestPath}: ${error.message}`, { cause: error });
    }

    const id = manifest.id ?? "unknown dataset";
    const path = relative(distDirectory, manifestPath);
    const reasons = [];
    const rightsStatus = manifest.rightsReview?.status;
    const publishableStatuses = new Set(["approved", "conditional"]);

    if (typeof manifest.id !== "string" || !manifest.id.trim()) reasons.push("missing dataset id");
    if (typeof manifest.name !== "string" || !manifest.name.trim()) reasons.push("missing dataset name");
    if (!manifest.source && (!Array.isArray(manifest.sources) || manifest.sources.length === 0)) reasons.push("missing source declaration");
    const declaredSources = manifest.sources ?? (manifest.source ? [manifest.source] : []);
    if (declaredSources.some((source) => typeof source.license !== "string"
      || !source.license.trim()
      || ["unknown", "unspecified", "not specified", "n/a", "unlicensed"].includes(source.license.trim().toLowerCase()))) {
      reasons.push("one or more sources have an unknown or missing license");
    }
    if (!manifest.counts || typeof manifest.counts !== "object") reasons.push("missing dataset counts");
    if (typeof manifest.contentSha256 !== "string" || !/^[a-f0-9]{64}$/i.test(manifest.contentSha256)) reasons.push("missing or invalid content SHA-256");

    const legacyStatuses = [manifest.status, manifest.license?.status, manifest.source?.licenseStatus, manifest.redistribution?.status];
    const blockedLegacy = legacyStatuses.some((status) => ["review-required-before-publication", "review-required", "unknown", "prohibited"].includes(status));
    if (blockedLegacy) reasons.push("legacy license status blocks distribution");

    if (rightsStatus !== undefined) {
      if (!publishableStatuses.has(rightsStatus)) reasons.push(`rights review status is ${String(rightsStatus)}`);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(manifest.rightsReview?.reviewedAt ?? "")) reasons.push("missing rights review date");
      if (!Array.isArray(manifest.rightsReview?.evidence) || manifest.rightsReview.evidence.length === 0) reasons.push("missing rights review evidence");
      for (const field of ["reviewMethod", "scope", "note"]) {
        if (typeof manifest.rightsReview?.[field] !== "string" || !manifest.rightsReview[field].trim()) reasons.push(`missing rights review ${field}`);
      }
    } else {
      const conditionalLegacy = legacyStatuses.includes("confirmed-with-conditions");
      if (!blockedLegacy && !conditionalLegacy) reasons.push("missing explicit dataset rights review");
    }

    if (reasons.length) blocked.push({ id, path, reasons });
  }

  return blocked.sort((a, b) => a.path.localeCompare(b.path));
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const distDirectory = resolve(process.argv[2] ?? join(projectRoot, "dist"));
  const blocked = await findBlockedPackageDatasets(distDirectory);
  if (blocked.length) {
    console.error("Package blocked: one or more datasets are not cleared for public distribution.");
    for (const dataset of blocked) console.error(`- ${dataset.id} (${dataset.path}): ${dataset.reasons.join("; ")}`);
    console.error("Review each dataset's terms and manifest before creating a package artifact.");
    process.exitCode = 1;
  } else {
    console.log("Package dataset license gate passed.");
  }
}
