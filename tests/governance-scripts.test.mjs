// SPDX-License-Identifier: Apache-2.0
// The repository-protection scripts, exercised against throwaway directories and Git repositories.
import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { compileExtraPatterns, leakScan } from "../scripts/leak-scan.mjs";
import { dcoProblems } from "../scripts/check-dco.mjs";
import { manifestProblems } from "../scripts/verify-export-manifest.mjs";
import { checkSpdx, spdxLine, withSpdx } from "../scripts/check-spdx.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const environment = {
  ...Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith("GIT_"))),
  GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1",
};
let temporary;
let counter = 0;
const fresh = () => join(temporary, `case-${++counter}`);
const git = (cwd, ...args) => execFileSync("git", ["-C", cwd, ...args], { timeout: 600_000, killSignal: "SIGKILL", env: environment, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });

async function put(base, path, content) {
  await mkdir(dirname(join(base, path)), { recursive: true });
  await writeFile(join(base, path), content);
}

async function repository() {
  const directory = fresh();
  await mkdir(directory, { recursive: true });
  git(directory, "init", "-q");
  return directory;
}

function commit(cwd, message, author = ["Ana", "ana@example.invalid"]) {
  git(cwd, "add", "-A");
  execFileSync("git", ["-C", cwd, "commit", "-q", "--allow-empty", "-m", message], {
    timeout: 600_000, killSignal: "SIGKILL", env: { ...environment, GIT_AUTHOR_NAME: author[0], GIT_AUTHOR_EMAIL: author[1], GIT_COMMITTER_NAME: author[0], GIT_COMMITTER_EMAIL: author[1] },
    stdio: "ignore",
  });
  return git(cwd, "rev-parse", "HEAD").trim();
}

before(async () => { temporary = await mkdtemp(join(tmpdir(), "panorama-governance-")); });
after(async () => { await rm(temporary, { recursive: true, force: true }); });

test("leak scan accepts a clean tree and reports each kind of problem", async () => {
  const clean = fresh();
  await put(clean, "src/index.ts", "export const ok = 1;\n");
  await put(clean, "README.md", "Dados do Banco Mundial são citados em texto, não em dados.\n");
  assert.deepEqual(await leakScan(clean), []);

  const dirty = fresh();
  const files = {
    "docs/internal/PLAN.md": "x", "src/br/index.ts": "x", "CLAUDE.md": "x", ".env": "A=1", "keys/server.pem": "x", ".aws/config": "x",
    "datasets/economics/world-bank-indicators/manifest.json": "{}",
    "datasets/labor/ilostat-unemployment/manifest.json": "{}", "sources/ilostat/import.mjs": "x",
    "src/a.ts": "const path = '/home/someone/project';",
    "src/c.ts": `const token = "${"ghp_"}${"a".repeat(36)}";`,
    "src/d.ts": "const apiKey = 'abcdefghijklmnop1234';",
    "datasets/geography/x/records.json": '[{"fonte":"Banco Mundial"}]',
    "downloads/dados.csv": "fonte\nIBGE\n",
  };
  for (const [path, content] of Object.entries(files)) await put(dirty, path, content);
  const found = await leakScan(dirty);
  const byFile = Object.fromEntries(found.map((item) => [item.file, item.rule]));
  for (const path of ["docs/internal/PLAN.md", "src/br/index.ts", "CLAUDE.md", ".env", "keys/server.pem", ".aws/config",
    "datasets/economics/world-bank-indicators/manifest.json"]) assert.equal(byFile[path], "forbidden path", path);
  for (const path of ["datasets/labor/ilostat-unemployment/manifest.json", "sources/ilostat/import.mjs"]) {
    assert.match(byFile[path], /withheld/, path);
  }
  assert.equal(byFile["src/a.ts"], "personal path");
  assert.equal(byFile["src/c.ts"], "GitHub token");
  assert.equal(byFile["src/d.ts"], "hard-coded credential");
  assert.equal(byFile["datasets/geography/x/records.json"], "data from a source that is not cleared");
  assert.equal(byFile["downloads/dados.csv"], "data from a source that is not cleared");
});

// The public scanner knows no names. The private repository supplies them, so that this file can be public.
test("extra patterns supplied by the caller are applied, and the scanner itself names no one", async () => {
  const directory = fresh();
  await put(directory, "src/a.ts", "// owner: someone-private, repo: acme-private-repo\n");
  assert.deepEqual(await leakScan(directory), [], "without extra patterns nothing is reported");
  const extra = compileExtraPatterns([{ pattern: "acme-private-repo", rule: "private repository name" }, { pattern: "someone-private", rule: "personal identifier" }]);
  assert.deepEqual((await leakScan(directory, "all", extra)).map((item) => item.rule).sort(), ["personal identifier", "private repository name"]);
  assert.throws(() => compileExtraPatterns([{ pattern: "", rule: "x" }]), /needs a pattern and a rule/);
});

