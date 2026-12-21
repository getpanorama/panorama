// SPDX-License-Identifier: Apache-2.0
import { mkdtemp, rm } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { dirname, resolve, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const temporary = await mkdtemp(join(root, ".panorama-example-run-"));
try {
  execFileSync(process.execPath, [resolve(root, "node_modules/typescript/bin/tsc"),
    "--ignoreConfig", "--target", "ES2022", "--module", "NodeNext", "--moduleResolution", "NodeNext", "--skipLibCheck",
    "--rootDir", resolve(root, "docs/exemplos/typescript"), "--outDir", temporary,
    resolve(root, "docs/exemplos/typescript/consultar.ts")], { cwd: root, stdio: "inherit" });
  execFileSync(process.execPath, [resolve(temporary, "consultar.js")], { cwd: root, stdio: "inherit" });
  execFileSync(process.env.PYTHON ?? "python3", [resolve(root, "docs/exemplos/python/consultar_paises.py"),
    "--csv", resolve(root, "dist-public/downloads/paises-e-territorios.csv"), "--code", "BR"], { cwd: root, stdio: "inherit" });
} finally {
  await rm(temporary, { recursive: true, force: true });
}
