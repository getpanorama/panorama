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
const under = (path, entry) => path === entry || path.startsWith(`${entry}/`);
const shipped = (path) => packageJson.files.some((entry) => !entry.startsWith("!") && under(path, entry))
  && !packageJson.files.some((entry) => entry.startsWith("!") && under(path, entry.slice(1)));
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

test("the English README's summary matches the manifests", async () => {
  const readme = await read("README.en.md");
  const counts = async (path) => JSON.parse(await readFile(join(root, "datasets", path, "manifest.json"), "utf8")).counts;
  const number = (value) => value.toLocaleString("en-US");
  const summary = readme.split("\n").find((line) => line.startsWith("**What's inside:**"));
  assert.ok(summary, "README.en.md has a summary line");
  assert.ok(summary.includes(`${number((await counts("geography/global-countries")).countriesOrAreas)} countries and territories`), summary);
  assert.ok(summary.includes(`${number((await counts("geography/global-cities")).places)} places`), summary);
  assert.ok(summary.includes(`${(await counts("economics/bcb-ptax")).currencies} currencies`), summary);
  assert.ok(summary.includes(`${number((await counts("demography/eurostat-nuts3-population")).regions)} European regions`), summary);
});

test("the data transparency pages match the catalog, and every published hash can be recomputed from the exports", async () => {
  const result = spawnSync(process.execPath, ["scripts/build-data-trust.mjs", "--check"], { cwd: root, encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr);
  const { createHash } = await import("node:crypto");
  const { listDatasets, getDataset } = await import("@getpanorama/data");
  const page = await read("docs/data-trust.en.md");
  for (const { id } of listDatasets()) {
    const [, exportName, specifier] = page.match(new RegExp(`\\| \`${id}\` \\|[\\s\\S]*?\\| To recompute \\| \`(\\w+)\` from \`([^\`]+)\` \\|`)) ?? [];
    assert.ok(specifier, `${id}: no recompute row`);
    const records = (await import(specifier))[exportName];
    assert.equal(createHash("sha256").update(JSON.stringify(records)).digest("hex"), getDataset(id).contentSha256, id);
  }
});

test("every recipe, in both languages, runs against the package and prints no undefined", async () => {
  for (const file of ["docs/receitas.md", "docs/recipes.en.md"]) {
    const blocks = [...(await read(file)).matchAll(/```js\n([\s\S]*?)```/g)].map(([, code]) => code);
    assert.ok(blocks.length >= 6, file);
    for (const code of blocks) {
      const result = spawnSync(process.execPath, ["--no-warnings", "--input-type=module", "-e", code], { cwd: root, encoding: "utf8" });
      assert.equal(result.status, 0, `${file}: ${result.stderr}\n${code}`);
      assert.ok(result.stdout.trim().length > 0 && !/undefined/.test(result.stdout), `${file}: ${result.stdout}\n${code}`);
    }
  }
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

test("the API reference, in both languages, names every export subpath and every runtime export", async () => {
  for (const file of ["docs/public-api.md", "docs/public-api.en.md"]) {
    const reference = await read(file);
    for (const subpath of Object.keys(packageJson.exports)) {
      const specifier = `@getpanorama/data${subpath.slice(1)}`;
      const row = reference.split("\n").find((line) => line.startsWith(`| \`${specifier}\` |`));
      assert.ok(row, `${specifier} has no row in ${file}`);
      if (["./all", "./global"].includes(subpath)) continue; // Described by reference to the other rows.
      for (const name of Object.keys(await import(specifier))) assert.match(row, new RegExp(`\`${name}[(\`]`), `${file}, ${specifier}: ${name}`);
    }
  }
});

// A translation that falls behind shows up as a different shape: a section, list item, table row or code line missing.
const translations = [["README.md", "README.en.md"], ["COMECE-AQUI.md", "GETTING-STARTED.md"], ["docs/public-api.md", "docs/public-api.en.md"], ["docs/data-trust.md", "docs/data-trust.en.md"], ["ROADMAP.md", "ROADMAP.en.md"], ["docs/receitas.md", "docs/recipes.en.md"]];

test("each English document keeps the shape of its Portuguese original and links to it", async () => {
  const shape = (text) => {
    const lines = text.split("\n");
    let inCode = false;
    const counts = { headings: 0, items: 0, rows: 0, code: 0 };
    for (const line of lines) {
      if (line.startsWith("```")) { inCode = !inCode; continue; }
      if (inCode) counts.code += 1;
      else if (/^#{1,6} /.test(line)) counts.headings += 1;
      else if (/^\s*- /.test(line)) counts.items += 1;
      else if (line.startsWith("|")) counts.rows += 1;
    }
    return counts;
  };
  for (const [original, english] of translations) {
    const [pt, en] = [await read(original), await read(english)];
    assert.deepEqual(shape(en), shape(pt), `${english} no longer mirrors ${original}`);
    assert.ok(pt.includes(`[English](${english.split("/").pop()})`), `${original} links to ${english}`);
    assert.ok(en.includes(`[Português](${original.split("/").pop()})`), `${english} links to ${original}`);
  }
});

test("the README example runs against the package and its dataset table matches the catalog", async () => {
  const { listDatasets } = await import("@getpanorama/data");
  for (const file of ["README.md", "README.en.md"]) {
    const readme = await read(file);
    const [, example] = readme.match(/```ts\n([\s\S]*?)```/);
    const result = spawnSync(process.execPath, ["--no-warnings", "--input-type=module", "-e", example], { cwd: root, encoding: "utf8" });
    assert.equal(result.status, 0, `${file}: ${result.stderr}`);
    assert.doesNotMatch(result.stdout, /undefined/, file);
    for (const dataset of listDatasets()) assert.ok(readme.includes(`| \`${dataset.id}\` |`), `${file}: ${dataset.id}`);
  }
});
