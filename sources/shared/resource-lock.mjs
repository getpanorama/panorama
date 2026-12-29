// SPDX-License-Identifier: Apache-2.0
import { createHash, randomUUID } from "node:crypto";
import { access, mkdir, mkdtemp, readFile, rename, rm, writeFile } from "node:fs/promises";
import { readFileSync, renameSync, rmSync } from "node:fs";
import { basename, dirname, resolve } from "node:path";
import { hostname } from "node:os";
import { setTimeout as delay } from "node:timers/promises";

const held = new Map();
const pending = new Map();
const owned = new Map();
const host = hostname();
let exitHooksInstalled = false;

export class ResourceLockTimeoutError extends Error {
  constructor(resource, owner) {
    super(`Timed out waiting for Panorama resource lock: ${resource}${owner ? ` (owner pid ${owner.pid} on ${owner.host})` : ""}`);
    this.name = "ResourceLockTimeoutError";
    this.code = "PANORAMA_LOCK_TIMEOUT";
  }
}

function getProcessStartToken(pid) {
  if (process.platform !== "linux") return null;
  try {
    const stat = readFileSync(`/proc/${pid}/stat`, "utf8");
    const tail = stat.slice(stat.lastIndexOf(")") + 1).trim().split(/\s+/);
    return tail[19] ?? null; // Linux proc stat field 22 (starttime).
  } catch (error) {
    if (error?.code === "ENOENT" || error?.code === "ESRCH") return null;
    return null;
  }
}

function processState(owner) {
  if (!owner || !Number.isInteger(owner.pid) || typeof owner.host !== "string") return "unknown";
  if (owner.host !== host) return "unknown";
  try { process.kill(owner.pid, 0); }
  catch (error) {
    if (error?.code === "ESRCH") return "dead";
    if (error?.code === "EPERM") return "alive";
    return "unknown";
  }
  const currentStart = getProcessStartToken(owner.pid);
  if (owner.processStartToken && currentStart && owner.processStartToken !== currentStart) return "dead";
  // On platforms without a process-start token, a live PID is treated as occupied.
  return "alive";
}

function lockPathFor(resource) {
  const absolute = resolve(resource);
  const digest = createHash("sha256").update(absolute).digest("hex").slice(0, 16);
  return joinPath(dirname(absolute), `.${basename(absolute)}.panorama-lock-${digest}`);
}

function joinPath(...parts) { return parts.join(process.platform === "win32" ? "\\" : "/"); }

async function readOwner(lockPath) {
  try { return JSON.parse(await readFile(joinPath(lockPath, "owner.json"), "utf8")); }
  catch (error) {
    if (error?.code === "ENOENT") return null;
    throw new Error(`Cannot read resource lock owner at ${lockPath}: ${error.message}`, { cause: error });
  }
}

function readOwnerSync(lockPath) {
  try { return JSON.parse(readFileSync(joinPath(lockPath, "owner.json"), "utf8")); }
  catch { return null; }
}

async function publishLock(lockPath, resource, timeoutMs) {
  const owner = {
    version: 1,
    token: randomUUID(),
    pid: process.pid,
    host,
    processStartToken: getProcessStartToken(process.pid),
    resource,
    acquiredAt: new Date().toISOString(),
  };
  const staging = await mkdtemp(`${lockPath}.init-`);
  await writeFile(joinPath(staging, "owner.json"), `${JSON.stringify(owner)}\n`, { flag: "wx" });
  try {
    await rename(staging, lockPath);
    owned.set(owner.token, { lockPath, owner });
    installExitHooks();
    return owner;
  } catch (error) {
    await rm(staging, { recursive: true, force: true });
    if (["EEXIST", "ENOTEMPTY"].includes(error?.code) || await exists(lockPath)) return null;
    throw error;
  }
}

async function exists(path) {
  try { await access(path); return true; }
  catch (error) { if (error?.code === "ENOENT") return false; throw error; }
}

async function tryRecoverAbandoned(lockPath, observedOwner) {
  if (processState(observedOwner) !== "dead") return false;
  const reaperPath = joinPath(lockPath, ".reaping");
  try { await mkdir(reaperPath); }
  catch (error) {
    if (error?.code === "EEXIST") {
      const reaper = await readOwner(reaperPath);
      const reaperState = processState(reaper);
      if (reaperState === "dead") {
        throw new Error(`A previous lock recovery was interrupted at ${reaperPath}; inspect and remove it only after verifying pid ${reaper?.pid} is no longer active.`);
      }
      return false;
    }
    if (error?.code === "ENOENT") return false;
    throw error;
  }

  const reaperOwner = {
    version: 1, token: randomUUID(), pid: process.pid, host,
    processStartToken: getProcessStartToken(process.pid), resource: observedOwner.resource,
    recoveringToken: observedOwner.token, acquiredAt: new Date().toISOString(),
  };
  try {
    await writeFile(joinPath(reaperPath, "owner.json"), `${JSON.stringify(reaperOwner)}\n`, { flag: "wx" });
    const currentOwner = await readOwner(lockPath);
    if (!currentOwner || currentOwner.token !== observedOwner.token || processState(currentOwner) !== "dead") return false;
    const quarantine = `${lockPath}.abandoned-${observedOwner.token}`;
    await rename(lockPath, quarantine);
    await rm(quarantine, { recursive: true, force: true });
    return true;
  } catch (error) {
    if (error?.code === "ENOENT") return false;
    throw error;
  } finally {
    // If the lock was not moved, retire only this process's recovery marker.
    if (await exists(lockPath)) {
      const currentReaper = await readOwner(reaperPath);
      if (currentReaper?.token === reaperOwner.token) await rm(reaperPath, { recursive: true, force: true });
    }
  }
}

