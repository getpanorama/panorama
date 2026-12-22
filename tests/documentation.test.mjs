// SPDX-License-Identifier: Apache-2.0
import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { dirname, join, normalize, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const read = (path) => readFile(resolve(root, path), "utf8");
const packageJson = JSON.parse(await read("package.json"));
const shipped = (path) => packageJson.files.some((entry) => path === entry || path.startsWith(`${entry}/`));
const documents = [...packageJson.files.filter((path) => path.endsWith(".md")), "docs/agents.md"];

test("the README's summary of what is inside matches the manifests", async () => {
  const readme = await readFile(join(root, "README.md"), "utf8");
  const counts = async (path) => JSON.parse(await readFile(join(root, "datasets", path, "manifest.json"), "utf8")).counts;
  const number = (value) => value.toLocaleString("pt-BR");
  const summary = readme.split("\n").find((line) => line.startsWith("**O que vem dentro:**"));
  assert.ok(summary, "README has a summary line");
  assert.ok(summary.includes(`${number((await counts("geography/global-countries")).countriesOrAreas)} países e territórios`), summary);
  assert.ok(summary.includes(`${number((await counts("geography/global-cities")).places)} lugares do mundo`), summary);
  assert.ok(summary.includes(`PTAX para ${(await counts("economics/bcb-ptax")).currencies} moedas`), summary);
  assert.ok(summary.includes(`${number((await counts("demography/eurostat-nuts3-population")).regions)} regiões europeias`), summary);
});

test("relative links in packaged documents resolve inside the package", async () => {
  for (const document of packageJson.files.filter((path) => path.endsWith(".md"))) {
    for (const [, target] of (await read(document)).matchAll(/\]\((?!https?:|#|mailto:)([^)#]+)/g)) {
      const path = normalize(join(dirname(document), target));
      assert.ok(shipped(path) && existsSync(resolve(root, path)), `${document} links to ${target}, which the package does not contain`);
    }
  }
});

test("documented package imports and subpaths exist", async () => {
  for (const document of [...documents, "docs/exemplos/typescript/consultar.ts"]) {
    const text = await read(document);
    for (const [, names, specifier] of text.matchAll(/import\s*\{([^}]+)\}\s*from\s*"(@getpanorama\/data[^"]*)"/g)) {
      const module = await import(specifier);
      for (const name of names.split(",").map((value) => value.trim()).filter(Boolean)) {
        assert.ok(name in module, `${document}: ${specifier} does not export ${name}`);
      }
    }
    assert.doesNotMatch(text, /@panorama\//, `${document} uses the old package name`);
  }
});

test("the API reference names every export subpath and every runtime export", async () => {
  const reference = await read("docs/public-api.md");
  for (const subpath of Object.keys(packageJson.exports)) {
    const specifier = `@getpanorama/data${subpath.slice(1)}`;
    const row = reference.split("\n").find((line) => line.startsWith(`| \`${specifier}\` |`));
    assert.ok(row, `${specifier} has no row in docs/public-api.md`);
    if (["./all", "./global"].includes(subpath)) continue; // Described by reference to the other rows.
    for (const name of Object.keys(await import(specifier))) assert.match(row, new RegExp(`\`${name}[(\`]`), `${specifier}: ${name}`);
  }
});

test("the README example runs against the package and its dataset table matches the catalog", async () => {
  const [, example] = (await read("README.md")).match(/```ts\n([\s\S]*?)```/);
  const result = spawnSync(process.execPath, ["--no-warnings", "--input-type=module", "-e", example], { cwd: root, encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr);
  assert.doesNotMatch(result.stdout, /undefined/);
  const { listDatasets } = await import("@getpanorama/data");
  const readme = await read("README.md");
  for (const dataset of listDatasets()) assert.ok(readme.includes(`| \`${dataset.id}\` |`), dataset.id);
});
