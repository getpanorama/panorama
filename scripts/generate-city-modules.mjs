// SPDX-License-Identifier: Apache-2.0
// Writes src/global/city-files.ts and src/global/city-loaders.ts from the place files. With --check, only compares.
import { readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { cityFileCodes, cityModules } from "../sources/shared/city-files.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const check = process.argv.includes("--check");
const modules = cityModules(await cityFileCodes(resolve(root, "datasets/geography/global-cities")));
const targets = { "src/global/city-files.ts": modules.files, "src/global/city-loaders.ts": modules.loaders };
const stale = [];
for (const [path, content] of Object.entries(targets)) {
  const current = await readFile(resolve(root, path), "utf8").catch(() => null);
  if (current === content) continue;
  if (check) stale.push(path);
  else await writeFile(resolve(root, path), content);
}
if (stale.length) {
  console.error(`Out of date: ${stale.join(", ")}. Run node scripts/generate-city-modules.mjs.`);
  process.exit(1);
}
console.log(check ? "City modules match the place files." : "City modules written.");
