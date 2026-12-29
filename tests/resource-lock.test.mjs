// SPDX-License-Identifier: Apache-2.0
import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { hostname, tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { acquireResourceLocks, resourceLockPath } from "../sources/shared/resource-lock.mjs";

const worker = new URL("./support/resource-lock-worker.mjs", import.meta.url);
const recoveryWorker = new URL("./support/recovery-worker.mjs", import.meta.url);
const { NODE_TEST_CONTEXT: _nodeTestContext, ...childEnvironment } = process.env;

async function fixture(t) {
  const root = await mkdtemp(join(tmpdir(), "panorama-process-lock-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  return join(root, "shared-dataset");
}

function start(resource, { holdMs = 60_000, timeoutMs = 20_000, label = "worker" } = {}, t) {
  const child = spawn(process.execPath, [worker.pathname, resource, String(holdMs), String(timeoutMs), label], { env: childEnvironment, stdio: ["ignore", "pipe", "pipe"] });
  let stdout = "";
  let stderr = "";
  child.stdout.setEncoding("utf8").on("data", (chunk) => { stdout += chunk; });
  child.stderr.setEncoding("utf8").on("data", (chunk) => { stderr += chunk; });
  const ready = async () => {
    const deadline = Date.now() + 10_000;
    while (Date.now() < deadline) {
      if (child.exitCode !== null || child.signalCode !== null) {
        await new Promise((resolve) => child.once("close", resolve));
        const detail = await readFile(`${resource}.worker-error-${label}`, "utf8").catch(() => "");
        throw new Error(`Lock worker ${label} exited before acquisition (code=${child.exitCode}, signal=${child.signalCode}): ${detail} ${stderr} ${stdout}`);
      }
      try {
        const owner = JSON.parse(await readFile(join(resourceLockPath(resource), "owner.json"), "utf8"));
        if (owner.pid === child.pid) return { ...owner, label };
      } catch { /* The lock is not published yet or belongs to its current owner. */ }
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    throw new Error(`Timed out waiting for child pid ${child.pid} to publish its lock owner. stderr: ${stderr}`);
  };
  const exited = new Promise((resolve) => child.once("exit", (code, signal) => resolve({ code, signal })));
  child.once("error", (error) => { stderr += error.message; });
  const proc = { child, ready, exited, output: () => ({ stdout, stderr }) };
  t.after(() => killAndWait(proc));
  return proc;
}

async function killAndWait(proc, signal = "SIGTERM") {
  if (proc.child.exitCode === null && proc.child.signalCode === null) proc.child.kill(signal);
  await proc.exited;
}

test("independent updater processes serialize access; timeout does not remove the active owner's lock", async (t) => {
  const resource = await fixture(t);
  const updater = start(resource, { label: "updater-1" }, t);
  const owner = await updater.ready();
  const lockPath = resourceLockPath(resource);
  const ownerBefore = JSON.parse(await readFile(join(lockPath, "owner.json"), "utf8"));
  const contender = start(resource, { timeoutMs: 180, label: "updater-2" }, t);
  const result = await contender.exited;
  assert.equal(result.code, 2);
  assert.match(await readFile(`${resource}.worker-error-updater-2`, "utf8"), /PANORAMA_LOCK_TIMEOUT/);
  const ownerAfter = JSON.parse(await readFile(join(lockPath, "owner.json"), "utf8"));
  assert.equal(ownerAfter.token, ownerBefore.token);
  assert.equal(ownerAfter.pid, owner.pid);
  await killAndWait(updater);
});

test("build contender waits for an updater and acquires only after normal release", async (t) => {
  const sharedCountriesDataset = await fixture(t);
  const updater = start(sharedCountriesDataset, { label: "global-updater" }, t);
  await updater.ready();
  const build = start(sharedCountriesDataset, { holdMs: 1_000, timeoutMs: 30_000, label: "public-build" }, t);
  let acquired = false;
  build.ready().then(() => { acquired = true; }, () => {});
  await new Promise((resolve) => setTimeout(resolve, 150));
  assert.equal(acquired, false, `build must not acquire while updater owns the shared dataset lock (updater=${updater.child.pid}, build=${build.child.pid})`);
  await killAndWait(updater);
  const buildOwner = await build.ready();
  assert.equal(buildOwner.label, "public-build");
  const result = await build.exited;
  assert.equal(result.code, 0);
  assert.equal(build.child.signalCode, null);
});

test("lock left by SIGKILL is reclaimed only after the owner process is confirmed dead", { skip: process.platform !== "linux" }, async (t) => {
  const resource = await fixture(t);
  const abandoned = start(resource, { label: "killed-updater" }, t);
  await abandoned.ready();
  await killAndWait(abandoned, "SIGKILL");
  const recovery = start(resource, { holdMs: 500, timeoutMs: 20_000, label: "recovery-updater" }, t);
  const owner = await recovery.ready();
  assert.equal(owner.label, "recovery-updater");
  assert.equal((await recovery.exited).code, 0);
});

test("a completed process releases the lock for the next process", async (t) => {
  const resource = await fixture(t);
  const first = start(resource, { holdMs: 300, label: "first" }, t);
  await first.ready();
  assert.equal((await first.exited).code, 0);
  const second = start(resource, { holdMs: 300, timeoutMs: 20_000, label: "second" }, t);
  assert.equal((await second.ready()).label, "second");
  assert.equal((await second.exited).code, 0);
});

test("concurrent acquisitions in one process share ownership until every holder releases", async (t) => {
  const resource = await fixture(t);
  const [releaseFirst, releaseSecond] = await Promise.all([
    acquireResourceLocks([resource]),
    acquireResourceLocks([resource]),
  ]);
  const owner = JSON.parse(await readFile(join(resourceLockPath(resource), "owner.json"), "utf8"));
  assert.equal(owner.pid, process.pid);
  await releaseFirst();
  assert.equal(JSON.parse(await readFile(join(resourceLockPath(resource), "owner.json"), "utf8")).token, owner.token);
  await releaseSecond();
  await assert.rejects(readFile(join(resourceLockPath(resource), "owner.json")), { code: "ENOENT" });
});

test("journal recovery requires the target lock and is safe to rerun from independent processes", async (t) => {
  const target = await fixture(t);
  const root = dirname(target);
  const backup = join(root, ".shared-dataset.previous-recovery-test");
  const stage = join(root, ".shared-dataset.stage-recovery-test");
  const journal = join(root, ".shared-dataset.transaction.json");
  await mkdir(target);
  await mkdir(backup);
  await mkdir(stage);
  await writeFile(join(backup, "version"), "previous");
  await writeFile(join(stage, "version"), "candidate");
  await writeFile(journal, JSON.stringify({ version: 1, entries: [{ target, stage, backup, hadPrevious: true }] }));

  const holder = start(target, { label: "active-updater" }, t);
  await holder.ready();
  const blocked = spawn(process.execPath, [recoveryWorker.pathname, journal, target], {
    env: { ...childEnvironment, PANORAMA_LOCK_TIMEOUT_MS: "180" },
    stdio: "ignore",
  });
  const blockedExit = await new Promise((resolve) => blocked.once("exit", (code) => resolve(code)));
  assert.equal(blockedExit, 2);
  assert.match(await readFile(`${journal}.worker-error-${blocked.pid}`, "utf8"), /PANORAMA_LOCK_TIMEOUT/);
  await readFile(journal, "utf8");
  await readFile(join(backup, "version"), "utf8");
  await killAndWait(holder);

  const runRecovery = () => spawn(process.execPath, [recoveryWorker.pathname, journal, target], { env: childEnvironment, stdio: "ignore" });
  const first = runRecovery();
  const firstExit = new Promise((resolve) => first.once("exit", resolve));
  const second = runRecovery();
  const secondExit = new Promise((resolve) => second.once("exit", resolve));
  const [firstCode, secondCode] = await Promise.all([firstExit, secondExit]);
  const firstError = await readFile(`${journal}.worker-error-${first.pid}`, "utf8").catch(() => "");
  const secondError = await readFile(`${journal}.worker-error-${second.pid}`, "utf8").catch(() => "");
  assert.equal(firstCode, 0, firstError);
  assert.equal(secondCode, 0, secondError);
  assert.equal(await readFile(join(target, "version"), "utf8"), "previous");
  await assert.rejects(readFile(journal), { code: "ENOENT" });
});

test("a dead owner whose recovery is held by a live process still times out instead of spinning", { skip: process.platform !== "linux" }, async (t) => {
  const resource = await fixture(t);
  const lockPath = resourceLockPath(resource);
  const exited = spawn(process.execPath, ["-e", ""]);
  await new Promise((resolve) => exited.once("close", resolve));
  await mkdir(join(lockPath, ".reaping"), { recursive: true });
  await writeFile(join(lockPath, "owner.json"), JSON.stringify({ version: 1, token: "dead", pid: exited.pid, host: hostname(), resource }));
  await writeFile(join(lockPath, ".reaping", "owner.json"), JSON.stringify({ version: 1, token: "reaper", pid: process.pid, host: hostname(), resource }));
  const started = Date.now();
  await assert.rejects(acquireResourceLocks([resource], { timeoutMs: 300, pollIntervalMs: 20 }), { code: "PANORAMA_LOCK_TIMEOUT" });
  assert.ok(Date.now() - started < 5_000);
});
