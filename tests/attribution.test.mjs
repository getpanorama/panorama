// SPDX-License-Identifier: Apache-2.0
import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync } from "node:fs";
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { attributionProblems, requiredCredits } from "../scripts/check-attribution.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
// The private checkout also holds datasets that are never published; the public repository must credit every dataset it has.
const unlisted = existsSync(join(root, "scripts/export-gate.mjs")) ? "ignore" : "refuse";
let temporary;
let counter = 0;

before(async () => { temporary = await mkdtemp(join(tmpdir(), "panorama-attribution-")); });
after(async () => { await rm(temporary, { recursive: true, force: true }); });

async function copyOfCredits() {
  const directory = join(temporary, `case-${++counter}`);
  await mkdir(directory, { recursive: true });
  for (const file of ["DATA-LICENSES.md", "NOTICE"]) await cp(join(root, file), join(directory, file));
  for (const id of Object.keys(requiredCredits)) {
    const [domain] = readdirSync(join(root, "datasets")).filter((name) => existsSync(join(root, "datasets", name, id)));
    await mkdir(join(directory, "datasets", domain, id), { recursive: true });
    await cp(join(root, "datasets", domain, id, "manifest.json"), join(directory, "datasets", domain, id, "manifest.json"));
  }
  return directory;
}

test("every published dataset is credited in DATA-LICENSES.md, NOTICE and its manifest", async () => {
  assert.deepEqual(await attributionProblems(root, { unlisted }), []);
});

test("a missing credit, a missing condition or a dataset with no defined credits is reported", async () => {
  const directory = await copyOfCredits();
  assert.deepEqual(await attributionProblems(directory), []);

  // The audit found the Eurostat country restriction and the Twemoji holder missing from these documents.
  const licenses = await readFile(join(directory, "DATA-LICENSES.md"), "utf8");
  await writeFile(join(directory, "DATA-LICENSES.md"), licenses.replaceAll("EFTA", "outros"));
  const notice = await readFile(join(directory, "NOTICE"), "utf8");
  await writeFile(join(directory, "NOTICE"), notice.replaceAll("Twitter, Inc. and other contributors", "someone"));
  const problems = await attributionProblems(directory);
  assert.ok(problems.includes('eurostat-nuts3-population: DATA-LICENSES.md does not say "EFTA"'), problems.join("\n"));
  assert.ok(problems.includes('global-countries: NOTICE does not say "Twitter, Inc. and other contributors"'), problems.join("\n"));

  await mkdir(join(directory, "datasets/economics/new-dataset"), { recursive: true });
  await writeFile(join(directory, "datasets/economics/new-dataset/manifest.json"), JSON.stringify({ id: "new-dataset", sources: [{ name: "x" }] }));
  assert.ok((await attributionProblems(directory)).includes("new-dataset: no attribution requirements are defined for this dataset"));
  assert.deepEqual((await attributionProblems(directory, { unlisted: "ignore" })).filter((line) => line.startsWith("new-dataset")), []);
});

test("a source without an attribution in its manifest is reported", async () => {
  const directory = await copyOfCredits();
  const path = join(directory, "datasets/economics/bcb-ptax/manifest.json");
  const manifest = JSON.parse(await readFile(path, "utf8"));
  for (const source of manifest.sources ?? [manifest.source]) source.attribution = "";
  await writeFile(path, JSON.stringify(manifest));
  assert.ok((await attributionProblems(directory)).some((line) => /^bcb-ptax: source .* has no attribution/.test(line)));
});
