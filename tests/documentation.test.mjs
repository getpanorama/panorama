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

test("the README's table of what is inside matches the manifests", async () => {
  const readme = await read("README.md");
  const counts = async (path) => JSON.parse(await readFile(join(root, "datasets", path, "manifest.json"), "utf8")).counts;
  const number = (value) => value.toLocaleString("en-US");
  // The "What's inside" table states the main counts, in rows narrow enough not to scroll sideways.
  const summary = readme.slice(readme.indexOf("## What's inside"), readme.indexOf("## Without writing code"));
  for (const row of summary.split("\n").filter((line) => line.startsWith("|"))) assert.ok(row.length <= 60, `README.md table row too wide: ${row}`);
  assert.ok(summary.includes(`${number((await counts("geography/global-countries")).countriesOrAreas)} countries and territories`), summary);
  assert.ok(summary.includes(`${number((await counts("geography/global-cities")).places)} places`), summary);
  assert.ok(summary.includes(`${(await counts("economics/bcb-ptax")).currencies} currencies`), summary);
  assert.ok(summary.includes(`${number((await counts("demography/eurostat-nuts3-population")).regions)} European regions`), summary);
});

test("the data transparency pages match the catalog, and every published hash can be recomputed from the exports", async () => {
  const result = spawnSync(process.execPath, ["scripts/build-data-trust.mjs", "--check"], { timeout: 600_000, killSignal: "SIGKILL", cwd: root, encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr);
  const { createHash } = await import("node:crypto");
  const { listDatasets, getDataset } = await import("@getpanorama/data");
  const page = await read("docs/data-trust.md");
  for (const { id } of listDatasets()) {
    const [, hash, exportName, specifier] = page.match(new RegExp(`- \\*\\*Dataset:\\*\\* \`${id}\`\n[\\s\\S]*?- \\*\\*Content SHA-256:\\*\\* \`([0-9a-f]{64})\`\n- \\*\\*To recompute:\\*\\* \`(\\w+)\` from \`([^\`]+)\`\n`)) ?? [];
    assert.ok(specifier, `${id}: no recompute line`);
    assert.equal(hash, getDataset(id).contentSha256, `${id}: published hash`);
    const records = (await import(specifier))[exportName];
    assert.equal(createHash("sha256").update(JSON.stringify(records)).digest("hex"), getDataset(id).contentSha256, id);
  }
});

test("every recipe runs against the package and prints no undefined", async () => {
  for (const file of ["docs/recipes.md"]) {
    const blocks = [...(await read(file)).matchAll(/```js\n([\s\S]*?)```/g)].map(([, code]) => code);
    assert.ok(blocks.length >= 6, file);
    for (const code of blocks) {
      const result = spawnSync(process.execPath, ["--no-warnings", "--input-type=module", "-e", code], { timeout: 600_000, killSignal: "SIGKILL", cwd: root, encoding: "utf8" });
      assert.equal(result.status, 0, `${file}: ${result.stderr}\n${code}`);
      assert.ok(result.stdout.trim().length > 0 && !/undefined/.test(result.stdout), `${file}: ${result.stdout}\n${code}`);
    }
  }
});

test("every recipe type-checks as TypeScript with strict on, as the recipes page says", async () => {
  const { mkdtemp, rm, writeFile } = await import("node:fs/promises");
  const blocks = [...(await read("docs/recipes.md")).matchAll(/```js\n([\s\S]*?)```/g)].map(([, code]) => code);
  // Inside the repository, so "@getpanorama/data" resolves to this package by its own name.
  const directory = await mkdtemp(join(root, ".recipe-tsc-"));
  try {
    const files = await Promise.all(blocks.map(async (code, index) => { const file = join(directory, `recipe-${index}.mts`); await writeFile(file, code); return file; }));
    const result = spawnSync(process.execPath, ["node_modules/typescript/bin/tsc", "--ignoreConfig", "--strict", "--noEmit", "--module", "nodenext",
      "--moduleResolution", "nodenext", "--target", "es2022", "--skipLibCheck", ...files], { timeout: 600_000, killSignal: "SIGKILL", cwd: root, encoding: "utf8" });
    assert.equal(result.status, 0, result.stdout + result.stderr);
  } finally {
    await rm(directory, { recursive: true, force: true });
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
  for (const document of [...documents, "docs/examples/typescript/query.ts"]) {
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
  for (const file of ["docs/public-api.md"]) {
    const reference = await read(file);
    // File exports (the flag SVGs, package.json) are not modules: the reference names them in prose.
    assert.match(reference, /@getpanorama\/data\/flags\//, `${file} does not explain the flag files`);
    for (const [subpath, entry] of Object.entries(packageJson.exports)) {
      if (typeof entry === "string") continue;
      const specifier = `@getpanorama/data${subpath.slice(1)}`;
      const start = reference.indexOf(`\n#### \`${specifier}\`\n`);
      assert.ok(start >= 0, `${specifier} has no section in ${file}`);
      const rest = reference.slice(start + 1);
      const next = rest.slice(1).search(/\n#{2,4} /);
      const row = next < 0 ? rest : rest.slice(0, next + 1);
      if (["./all", "./global"].includes(subpath)) continue; // Described by reference to the other sections.
      for (const name of Object.keys(await import(specifier))) assert.match(row, new RegExp(`\`${name}[(\`]`), `${file}, ${specifier}: ${name}`);
    }
  }
});

// A translation that falls behind shows up as a different shape: a section, list item, table row or code line missing.
const translations = [];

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

test("the README example runs against the package and names every dataset's import", async () => {
  const { listDatasets } = await import("@getpanorama/data");
  for (const file of ["README.md"]) {
    const readme = await read(file);
    const [, example] = readme.match(/```js\n([\s\S]*?)```/);
    const result = spawnSync(process.execPath, ["--no-warnings", "--input-type=module", "-e", example], { timeout: 600_000, killSignal: "SIGKILL", cwd: root, encoding: "utf8" });
    assert.equal(result.status, 0, `${file}: ${result.stderr}`);
    assert.doesNotMatch(result.stdout, /undefined/, file);
    for (const dataset of listDatasets()) assert.ok(readme.includes(`\`${dataset.packageSubpath.replace("@getpanorama/data/", "")}`), `${file}: ${dataset.id}`);
  }
});

test("the MCP Registry name in package.json is the one the Publish workflow lists, with a description the registry accepts", async () => {
  const packageJson = JSON.parse(await read("package.json"));
  const workflow = await read(".github/workflows/publish.yml");
  assert.equal(packageJson.mcpName, "io.github.getpanorama/data");
  assert.ok(workflow.includes(`name: "${packageJson.mcpName}"`), "publish.yml lists another server name");
  const description = /description: "([^"]+)",\n\s+websiteUrl:/.exec(workflow)?.[1];
  assert.ok(description && description.length <= 100, "the registry refuses descriptions over 100 characters");
  assert.match(workflow, /packageArguments: \[\{ type: "positional", value: "mcp" \}\]/, "the server starts with `npx @getpanorama/data mcp`");
});
