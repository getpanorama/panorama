// SPDX-License-Identifier: Apache-2.0
import { access, cp, mkdir, mkdtemp, readFile, readdir, rename, rm, stat, writeFile } from "node:fs/promises";
import { basename, dirname, join, resolve } from "node:path";
import { randomUUID } from "node:crypto";
import { acquireResourceLocks } from "./resource-lock.mjs";

/**
 * Build a complete directory beside its destination, validate it, then promote it.
 * Directory renames stay on the same filesystem. A handled promotion error rolls
 * back the old directory. This is not a power-loss-safe multi-operation transaction.
 */
export async function withTransactionalDirectory(targetDirectory, { build, validate, hooks = {} }) {
  const target = resolve(targetDirectory);
  const releaseLocks = await acquireTransactionalResourceLocks([target]);
  let stage;
  try {
    ({ stage } = await createStagingDirectory(target));
    await build(stage);
    await validate(stage);
    await promoteDirectory(stage, target, hooks);
  } finally {
    try { if (stage) await rm(stage, { recursive: true, force: true }); }
    finally { await releaseLocks(); }
  }
}

/** Copy the current directory into a sibling staging directory before editing it. */
export async function withStagedDirectory(targetDirectory, { build, validate, hooks = {} }) {
  const target = resolve(targetDirectory);
  const releaseLocks = await acquireTransactionalResourceLocks([target]);
  let stage;
  try {
    ({ stage } = await createStagingDirectory(target, { copyExisting: true }));
    await build(stage);
    await validate(stage);
    await promoteDirectory(stage, target, hooks);
  } finally {
    try { if (stage) await rm(stage, { recursive: true, force: true }); }
    finally { await releaseLocks(); }
  }
}

export async function createStagingDirectory(targetDirectory, { copyExisting = false } = {}) {
  const target = resolve(targetDirectory);
  const stage = await mkdtemp(join(dirname(target), `.${basename(target)}.stage-`));
  try {
    if (copyExisting && await exists(target)) {
      for (const entry of await readdir(target)) {
        await cp(join(target, entry), join(stage, entry), { recursive: true, force: true, errorOnExist: false });
      }
    }
    return { target, stage };
  } catch (error) {
    await rm(stage, { recursive: true, force: true });
    throw error;
  }
}

async function exists(path) {
  try { await access(path); return true; }
  catch (error) { if (error?.code === "ENOENT") return false; throw error; }
}

function journalFor(target) {
  return join(dirname(target), `.${basename(target)}.transaction.json`);
}

async function readJournalTargets(path) {
  try {
    const journal = JSON.parse(await readFile(path, "utf8"));
    return validateJournalEntries(path, journal).map((entry) => entry.target);
  } catch (error) {
    if (error?.code === "ENOENT") return [];
    throw error;
  }
}

function validateJournalEntries(path, journal) {
  if (journal.version !== 1 || !Array.isArray(journal.entries)) throw new Error(`Invalid promotion journal: ${path}`);
  const targets = new Set();
  return journal.entries.map((entry) => {
    if (typeof entry?.target !== "string" || typeof entry.stage !== "string" || typeof entry.backup !== "string"
      || typeof entry.hadPrevious !== "boolean") {
      throw new Error(`Unsafe or malformed path in promotion journal ${path}; journal retained.`);
    }
    const target = resolve(entry.target);
    const stage = resolve(entry.stage);
    const backup = resolve(entry.backup);
    if (dirname(stage) !== dirname(target) || dirname(backup) !== dirname(target)
      || !basename(stage).startsWith(`.${basename(target)}.stage-`)
      || !basename(backup).startsWith(`.${basename(target)}.previous-`)
      || targets.has(target)) {
      throw new Error(`Unsafe or malformed path in promotion journal ${path}; journal retained.`);
    }
    targets.add(target);
    return { target, stage, backup, hadPrevious: entry.hadPrevious };
  });
}

/** Acquire the full, sorted lock set implied by pending journals, then recover under those locks. */
export async function acquireTransactionalResourceLocks(resources) {
  const initial = [...new Set(resources.map((resource) => resolve(resource)))];
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const resourceSet = new Set(initial);
    const journalPaths = new Set();
    const scanned = new Set();
    while (true) {
      const next = [...resourceSet].filter((resource) => !scanned.has(resource));
      if (!next.length) break;
      for (const resource of next) {
        scanned.add(resource);
        const path = journalFor(resource);
        journalPaths.add(path);
        for (const target of await readJournalTargets(path)) resourceSet.add(target);
      }
    }
    const lockedResources = [...resourceSet].sort();
    const releaseLocks = await acquireResourceLocks(lockedResources);
    try {
      let changed = false;
      for (const resource of lockedResources) {
        const targets = await readJournalTargets(journalFor(resource));
        if (targets.some((target) => !resourceSet.has(target))) { changed = true; break; }
      }
      if (changed) {
        await releaseLocks();
        continue;
      }
      for (const path of journalPaths) await recoverDirectoryPromotionLocked(path);
      return releaseLocks;
    } catch (error) {
      await releaseLocks();
      throw error;
    }
  }
  throw new Error("Transaction journals kept changing while Panorama locks were being acquired; retry after inspecting concurrent updates.");
}

