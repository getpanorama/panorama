// SPDX-License-Identifier: Apache-2.0
import { acquireResourceLocks } from "../../sources/shared/resource-lock.mjs";
import { writeFile } from "node:fs/promises";

const [resource, holdMs = "60000", timeoutMs = "5000", label = "worker"] = process.argv.slice(2);
try {
  const release = await acquireResourceLocks([resource], { timeoutMs: Number(timeoutMs), pollIntervalMs: 20 });
  process.stdout.write(`${JSON.stringify({ state: "locked", pid: process.pid, label })}\n`);
  await new Promise((resolve) => setTimeout(resolve, Number(holdMs)));
  await release();
  process.stdout.write(`${JSON.stringify({ state: "released", pid: process.pid, label })}\n`);
} catch (error) {
  await writeFile(`${resource}.worker-error-${label}`, `${error.code ?? error.name}: ${error.message}\n`).catch(() => {});
  await new Promise((resolve) => process.stderr.write(`${JSON.stringify({ state: "error", code: error.code ?? null, message: error.message, label })}\n`, resolve));
  process.exitCode = 2;
}
