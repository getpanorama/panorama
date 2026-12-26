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
    "--rootDir", resolve(root, "docs/examples/typescript"), "--outDir", temporary,
    resolve(root, "docs/examples/typescript/query.ts")], { cwd: root, stdio: "inherit" });
  execFileSync(process.execPath, [resolve(temporary, "query.js")], { cwd: root, stdio: "inherit" });
  execFileSync(process.env.PYTHON ?? "python3", [resolve(root, "docs/examples/python/query_countries.py"),
    "--csv", resolve(root, "dist-public/downloads/paises-e-territorios.csv"), "--code", "BR"], { cwd: root, stdio: "inherit" });
  const places = execFileSync(process.env.PYTHON ?? "python3", [resolve(root, "docs/examples/python/list_cities.py"),
    "--csv", resolve(root, "dist-public/downloads/lugares-povoados-do-mundo.csv"), "--code", "BR"], { cwd: root, encoding: "utf8" });
  if (!places.includes("Salvador (Bahia)")) throw new Error(`list_cities.py printed an unexpected list:\n${places}`);
  process.stdout.write(places);
  const areaCode = execFileSync(process.env.PYTHON ?? "python3", [resolve(root, "docs/examples/python/ddd_lookup.py"),
    "--csv", resolve(root, "dist-public/downloads/ddd-por-estado.csv"), "--ddd", "11"], { cwd: root, encoding: "utf8" });
  if (!areaCode.includes("São Paulo")) throw new Error(`ddd_lookup.py printed an unexpected result:\n${areaCode}`);
  process.stdout.write(areaCode);
} finally {
  await rm(temporary, { recursive: true, force: true });
}
