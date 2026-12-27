// SPDX-License-Identifier: Apache-2.0
// Writes src/global/city-files.ts and src/global/city-loaders.ts from the place files, and the per-country division
// files with src/global/division-loaders.ts from divisions.json. With --check, only compares.
import { readFile, readdir, rm, writeFile, mkdir } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { cityFileCodes, cityModules, divisionDirectory, divisionGroups, divisionLoaderModule } from "../sources/shared/city-files.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const check = process.argv.includes("--check");
const dataset = resolve(root, "datasets/geography/global-cities");
const modules = cityModules(await cityFileCodes(dataset));
const groups = divisionGroups(JSON.parse(await readFile(join(dataset, "divisions.json"), "utf8")));
const targets = {
  "src/global/city-files.ts": modules.files,
  "src/global/city-loaders.ts": modules.loaders,
  "src/global/division-loaders.ts": divisionLoaderModule([...groups.keys()]),
  ...Object.fromEntries([...groups].map(([code, rows]) => [`datasets/geography/global-cities/${divisionDirectory}/${code}.json`, `${JSON.stringify(rows)}\n`])),
};
const stale = [];
const existing = (await readdir(join(dataset, divisionDirectory)).catch(() => [])).map((name) => `datasets/geography/global-cities/${divisionDirectory}/${name}`);
const extra = existing.filter((path) => !(path in targets));
if (check) stale.push(...extra);
else {
  await mkdir(join(dataset, divisionDirectory), { recursive: true });
  for (const path of extra) await rm(resolve(root, path), { recursive: true, force: true });
}
for (const [path, content] of Object.entries(targets)) {
  const current = await readFile(resolve(root, path), "utf8").catch(() => null);
  if (current === content) continue;
  if (check) stale.push(path);
  else await writeFile(resolve(root, path), content);
}
if (stale.length) {
  console.error(`Out of date: ${stale.slice(0, 5).join(", ")}${stale.length > 5 ? ` and ${stale.length - 5} more` : ""}. Run node scripts/generate-city-modules.mjs.`);
  process.exit(1);
}
console.log(check ? "City and division modules match the snapshot." : "City and division modules written.");