async function acquireOne(resource, { timeoutMs, pollIntervalMs }) {
  const absolute = resolve(resource);
  const lockPath = lockPathFor(absolute);
  const deadline = Date.now() + timeoutMs;
  let lastOwner;
  while (true) {
    try { await mkdir(dirname(lockPath), { recursive: true }); }
    catch (error) { throw new Error(`Cannot create lock parent for ${absolute}: ${error.message}`, { cause: error }); }
    const owner = await publishLock(lockPath, absolute, timeoutMs);
    if (owner) return owner;
    lastOwner = await readOwner(lockPath);
    if (!lastOwner) {
      if (!await exists(lockPath)) continue;
      // A published lock always has owner metadata. Do not reclaim malformed state by existence alone.
      throw new Error(`Resource lock exists without valid owner metadata at ${lockPath}; manual inspection is required.`);
    }
    const state = processState(lastOwner);
    // Retry at once only after a recovery; otherwise wait like any busy lock, so the deadline still applies.
    if (state === "dead" && await tryRecoverAbandoned(lockPath, lastOwner)) continue;
    if (Date.now() >= deadline) throw new ResourceLockTimeoutError(absolute, lastOwner);
    await delay(Math.min(pollIntervalMs, Math.max(1, deadline - Date.now())));
  }
}

async function releaseOne(owner) {
  const record = owned.get(owner.token);
  if (!record) return;
  const current = await readOwner(record.lockPath);
  if (current?.token !== owner.token) {
    owned.delete(owner.token);
    throw new Error(`Refusing to release a resource lock owned by another process: ${record.lockPath}`);
  }
  const retiredPath = `${record.lockPath}.released-${owner.token}`;
  try { await rename(record.lockPath, retiredPath); }
  catch (error) {
    if (error?.code === "ENOENT") { owned.delete(owner.token); return; }
    throw error;
  }
  const retiredOwner = await readOwner(retiredPath);
  if (retiredOwner?.token !== owner.token) {
    if (!await exists(record.lockPath)) await rename(retiredPath, record.lockPath).catch(() => {});
    owned.delete(owner.token);
    throw new Error(`Refusing to remove a retired resource lock with a different owner token: ${retiredPath}`);
  }
  await rm(retiredPath, { recursive: true, force: true });
  owned.delete(owner.token);
}

function releaseOneSync(token, record) {
  const current = readOwnerSync(record.lockPath);
  if (current?.token === token) {
    const retiredPath = `${record.lockPath}.released-${token}`;
    try {
      renameSync(record.lockPath, retiredPath);
      const retired = readOwnerSync(retiredPath);
      if (retired?.token === token) rmSync(retiredPath, { recursive: true, force: true });
      else if (!readOwnerSync(record.lockPath)) renameSync(retiredPath, record.lockPath);
    } catch { /* Leave the lock or quarantine for verified manual/stale recovery. */ }
  }
  owned.delete(token);
}

function installExitHooks() {
  if (exitHooksInstalled) return;
  exitHooksInstalled = true;
  process.on("exit", () => {
    for (const [token, record] of owned) releaseOneSync(token, record);
  });
  for (const [signal, code] of [["SIGINT", 130], ["SIGTERM", 143]]) {
    process.once(signal, () => process.exit(code));
  }
}

/** Acquire exclusive locks for resources in a stable order; release is idempotent. */
export async function acquireResourceLocks(resources, options = {}) {
  const timeoutMs = options.timeoutMs ?? Number(process.env.PANORAMA_LOCK_TIMEOUT_MS ?? 30_000);
  const pollIntervalMs = options.pollIntervalMs ?? 50;
  if (!Number.isFinite(timeoutMs) || timeoutMs < 0) throw new RangeError("timeoutMs must be a non-negative finite number.");
  const absoluteResources = [...new Set(resources.map((resource) => resolve(resource)))].sort();
  const acquired = [];
  try {
    for (const resource of absoluteResources) {
      const alreadyHeld = [...held.values()].find((entry) => entry.resource === resource);
      if (alreadyHeld) {
        alreadyHeld.references += 1;
        acquired.push({ resource, reentrant: true, entry: alreadyHeld });
      } else {
        let acquisition = pending.get(resource);
        if (!acquisition) {
          acquisition = acquireOne(resource, { timeoutMs, pollIntervalMs }).then((owner) => {
            const entry = { resource, owner, references: 0 };
            held.set(owner.token, entry);
            return entry;
          }).finally(() => pending.delete(resource));
          pending.set(resource, acquisition);
        }
        const entry = await acquisition;
        entry.references += 1;
        acquired.push({ resource, reentrant: true, entry });
      }
    }
  } catch (error) {
    await releaseAcquired(acquired);
    throw error;
  }
  let released = false;
  return async () => {
    if (released) return;
    released = true;
    await releaseAcquired(acquired);
  };
}

async function releaseAcquired(acquired) {
  const errors = [];
  for (const item of [...acquired].reverse()) {
    item.entry.references -= 1;
    if (item.entry.references > 0) continue;
    held.delete(item.entry.owner.token);
    try { await releaseOne(item.entry.owner); }
    catch (error) { errors.push(error); }
  }
  if (errors.length) throw new AggregateError(errors, "One or more Panorama resource locks could not be released safely.");
}

export function resourceLockPath(resource) { return lockPathFor(resource); }
