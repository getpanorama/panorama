// SPDX-License-Identifier: Apache-2.0
import { readdir, readFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const datasetsRoot = join(root, "datasets");
const rightsStatuses = new Set(["approved", "conditional", "review-required", "prohibited", "unknown"]);
const values = {
  status: new Set(["confirmed-with-conditions", "review-required-before-publication"]),
  localUse: new Set(["allowed", "review-required"]),
  sourceAccess: new Set(["public-no-auth", "authenticated", "review-required"]),
  redistributeOriginal: new Set(["allowed-with-conditions", "not-allowed", "review-required"]),
  redistributeAdapted: new Set(["allowed-with-conditions", "not-allowed", "review-required"]),
  commercialUse: new Set(["allowed-with-conditions", "not-allowed", "review-required"]),
  attribution: new Set(["required", "recommended", "not-required", "review-required"]),
  shareAlike: new Set(["required", "not-required", "review-required"]),
};

function fail(message) {
  console.error(`Dataset redistribution validation failed: ${message}`);
  process.exitCode = 1;
}

async function walk(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const nested = await Promise.all(entries.map(async (entry) => {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) return walk(path);
    return entry.isFile() && entry.name === "manifest.json" ? [path] : [];
  }));
  return nested.flat();
}

const manifests = await walk(datasetsRoot);
let checked = 0;
for (const manifestPath of manifests) {
  const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
  // Preserve the existing IBGE license declaration and release block exactly.
  if (manifest.id === "br-administrative-divisions") {
    if (manifest.license?.status !== "review-required-before-publication") {
      fail("the existing Brazilian divisions publication block must remain in place");
    }
    continue;
  }

  const review = manifest.rightsReview;
  if (!review || typeof review !== "object") fail(`${manifest.id}: missing rightsReview record`);
  else {
    if (!rightsStatuses.has(review.status)) fail(`${manifest.id}: invalid or missing rightsReview.status`);
    if (review.reviewedAt !== "2026-12-12" && !/^\d{4}-\d{2}-\d{2}$/.test(review.reviewedAt ?? "")) fail(`${manifest.id}: rightsReview.reviewedAt must be an ISO date`);
    if (!Array.isArray(review.evidence) || review.evidence.length === 0 || review.evidence.some((url) => typeof url !== "string" || !URL.canParse(url))) fail(`${manifest.id}: rightsReview.evidence must contain source URLs`);
    for (const field of ["reviewMethod", "scope", "note"]) {
      if (typeof review[field] !== "string" || !review[field].trim()) fail(`${manifest.id}: rightsReview.${field} must be documented`);
    }
  }

  const policy = manifest.redistribution;
  if (!policy || typeof policy !== "object") {
    fail(`${manifest.id}: missing redistribution policy`);
    continue;
  }

  for (const field of Object.keys(values)) {
    if (!values[field].has(policy[field])) fail(`${manifest.id}: invalid or missing ${field}`);
  }
  if (!Array.isArray(policy.fieldRestrictions) || policy.fieldRestrictions.some((item) => typeof item !== "string" || !item.trim())) {
    fail(`${manifest.id}: fieldRestrictions must be an array of non-empty strings`);
  }
  if (typeof policy.assessmentNote !== "string" || !policy.assessmentNote.trim()) {
    fail(`${manifest.id}: assessmentNote must explain the decision and its limitations`);
  }
  if (policy.termsUrl !== null && (typeof policy.termsUrl !== "string" || !URL.canParse(policy.termsUrl))) {
    fail(`${manifest.id}: termsUrl must be a URL or null`);
  }
  if (policy.status === "confirmed-with-conditions"
    && Object.values(policy).some((value) => value === "review-required")) {
    fail(`${manifest.id}: a confirmed status cannot contain unresolved review-required rights`);
  }
  checked += 1;
}

if (!process.exitCode) console.log(`Dataset rights records valid: ${checked} non-IBGE manifests; IBGE declaration preserved.`);