test("leak scan modes separate path rules from content rules", async () => {
  const directory = fresh();
  await put(directory, "CLAUDE.md", "x");
  await put(directory, "src/c.ts", `const token = "${"ghp_"}${"b".repeat(36)}";`);
  assert.deepEqual((await leakScan(directory, "paths")).map((item) => item.file), ["CLAUDE.md"]);
  assert.deepEqual((await leakScan(directory, "secrets")).map((item) => item.file), ["src/c.ts"]);
});

test("DCO check requires a sign-off that matches the author, and a forged bot identity gets no exemption", async () => {
  const cwd = await repository();
  const base = commit(cwd, "base");
  commit(cwd, "ok\n\nSigned-off-by: Ana <ana@example.invalid>");
  commit(cwd, "missing sign-off");
  commit(cwd, "wrong person\n\nSigned-off-by: Bob <bob@example.invalid>");
  commit(cwd, "bump", ["dependabot[bot]", "49699333+dependabot[bot]@users.noreply.github.com"]);
  commit(cwd, "case differs\n\nSigned-off-by: Ana <ANA@example.invalid>");
  const problems = dcoProblems(cwd, base, "HEAD");
  // The forged "bot" commit is reported like any other commit without a sign-off.
  assert.equal(problems.length, 3, problems.join("\n"));
  assert.match(problems[0], /no "Signed-off-by/);
  assert.match(problems[1], /does not match the author/);
  assert.match(problems[2], /no "Signed-off-by/);
  assert.deepEqual(dcoProblems(cwd, "HEAD", "HEAD"), []);
});

test("export manifest check finds changed, missing and unlisted files", async () => {
  const cwd = await repository();
  const hash = (text) => createHash("sha256").update(text).digest("hex");
  await put(cwd, "a.txt", "one");
  await put(cwd, "b.txt", "two");
  await put(cwd, ".panorama-export.json", JSON.stringify({ formatVersion: 2, sourceId: "a".repeat(64), files: { "a.txt": hash("one"), "b.txt": hash("two") } }));
  commit(cwd, "export");
  assert.deepEqual(await manifestProblems(cwd), []);
  await put(cwd, "a.txt", "changed");
  await put(cwd, "c.txt", "new");
  git(cwd, "add", "-A");
  assert.deepEqual(await manifestProblems(cwd), ["hash differs: a.txt", "not in the export: c.txt"]);
  await rm(join(cwd, "b.txt"));
  assert.ok((await manifestProblems(cwd)).includes("listed but missing: b.txt"));
  await put(cwd, ".panorama-export.json", JSON.stringify({ formatVersion: 1, sourceCommit: "x" }));
  assert.deepEqual(await manifestProblems(cwd), [".panorama-export.json has an unknown format"]);
});

test("SPDX identifiers: detection, placement after a shebang, and fixing", async () => {
  assert.equal(withSpdx(`${spdxLine}\ncode\n`), `${spdxLine}\ncode\n`);
  assert.equal(withSpdx("code\n"), `${spdxLine}\ncode\n`);
  assert.equal(withSpdx("#!/usr/bin/env node\ncode\n"), `#!/usr/bin/env node\n${spdxLine}\ncode\n`);
  const directory = fresh();
  await put(directory, "src/a.ts", "export const a = 1;\n");
  await put(directory, "scripts/b.mjs", "#!/usr/bin/env node\nconsole.log(1);\n");
  await put(directory, "tests/c.test.mjs", `${spdxLine}\n`);
  await put(directory, "node_modules/x/index.mjs", "ignored\n");
  assert.deepEqual(await checkSpdx(directory), ["scripts/b.mjs", "src/a.ts"]);
  assert.deepEqual(await checkSpdx(directory, { fix: true }), ["scripts/b.mjs", "src/a.ts"]);
  assert.deepEqual(await checkSpdx(directory), []);
});

// The private checkout also holds code that is not Apache-2.0; on the public repository every code file must carry it.
test("every code file of the public repository carries its SPDX identifier", { skip: existsSync(join(root, "docs/internal")) && "private checkout" }, async () => {
  assert.deepEqual(await checkSpdx(root), []);
});
