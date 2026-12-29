// SPDX-License-Identifier: Apache-2.0
import test from "node:test";
import { execFileSync } from "node:child_process";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");

test("installed package works from an isolated external consumer project", () => {
  execFileSync(process.execPath, [resolve(root, "scripts/verify-public-consumer.mjs")], { timeout: 600_000, killSignal: "SIGKILL", cwd: root, stdio: "inherit" });
});
