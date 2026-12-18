// SPDX-License-Identifier: Apache-2.0
// Checks that every code file carries the SPDX identifier on its first line (after a shebang, if any).
// Run it on the public repository or on an export. With --fix it adds the missing identifiers.
import { readdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

export const spdxLine = "// SPDX-License-Identifier: Apache-2.0";
const codeDirectories = ["src", "sources", "scripts", "validators", "tests"];
const ignored = new Set(["node_modules", "dist", "dist-public", ".git"]);

async function* walk(directory) {
  for (const entry of await readdir(directory, { withFileTypes: true }).catch(() => [])) {
    if (ignored.has(entry.name)) continue;
    const path = join(directory, entry.name);
    if (entry.isDirectory()) yield* walk(path);
    else if (/\.(ts|mjs)$/.test(entry.name) && !entry.name.endsWith(".d.ts")) yield path;
  }
}

/** Returns the text with the identifier in place; unchanged when it is already there. */
export function withSpdx(text) {
  const lines = text.replace(/^\uFEFF/, "").split("\n");
  const at = lines[0].startsWith("#!") ? 1 : 0;
  if (lines[at]?.trim() === spdxLine) return text;
  lines.splice(at, 0, spdxLine);
  return lines.join("\n");
}

export async function checkSpdx(root, { fix = false } = {}) {
  const missing = [];
  for (const directory of codeDirectories) {
    for await (const path of walk(join(root, directory))) {
      const text = await readFile(path, "utf8");
      const updated = withSpdx(text);
      if (updated === text) continue;
      missing.push(relative(root, path).split("\\").join("/"));
      if (fix) await writeFile(path, updated, "utf8");
    }
  }
  return missing.sort();
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { values, positionals } = parseArgs({ allowPositionals: true, options: { fix: { type: "boolean" } } });
  const root = resolve(positionals[0] ?? resolve(dirname(fileURLToPath(import.meta.url)), ".."));
  const missing = await checkSpdx(root, { fix: values.fix });
  if (missing.length && !values.fix) {
    console.error(`Missing "${spdxLine}":\n${missing.map((path) => `  ${path}`).join("\n")}`);
    process.exitCode = 1;
  } else {
    console.log(values.fix ? `SPDX identifiers added to ${missing.length} file(s).` : "Every code file has its SPDX identifier.");
  }
}
