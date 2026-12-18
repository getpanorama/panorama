// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { join, resolve, relative } from "node:path";
import { tmpdir } from "node:os";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const committed = resolve(root, "schemas");
const temporary = await mkdtemp(join(tmpdir(), "panorama-schemas-"));
const generated = join(temporary, "schemas");
async function files(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const nested = await Promise.all(entries.map(async (entry) => {
    const path = join(directory, entry.name);
    return entry.isDirectory() ? files(path) : [path];
  }));
  return nested.flat();
}
try {
  execFileSync(process.execPath, [resolve(root, "scripts/build-public-schemas.mjs"), generated], { cwd: root, stdio: "inherit" });
  const expected = (await files(committed)).map((path) => relative(committed, path)).sort();
  const actual = (await files(generated)).map((path) => relative(generated, path)).sort();
  assert.deepEqual(actual, expected, "generated schema file set differs from checked-in schemas");
  for (const file of expected) {
    assert.deepEqual(await readFile(join(generated, file)), await readFile(join(committed, file)), `${file} is not reproducible`);
  }
  console.log(`Public schemas are reproducible (${expected.length} files).`);
} finally {
  await rm(temporary, { recursive: true, force: true });
}