export async function promoteDirectory(stageDirectory, targetDirectory, hooks = {}) {
  return promoteDirectorySet([{ stage: stageDirectory, target: targetDirectory }], hooks);
}

export async function recoverDirectoryFor(targetDirectory) {
  const target = resolve(targetDirectory);
  const releaseLocks = await acquireTransactionalResourceLocks([target]);
  await releaseLocks();
}

/** Roll back handled failures across a set of sibling-directory promotions. */
export async function promoteDirectorySet(entries, hooks = {}, requestedJournalPath) {
  if (!entries.length) return;
  const normalized = entries.map(({ stage, target }) => ({ stage: resolve(stage), target: resolve(target) }));
  const journalPath = resolve(requestedJournalPath ?? journalFor(normalized[0].target));
  const releaseLocks = await acquireTransactionalResourceLocks([...normalized.map(({ target }) => target), ...await readJournalTargets(journalPath)]);
  try {
    await recoverDirectoryPromotionLocked(journalPath);
    return await promoteDirectorySetLocked(normalized, hooks, journalPath);
  } finally {
    await releaseLocks();
  }
}

async function promoteDirectorySetLocked(normalized, hooks = {}, journalPath) {
  for (const entry of normalized) {
    if (dirname(entry.stage) !== dirname(entry.target)) throw new Error("Each staging directory must be beside its destination.");
    if ((await stat(dirname(entry.stage))).dev !== (await stat(dirname(entry.target))).dev) {
      throw new Error("Staging and destination must be on the same filesystem.");
    }
  }
  journalPath = resolve(journalPath);
  const state = [];
  let journalTemp;
  try {
    for (const [index, entry] of normalized.entries()) {
      const record = { ...entry, backup: join(dirname(entry.target), `.${basename(entry.target)}.previous-${randomUUID()}`), hadPrevious: await exists(entry.target), previousMoved: false, promoted: false };
      state.push(record);
    }
    journalTemp = `${journalPath}.${randomUUID()}.tmp`;
    await mkdir(dirname(journalPath), { recursive: true });
    await writeFile(journalTemp, JSON.stringify({ version: 1, entries: state.map(({ stage, target, backup, hadPrevious }) => ({ stage, target, backup, hadPrevious })) }));
    await rename(journalTemp, journalPath);
    for (const [index, record] of state.entries()) {
      if (record.hadPrevious) {
        await rename(record.target, record.backup);
        record.previousMoved = true;
      }
      await hooks.afterBackup?.({ ...record, index });
    }
    for (const [index, record] of state.entries()) {
      await rename(record.stage, record.target);
      record.promoted = true;
      await hooks.afterPromotion?.({ ...record, index });
    }
  } catch (error) {
    try {
      if (journalTemp) await rm(journalTemp, { force: true });
      if (await exists(journalPath)) await recoverDirectoryPromotionLocked(journalPath);
    } catch (rollbackError) {
      const backups = state.filter((record) => record.previousMoved).map((record) => record.backup).join(", ");
      throw new AggregateError([error, rollbackError], `Promotion failed and rollback was incomplete. Previous directories remain at: ${backups}`);
    }
    throw error;
  }
  try { await rm(journalPath, { force: true }); }
  catch (error) {
    try { await recoverDirectoryPromotionLocked(journalPath); }
    catch (rollbackError) { throw new AggregateError([error, rollbackError], "Could not retire the promotion journal or restore its previous generation."); }
    throw error;
  }
  for (const record of state) {
    if (record.hadPrevious) {
      try { await rm(record.backup, { recursive: true, force: true }); }
      catch (error) { console.warn(`Promoted successfully; previous generation remains at ${record.backup}: ${error.message}`); }
    }
  }
}

/** Restore an interrupted promotion from its journal before another update starts. */
export async function recoverDirectoryPromotion(journalPath, fallbackResources = []) {
  const path = resolve(journalPath);
  const releaseLocks = await acquireTransactionalResourceLocks([...fallbackResources, ...await readJournalTargets(path)]);
  try { return await recoverDirectoryPromotionLocked(path); }
  finally { await releaseLocks(); }
}

async function recoverDirectoryPromotionLocked(path) {
  let journal;
  try { journal = JSON.parse(await readFile(path, "utf8")); }
  catch (error) { if (error?.code === "ENOENT") return; throw new Error(`Cannot read promotion journal ${path}: ${error.message}`, { cause: error }); }
  const entries = validateJournalEntries(path, journal);
  for (const { target, stage, backup, hadPrevious } of entries.reverse()) {
    const targetExists = await exists(target);
    const backupExists = await exists(backup);
    const stageExists = await exists(stage);
    if (backupExists) {
      if (targetExists) await rm(target, { recursive: true, force: true });
      await rename(backup, target);
    } else if (!hadPrevious && !stageExists && targetExists) {
      await rm(target, { recursive: true, force: true });
    } else if (hadPrevious && !targetExists) {
      throw new Error(`Previous directory and backup are both missing for ${target}; journal retained.`);
    }
    if (stageExists) await rm(stage, { recursive: true, force: true });
  }
  await rm(path, { force: true });
}
