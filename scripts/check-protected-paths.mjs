// SPDX-License-Identifier: Apache-2.0
// A pull request that changes the mechanisms that verify pull requests needs a review by someone other than its author,
// unless a maintainer opened it. It runs from the default branch (protected-paths.yml), so the pull request cannot change it.
//
// Usage: node check-protected-paths.mjs --base <sha> --head <sha> --author <login> --association <author_association> --reviews <file.json>
//        [--roles <file.tsv>]
//
// GitHub reports an organization member whose membership is private as CONTRIBUTOR, so author_association alone cannot
// recognise a maintainer who keeps it private. The workflow also passes each person's role in this repository, one
// "<login>\t<role>" line each, read from the collaborator permission API with the job's own read-only token. Every doubt
// counts as no role: a failed lookup, an unknown or custom role, a malformed line, or two lines that disagree. A role can
// only let a person through; its absence never blocks what author_association already allows. Roles are never printed.
import { execFileSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

/** Files whose change alters what is checked, what is licensed or what is shipped. */
export const protectedPaths = [
  /^\.github\//, /^scripts\/(leak-scan|check-dco|check-spdx|verify-export-manifest|check-protected-paths|check-attribution|check-public-package-content|check-package-datasets)\.mjs$/,
  /^tests\/(governance-scripts|public-package|ci-workflow|attribution)\.test\.mjs$/, /^validators\//,
  /^(LICENSE|NOTICE|CITATION\.cff|DATA-LICENSES\.md|SECURITY\.md|GOVERNANCE\.md|package\.json|package-lock\.json|\.panorama-export\.json)$/, /^LICENSES\//,
  /^datasets\/.+\/manifest\.json$/,
];

/** Maintainers of the project: organization members and owners. Keep the organization limited to maintainers. */
const maintainerAssociations = new Set(["OWNER", "MEMBER"]);
// COLLABORATOR also covers outside collaborators with read or triage access: such a reviewer counts only through a role
// of write or above (reviewerRoles), read from the collaborator permission API.
const reviewerAssociations = new Set(["OWNER", "MEMBER"]);
/** The same two levels as repository roles, which do not depend on whether organization membership is public. */
const maintainerRoles = new Set(["admin", "maintain"]);
const reviewerRoles = new Set(["admin", "maintain", "write"]);
const knownRoles = new Set(["admin", "maintain", "write", "triage", "read", "none"]);
const loginPattern = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/;

/** Parses "<login>\t<role>" lines into a map, keeping only what is unambiguous. */
export function parseRoles(text) {
  const roles = new Map();
  const conflicting = new Set();
  for (const line of text.split("\n")) {
    if (!line) continue;
    const fields = line.split("\t");
    if (fields.length !== 2 || !loginPattern.test(fields[0]) || !knownRoles.has(fields[1])) continue;
    const [login, role] = fields;
    if (roles.has(login) && roles.get(login) !== role) conflicting.add(login);
    roles.set(login, role);
  }
  for (const login of conflicting) roles.set(login, "none");
  return roles;
}

export const protectedChanges = (files) => files.filter((file) => protectedPaths.some((pattern) => pattern.test(file)));

/**
 * The logins of maintainers, other than the author, whose approval stands: their latest verdict is an approval, and of the
 * commit being judged. Comments do not change a verdict. Reviews arrive in order, as one array or as one array per page.
 */
function standingApprovals(reviews, author, head, roles) {
  const verdicts = new Map();
  for (const review of reviews.flat()) {
    const login = review.user?.login;
    if (!login || login === author) continue;
    if (!reviewerAssociations.has(review.author_association) && !reviewerRoles.has(roles.get(login))) continue;
    if (["APPROVED", "CHANGES_REQUESTED", "DISMISSED"].includes(review.state)) verdicts.set(review.user.login, review);
  }
  return [...verdicts].filter(([, review]) => review.state === "APPROVED" && review.commit_id === head).map(([login]) => login);
}

/** Returns { ok, message } for the changed files, the pull request author and the reviews of the pull request. */
export function assess({ files, author, association, head, reviews = [], roles = new Map() }) {
  const touched = protectedChanges(files);
  if (!touched.length) return { ok: true, message: "No protected file changed." };
  const independent = standingApprovals(reviews, author, head, roles);
  if (independent.length) return { ok: true, message: `Protected files changed (${touched.join(", ")}) and ${independent[0]} approved.` };
  if (maintainerAssociations.has(association) || maintainerRoles.has(roles.get(author))) {
    return { ok: true, message: `Protected files changed (${touched.join(", ")}) by a maintainer without a second reviewer: read the changes to the checks themselves before merging.` };
  }
  return { ok: false, message: `These files change how pull requests are verified, licensed or shipped, so they need an approving review from a maintainer other than the author, given on the latest commit (then re-run this job):\n${touched.map((file) => `  ${file}`).join("\n")}` };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { values } = parseArgs({ options: { base: { type: "string" }, head: { type: "string" }, author: { type: "string" }, association: { type: "string" }, reviews: { type: "string" }, roles: { type: "string" } } });
  for (const name of ["base", "head", "author", "association", "reviews"]) if (!values[name]) throw new Error(`--${name} is required.`);
  // Without --no-renames a protected file moved elsewhere would show only under its new name.
  const files = execFileSync("git", ["diff", "--name-only", "--no-renames", "-z", `${values.base}...${values.head}`], { encoding: "utf8" }).split("\0").filter(Boolean);
  const result = assess({ files, author: values.author, head: values.head, association: values.association, reviews: JSON.parse(await readFile(resolve(values.reviews), "utf8")),
    // A roles file that was named but cannot be read stops the check: it is never treated as "no roles".
    roles: values.roles ? parseRoles(await readFile(resolve(values.roles), "utf8")) : new Map() });
  (result.ok ? console.log : console.error)(result.message);
  if (!result.ok) process.exitCode = 1;
}
