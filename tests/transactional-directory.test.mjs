// SPDX-License-Identifier: Apache-2.0
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { promoteDirectorySet, recoverDirectoryPromotion, withStagedDirectory, withTransactionalDirectory } from "../sources/shared/transactional-directory.mjs";

async function fixture(t) {
  const root = await mkdtemp(join(tmpdir(), "panorama-transaction-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  return { root, target: join(root, "dataset") };
}

test("invalid or incomplete candidate leaves the previous directory intact", async (t) => {
  const { root, target } = await fixture(t);
  await mkdir(target);
  await writeFile(join(target, "snapshot.json"), "old snapshot");
  await assert.rejects(withStagedDirectory(target, {
    build: async (stage) => writeFile(join(stage, "snapshot.json"), "partial snapshot"),
    validate: async () => { throw new Error("manifest missing"); },
  }), /manifest missing/);
  assert.equal(await readFile(join(target, "snapshot.json"), "utf8"), "old snapshot");
  assert.deepEqual((await readdir(root)).filter((name) => name.includes(".stage-") || name.includes(".previous-")), []);
});

test("promotion failure after moving old directory restores the old version", async (t) => {
  const { target } = await fixture(t);
  await mkdir(target);
  await writeFile(join(target, "snapshot.json"), "version 1");
  await assert.rejects(withStagedDirectory(target, {
    build: async (stage) => writeFile(join(stage, "snapshot.json"), "version 2"),
    validate: async (stage) => assert.equal(await readFile(join(stage, "snapshot.json"), "utf8"), "version 2"),
    hooks: { afterBackup: async () => { throw new Error("simulated promotion interruption"); } },
  }), /simulated promotion interruption/);
  assert.equal(await readFile(join(target, "snapshot.json"), "utf8"), "version 1");
});

test("failed promotion can be rerun and then replaces the whole directory", async (t) => {
  const { target } = await fixture(t);
  await mkdir(target);
  await writeFile(join(target, "snapshot.json"), "version 1");
  await assert.rejects(withStagedDirectory(target, {
    build: async (stage) => writeFile(join(stage, "snapshot.json"), "bad"),
    validate: async () => { throw new Error("invalid snapshot"); },
  }), /invalid snapshot/);
  await withStagedDirectory(target, {
    build: async (stage) => {
      await writeFile(join(stage, "snapshot.json"), "version 2");
      await writeFile(join(stage, "manifest.json"), "manifest for version 2");
    },
    validate: async (stage) => {
      assert.equal(await readFile(join(stage, "snapshot.json"), "utf8"), "version 2");
      assert.equal(await readFile(join(stage, "manifest.json"), "utf8"), "manifest for version 2");
    },
  });
  assert.equal(await readFile(join(target, "snapshot.json"), "utf8"), "version 2");
  assert.equal(await readFile(join(target, "manifest.json"), "utf8"), "manifest for version 2");
});

test("candidate without a valid snapshot-manifest pair is never promoted", async (t) => {
  const { target } = await fixture(t);
  await assert.rejects(withTransactionalDirectory(target, {
    build: async (stage) => writeFile(join(stage, "snapshot.json"), "not json"),
    validate: async (stage) => {
      const snapshot = JSON.parse(await readFile(join(stage, "snapshot.json"), "utf8"));
      if (!snapshot.manifest) throw new Error("manifest inconsistent");
    },
  }), /Unexpected token|manifest inconsistent/);
  await assert.rejects(readFile(target), { code: "ENOENT" });
});

test("multi-directory promotion rolls every target back after an injected mid-promotion failure", async (t) => {
  const { root } = await fixture(t);
  const first = { target: join(root, "first"), stage: join(root, ".first.stage-test") };
  const second = { target: join(root, "second"), stage: join(root, ".second.stage-test") };
  for (const entry of [first, second]) {
    await mkdir(entry.target);
    await mkdir(entry.stage);
    await writeFile(join(entry.target, "version"), "old");
    await writeFile(join(entry.stage, "version"), "new");
  }
  await assert.rejects(promoteDirectorySet([first, second], {
    afterPromotion: async ({ index }) => { if (index === 0) throw new Error("simulated second promotion failure"); },
  }), /simulated second promotion failure/);
  assert.equal(await readFile(join(first.target, "version"), "utf8"), "old");
  assert.equal(await readFile(join(second.target, "version"), "utf8"), "old");
});

test("recovery journal restores the previous directory after simulated process interruption", async (t) => {
  const { root } = await fixture(t);
  const target = join(root, "dataset");
  const backup = join(root, ".dataset.previous-test");
  const stage = join(root, ".dataset.stage-test");
  const journal = join(root, ".transaction.json");
  await mkdir(target);
  await mkdir(stage);
  await writeFile(join(target, "snapshot.json"), "old");
  await writeFile(join(stage, "snapshot.json"), "new");
  const { rename } = await import("node:fs/promises");
  await rename(target, backup);
  await writeFile(journal, JSON.stringify({ version: 1, entries: [{ target, stage, backup, hadPrevious: true }] }));
  await recoverDirectoryPromotion(journal);
  assert.equal(await readFile(join(target, "snapshot.json"), "utf8"), "old");
  await assert.rejects(readFile(journal), { code: "ENOENT" });
});

test("a new staged update recovers pending promotion state before copying its baseline", async (t) => {
  const { root, target } = await fixture(t);
  const backup = join(root, ".dataset.previous-interrupted");
  const abandonedStage = join(root, ".dataset.stage-interrupted");
  const journal = join(root, ".dataset.transaction.json");
  await mkdir(target);
  await mkdir(backup);
  await writeFile(join(target, "snapshot.json"), JSON.stringify({ version: "candidate", preserved: "candidate-only" }));
  await writeFile(join(backup, "snapshot.json"), JSON.stringify({ version: "previous", preserved: "baseline" }));
  await writeFile(journal, JSON.stringify({ version: 1, entries: [{ target, stage: abandonedStage, backup, hadPrevious: true }] }));

  await withStagedDirectory(target, {
    build: async (stage) => {
      const snapshot = JSON.parse(await readFile(join(stage, "snapshot.json"), "utf8"));
      snapshot.version = "next";
      await writeFile(join(stage, "snapshot.json"), JSON.stringify(snapshot));
    },
    validate: async (stage) => {
      const snapshot = JSON.parse(await readFile(join(stage, "snapshot.json"), "utf8"));
      assert.equal(snapshot.preserved, "baseline");
      assert.equal(snapshot.version, "next");
    },
  });
  assert.deepEqual(JSON.parse(await readFile(join(target, "snapshot.json"), "utf8")), { version: "next", preserved: "baseline" });
  await assert.rejects(readFile(journal), { code: "ENOENT" });
});

test("build callback failure preserves previous output and permits a clean retry", async (t) => {
  const { target } = await fixture(t);
  await mkdir(target);
  await writeFile(join(target, "artifact"), "known-good");
  await assert.rejects(withTransactionalDirectory(target, {
    build: async (stage) => {
      await writeFile(join(stage, "artifact"), "partial");
      throw new Error("simulated compiler failure");
    },
    validate: async () => assert.fail("validation must not run after build failure"),
  }), /simulated compiler failure/);
  assert.equal(await readFile(join(target, "artifact"), "utf8"), "known-good");
  await withTransactionalDirectory(target, {
    build: async (stage) => writeFile(join(stage, "artifact"), "complete"),
    validate: async (stage) => assert.equal(await readFile(join(stage, "artifact"), "utf8"), "complete"),
  });
  assert.equal(await readFile(join(target, "artifact"), "utf8"), "complete");
});
