// SPDX-License-Identifier: Apache-2.0
import { mkdtemp, rm } from "node:fs/promises";
import { readFileSync } from "node:fs";
import { execFileSync, spawnSync } from "node:child_process";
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
  // The PTAX file keeps one rolling year, so test the month of its latest bulletin.
  const ptaxCsv = resolve(root, "dist-public/downloads/cotacoes-ptax-historico.csv");
  const usdDates = readFileSync(ptaxCsv, "utf8").split("\n").filter((line) => line.startsWith('"USD"')).map((line) => line.split(";")[2].replaceAll('"', ""));
  const ptaxMonth = usdDates.sort().at(-1).slice(0, 7);
  const ptax = execFileSync(process.env.PYTHON ?? "python3", [resolve(root, "docs/examples/python/ptax_month.py"),
    "--csv", ptaxCsv, "--currency", "USD", "--month", ptaxMonth], { cwd: root, encoding: "utf8" });
  const ptaxLines = ptax.trim().split("\n");
  const ptaxDays = ptaxLines.slice(0, -1).map((line) => /^(\d{4}-\d{2}-\d{2})  buy (\d+\.\d{4})  sell (\d+\.\d{4})$/.exec(line));
  const ptaxAverage = /^Average selling rate: (\d+\.\d{4})$/.exec(ptaxLines.at(-1));
  const ptaxSells = ptaxDays.map((match) => Number(match?.[3]));
  if (ptaxDays.length !== usdDates.filter((date) => date.startsWith(`${ptaxMonth}-`)).length || ptaxDays.some((match) => !match?.[1].startsWith(`${ptaxMonth}-`))
    || !ptaxAverage || Number(ptaxAverage[1]) < Math.min(...ptaxSells) || Number(ptaxAverage[1]) > Math.max(...ptaxSells)) {
    throw new Error(`ptax_month.py printed an unexpected result:\n${ptax}`);
  }
  process.stdout.write(ptax);
  const ptaxOutsideRange = spawnSync(process.env.PYTHON ?? "python3", [resolve(root, "docs/examples/python/ptax_month.py"),
    "--csv", ptaxCsv, "--currency", "USD", "--month", "1999-01"], { cwd: root, encoding: "utf8" });
  if (ptaxOutsideRange.status === 0 || !ptaxOutsideRange.stderr.includes("No PTAX entries for USD in 1999-01")) throw new Error(`ptax_month.py did not reject a month outside the file:\n${ptaxOutsideRange.stdout}${ptaxOutsideRange.stderr}`);
} finally {
  await rm(temporary, { recursive: true, force: true });
}
