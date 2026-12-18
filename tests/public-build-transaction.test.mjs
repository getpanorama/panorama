// SPDX-License-Identifier: Apache-2.0
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildPublicArtifacts } from "../scripts/public-build-transaction.mjs";

async function fixture(t) {
  const root = await mkdtemp(join(tmpdir(), "panorama-public-stage-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const output = join(root, "dist-public");
  await mkdir(output);
  await writeFile(join(output, "artifact.txt"), "previous-good-build");
  return { output };
}

function operations(failurePhase, hooks = {}) {
  const fail = (phase) => { if (failurePhase === phase) throw new Error(`injected ${phase} failure`); };
  return {
    generateSchemas: async (stage) => { fail("schema generation"); await writeFile(join(stage, "schema.json"), "{}"); },
    compile: async (stage) => { fail("compilation"); await writeFile(join(stage, "compiled.js"), "export {};\n"); },
    assemble: async (stage) => { await writeFile(join(stage, "content.json"), "{}\n"); },
    validate: async (stage) => { fail("content validation"); assert.equal(await readFile(join(stage, "compiled.js"), "utf8"), "export {};\n"); },
    hooks: { ...hooks },
  };
}

for (const phase of ["compilation", "schema generation", "content validation"]) {
  test(`public build preserves the previous output after ${phase} fails`, async (t) => {
    const { output } = await fixture(t);
    await assert.rejects(buildPublicArtifacts(output, operations(phase)), new RegExp(`injected ${phase} failure`));
    assert.equal(await readFile(join(output, "artifact.txt"), "utf8"), "previous-good-build");
    await assert.rejects(readFile(join(output, "compiled.js")), { code: "ENOENT" });
  });
}

test("public build restores the previous output after promotion fails and can be rerun", async (t) => {
  const { output } = await fixture(t);
  const failing = operations(null, { afterBackup: async () => { throw new Error("injected promotion failure"); } });
  await assert.rejects(buildPublicArtifacts(output, failing), /injected promotion failure/);
  assert.equal(await readFile(join(output, "artifact.txt"), "utf8"), "previous-good-build");
  await buildPublicArtifacts(output, operations(null));
  assert.equal(await readFile(join(output, "compiled.js"), "utf8"), "export {};\n");
  await assert.rejects(readFile(join(output, "artifact.txt")), { code: "ENOENT" });
});
