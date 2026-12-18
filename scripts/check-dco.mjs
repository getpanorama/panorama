// SPDX-License-Identifier: Apache-2.0
// Developer Certificate of Origin: every commit in base..head needs a "Signed-off-by" line that matches its author.
// There is no exemption by author name or address: both are free text in a commit and anyone can forge them. Pull requests
// opened by a dependency bot are exempted in the workflow, by the account that opened the pull request.
// Usage: node scripts/check-dco.mjs <base> <head>
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

/** Problems with the commits in base..head of the repository at `cwd`. */
export function dcoProblems(cwd, base, head, { anySignoff = false, exempt = [] } = {}) {
  const git = (...args) => execFileSync("git", ["-C", cwd, ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
  const commits = git("rev-list", "--no-merges", "--reverse", `${base}..${head}`).split("\n").filter(Boolean);
  const problems = [];
  for (const commit of commits) {
    if (exempt.some((prefix) => prefix.length >= 7 && commit.startsWith(prefix))) continue;
    const [authorEmail, body] = [git("log", "-1", "--format=%ae", commit).trim(), git("log", "-1", "--format=%B", commit)];
    const signers = [...body.matchAll(/^Signed-off-by:\s*(.+?)\s*<([^<>\s]+@[^<>\s]+)>\s*$/gim)].map((match) => match[2].toLowerCase());
    if (!signers.length) problems.push(`${commit.slice(0, 12)}: no "Signed-off-by: Name <email>" line`);
    else if (!anySignoff && !signers.includes(authorEmail.toLowerCase())) problems.push(`${commit.slice(0, 12)}: the sign-off does not match the author address`);
  }
  return problems;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [base, head, flag] = process.argv.slice(2);
  if (!base || !head) throw new Error("Usage: node scripts/check-dco.mjs <base> <head> [--any-signoff]");
  // --any-signoff, for commits on main: a squash commit may carry the address GitHub chose, so only the presence of a sign-off is required.
  const problems = dcoProblems(process.cwd(), base, head, { anySignoff: flag === "--any-signoff" });
  if (problems.length) {
    console.error(`DCO check failed. Commit with "git commit -s" (see CONTRIBUTING.md):\n${problems.map((line) => `  ${line}`).join("\n")}`);
    process.exitCode = 1;
  } else {
    console.log("DCO check passed.");
  }
}
