// SPDX-License-Identifier: Apache-2.0
// A pull request that changes the mechanisms that verify pull requests needs a review by someone other than its author,
// unless a maintainer opened it. It runs from the default branch (protected-paths.yml), so the pull request cannot change it.
//
// Usage: node check-protected-paths.mjs --base <sha> --head <sha> --author <login> --association <author_association> --reviews <file.json>
import { execFileSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

/** Files whose change alters what is checked, what is licensed or what is shipped. */
export const protectedPaths = [
  /^\.github\//, /^scripts\/(leak-scan|check-dco|check-spdx|verify-export-manifest|check-protected-paths|check-attribution|check-public-package-content|check-package-datasets)\.mjs$/,
  /^tests\/(governance-scripts|public-package|ci-workflow|attribution)\.test\.mjs$/, /^validators\//,
  /^(LICENSE|NOTICE|DATA-LICENSES\.md|SECURITY\.md|GOVERNANCE\.md|package\.json|package-lock\.json|\.panorama-export\.json)$/, /^LICENSES\//,
  /^datasets\/.+\/manifest\.json$/,
];

/** Maintainers of the project: organization members and owners. Keep the organization limited to maintainers. */
const maintainerAssociations = new Set(["OWNER", "MEMBER"]);
const reviewerAssociations = new Set(["OWNER", "MEMBER", "COLLABORATOR"]);

export const protectedChanges = (files) => files.filter((file) => protectedPaths.some((pattern) => pattern.test(file)));

/**
 * The logins of maintainers, other than the author, whose approval stands: their latest verdict is an approval, and of the
 * commit being judged. Comments do not change a verdict. Reviews arrive in order, as one array or as one array per page.
 */
function standingApprovals(reviews, author, head) {
  const verdicts = new Map();
  for (const review of reviews.flat()) {
    if (!review.user?.login || review.user.login === author || !reviewerAssociations.has(review.author_association)) continue;
    if (["APPROVED", "CHANGES_REQUESTED", "DISMISSED"].includes(review.state)) verdicts.set(review.user.login, review);
  }
  return [...verdicts].filter(([, review]) => review.state === "APPROVED" && review.commit_id === head).map(([login]) => login);
}

/** Returns { ok, message } for the changed files, the pull request author and the reviews of the pull request. */
export function assess({ files, author, association, head, reviews = [] }) {
  const touched = protectedChanges(files);
  if (!touched.length) return { ok: true, message: "No protected file changed." };
  const independent = standingApprovals(reviews, author, head);
  if (independent.length) return { ok: true, message: `Protected files changed (${touched.join(", ")}) and ${independent[0]} approved.` };
  if (maintainerAssociations.has(association)) {
    return { ok: true, message: `Protected files changed (${touched.join(", ")}) by a maintainer without a second reviewer: read the changes to the checks themselves before merging.` };
  }
  return { ok: false, message: `These files change how pull requests are verified, licensed or shipped, so they need an approving review from a maintainer other than the author, given on the latest commit (then re-run this job):\n${touched.map((file) => `  ${file}`).join("\n")}` };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { values } = parseArgs({ options: { base: { type: "string" }, head: { type: "string" }, author: { type: "string" }, association: { type: "string" }, reviews: { type: "string" } } });
  for (const name of ["base", "head", "author", "association", "reviews"]) if (!values[name]) throw new Error(`--${name} is required.`);
  // Without --no-renames a protected file moved elsewhere would show only under its new name.
  const files = execFileSync("git", ["diff", "--name-only", "--no-renames", "-z", `${values.base}...${values.head}`], { encoding: "utf8" }).split("\0").filter(Boolean);
  const result = assess({ files, author: values.author, head: values.head, association: values.association, reviews: JSON.parse(await readFile(resolve(values.reviews), "utf8")) });
  (result.ok ? console.log : console.error)(result.message);
  if (!result.ok) process.exitCode = 1;
}
