// SPDX-License-Identifier: Apache-2.0
// Checks .panorama-export.json against the files it lists. With --base <commit>, it only runs when a change touches
// the manifest (an export), because an ordinary pull request legitimately differs from the last export.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

const manifestName = ".panorama-export.json";

/** Problems in the manifest of the repository at `root`; empty when it matches. */
export async function manifestProblems(root) {
  let manifest;
  try { manifest = JSON.parse(await readFile(join(root, manifestName), "utf8")); }
  catch { return [`${manifestName} is missing or unreadable`]; }
  if (manifest.formatVersion !== 2 || !/^[0-9a-f]{64}$/.test(manifest.sourceId ?? "")) return [`${manifestName} has an unknown format`];
  const problems = [];
  for (const [path, hash] of Object.entries(manifest.files ?? {})) {
    if (path.startsWith("/") || path.split("/").includes("..")) { problems.push(`unsafe path: ${path}`); continue; }
    const actual = await readFile(join(root, path)).then((bytes) => createHash("sha256").update(bytes).digest("hex"), () => null);
    if (actual === null) problems.push(`listed but missing: ${path}`);
    else if (actual !== hash) problems.push(`hash differs: ${path}`);
  }
  const tracked = execFileSync("git", ["-C", root, "ls-files", "-z"], { encoding: "utf8" }).split("\0").filter(Boolean);
  for (const path of tracked) if (path !== manifestName && !manifest.files?.[path]) problems.push(`not in the export: ${path}`);
  return problems;
}

/**
 * Whether the manifest must be verified. Without a usable base (an export tag, the first push, a base that is not in
 * the history) it always is: failing closed. With a base, only when the change touches the manifest, because an ordinary
 * pull request legitimately differs from the last export.
 */
export function mustVerify(root, base) {
  if (!base || /^0+$/.test(base)) return true;
  try {
    return execFileSync("git", ["-C", root, "diff", "--name-only", `${base}...HEAD`], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).split("\n").includes(manifestName);
  } catch {
    return true;
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { values } = parseArgs({ options: { base: { type: "string" }, root: { type: "string" } } });
  const root = resolve(values.root ?? process.cwd());
  if (!mustVerify(root, values.base)) {
    console.log("This change does not touch the export manifest: nothing to verify.");
  } else {
    const problems = await manifestProblems(root);
    if (problems.length) {
      console.error(`Export manifest check failed:\n${problems.map((line) => `  ${line}`).join("\n")}`);
      process.exitCode = 1;
    } else {
      console.log("Export manifest matches the files.");
    }
  }
}
