// SPDX-License-Identifier: Apache-2.0
// Fails when the public repository holds a path, a string or a credential that must never be there.
// Modes: "paths" (forbidden and withheld files), "secrets" (credentials and personal or private references), "all".
import { readdir, readFile, stat } from "node:fs/promises";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

/** Code and data that belong to the private repository or to a commercial offering. */
export const forbiddenPaths = [
  /^docs\/internal\//, /^src\/br\//, /^src\/analytics/, /^src\/science\//, /^src\/compatibility\.ts$/, /^src\/config\.ts$/,
  /^experiments\//, /^reports\/analytics\//, /^CLAUDE\.md$/, /^panorama\.config\.json$/,
  /^datasets\/geography\/br-administrative-divisions\//, /^datasets\/economics\/world-bank-indicators\//,
  /^datasets\/science\/crossref-literature\//, /^sources\/crossref\//,
  /(^|\/)\.env($|\.)/, /\.(pem|key|p12|pfx|keystore)$/, /(^|\/)(id_(rsa|ed25519|ecdsa|dsa)|\.npmrc|\.netrc|\.git-credentials)$/, /(^|\/)(\.aws|\.codex|\.agents|secrets|credentials)\//,
];

/** Withheld until the redistribution terms are confirmed from the official source. Remove an entry only with that confirmation. */
export const withheldPaths = [/^datasets\/labor\//, /^sources\/ilostat\//, /^validators\/labor-datasets\.mjs$/, /^src\/labor\//, /^docs\/labor\.md$/, /^downloads\/desemprego/];

const privateReferences = [
  [/\/home\/[A-Za-z0-9._-]+\//, "personal path"], [/[A-Za-z]:\\Users\\/, "personal path"], [/\/Users\/[A-Za-z0-9._-]+\//, "personal path"],
  [/docs\/internal/, "internal documentation path"],
];

/**
 * Patterns that name the maintainer or the private repository are not kept in this file, because this file is public.
 * The private checkout keeps them in a file of its own: [{ "pattern": "...", "flags": "i", "rule": "..." }].
 * They are passed in with --extra-patterns or as `extra` below. Returns [regex, rule] pairs.
 */
export function compileExtraPatterns(entries = []) {
  return entries.map(({ pattern, flags = "i", rule }) => {
    if (typeof pattern !== "string" || !pattern || typeof rule !== "string" || !rule) throw new Error("Each extra leak pattern needs a pattern and a rule.");
    return [new RegExp(pattern, flags), rule];
  });
}

const secretPatterns = [
  [/gh[pousr]_[A-Za-z0-9]{36}/, "GitHub token"], [/github_pat_[A-Za-z0-9_]{50,}/, "GitHub token"], [/npm_[A-Za-z0-9]{36}/, "npm token"],
  [/AKIA[0-9A-Z]{16}/, "AWS access key"], [/-----BEGIN [A-Z ]*PRIVATE KEY(?: BLOCK)?-----/, "private key"], [/_authToken\s*=\s*[A-Za-z0-9_-]{30,}/, "npm token"],
  [/xox[baprs]-[A-Za-z0-9-]{10,}/, "Slack token"], [/sk-ant-[A-Za-z0-9_-]{20,}/, "API key"], [/AIza[0-9A-Za-z_-]{35}/, "Google API key"],
  [/(?:password|secret|api[_-]?key|access[_-]?token)"?\s*[:=]\s*["'][^"'\s]{12,}["']/i, "hard-coded credential"],
];

/** Data from sources that are not cleared. Applied to data files only: documentation may name them. */
const restrictedData = /banco mundial|world[ _-]bank|\bibge\b|SP\.POP\.TOTL|NY\.GDP|SP\.URB/i;
const selfExempt = new Set(["scripts/leak-scan.mjs", "tests/governance-scripts.test.mjs"]);
const skippedDirectories = new Set([".git", "node_modules", "dist", "dist-public"]);

async function* walk(directory) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    if (skippedDirectories.has(entry.name)) continue;
    const path = join(directory, entry.name);
    if (entry.isDirectory()) yield* walk(path);
    else if (entry.isFile()) yield path;
  }
}

/** Findings for one file, from its relative path and its text. Used by the scan and by the private export gate. */
export function scanFile(file, text, mode = "all", extra = []) {
  const findings = [];
  if (mode !== "secrets") {
    if (forbiddenPaths.some((pattern) => pattern.test(file))) findings.push({ file, rule: "forbidden path" });
    if (withheldPaths.some((pattern) => pattern.test(file))) findings.push({ file, rule: "withheld until its terms are confirmed" });
  }
  if (mode === "paths" || selfExempt.has(file) || text === undefined) return findings;
  for (const [pattern, rule] of [...secretPatterns, ...privateReferences, ...extra]) {
    if (pattern.test(text)) findings.push({ file, rule });
  }
  if ((file.startsWith("datasets/") || /^downloads\/.*\.csv$/.test(file)) && restrictedData.test(text)) {
    findings.push({ file, rule: "data from a source that is not cleared" });
  }
  return findings;
}

/** Returns `{ file, rule }` findings for the tree at `root`. */
export async function leakScan(root, mode = "all", extra = []) {
  const findings = [];
  for await (const path of walk(root)) {
    const file = relative(root, path).split("\\").join("/");
    let text;
    if (mode !== "paths" && !selfExempt.has(file) && (await stat(path)).size <= 8 * 1024 * 1024) {
      const content = await readFile(path);
      if (!content.includes(0)) text = content.toString("utf8");
    }
    findings.push(...scanFile(file, text, mode, extra));
  }
  return findings.sort((a, b) => (a.file + a.rule < b.file + b.rule ? -1 : 1));
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { values, positionals } = parseArgs({ allowPositionals: true, options: { mode: { type: "string", default: "all" }, "extra-patterns": { type: "string" }, root: { type: "string" } } });
  if (!["paths", "secrets", "all"].includes(values.mode)) throw new Error("--mode must be paths, secrets or all");
  const root = resolve(values.root ?? positionals[0] ?? resolve(dirname(fileURLToPath(import.meta.url)), ".."));
  const extra = values["extra-patterns"] ? compileExtraPatterns(JSON.parse(await readFile(resolve(values["extra-patterns"]), "utf8"))) : [];
  const findings = await leakScan(root, values.mode, extra);
  if (findings.length) {
    console.error(`Leak scan (${values.mode}) found ${findings.length} problem(s):\n${findings.map((item) => `  ${item.file}: ${item.rule}`).join("\n")}`);
    process.exitCode = 1;
  } else {
    console.log(`Leak scan (${values.mode}) passed.`);
  }
}
