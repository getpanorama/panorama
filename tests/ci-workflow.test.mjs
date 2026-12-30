// SPDX-License-Identifier: Apache-2.0
// The CI workflow and the rulesets, exercised for what they do: the steps of ci.yml are extracted and run in throwaway
// Git repositories, so a defect in the shell logic shows up here and not on the first merged pull request.
import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { cp, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { assess, parseRoles, protectedChanges } from "../scripts/check-protected-paths.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const environment = {
  ...Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith("GIT_") && name !== "NODE_TEST_CONTEXT")),
  GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1",
  GIT_AUTHOR_NAME: "Ana", GIT_AUTHOR_EMAIL: "ana@example.invalid", GIT_COMMITTER_NAME: "Ana", GIT_COMMITTER_EMAIL: "ana@example.invalid",
};
const checkScripts = ["leak-scan", "check-dco", "check-spdx", "verify-export-manifest", "check-protected-paths"];
let temporary;
let counter = 0;
let workflow;
let guard;
let publish;
const git = (cwd, ...args) => execFileSync("git", ["-C", cwd, ...args], { timeout: 600_000, killSignal: "SIGKILL", env: environment, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
const sha = (text) => createHash("sha256").update(text).digest("hex");

before(async () => {
  temporary = await mkdtemp(join(tmpdir(), "panorama-ci-"));
  workflow = await readFile(join(root, ".github/workflows/ci.yml"), "utf8");
  guard = await readFile(join(root, ".github/workflows/protected-paths.yml"), "utf8");
  publish = await readFile(join(root, ".github/workflows/publish.yml"), "utf8");
});
after(async () => { await rm(temporary, { recursive: true, force: true }); });

/** The text of one job, up to the next job. */
function jobText(name) {
  const start = workflow.indexOf(`\n  ${name}:\n`);
  assert.notEqual(start, -1, `job ${name} exists`);
  const rest = workflow.slice(start + 1);
  const next = rest.slice(1).search(/\n {2}[a-z][a-z-]*:\n/);
  return next === -1 ? rest : rest.slice(0, next + 1);
}

/** The shell script of a step, found by its name or by a fragment of its text. */
function stepScript(job, fragment) {
  const steps = jobText(job).split(/\n {6}- /).slice(1);
  const step = steps.find((text) => text.includes(fragment));
  assert.ok(step, `step with "${fragment}" in ${job}`);
  const lines = step.split("\n");
  const run = lines.findIndex((line) => /^ {8}run: /.test(line));
  assert.notEqual(run, -1, `step "${fragment}" runs a script`);
  if (!lines[run].endsWith("|")) return lines[run].replace(/^ {8}run: /, "");
  const body = [];
  for (const line of lines.slice(run + 1)) { if (line.trim() && !line.startsWith("          ")) break; body.push(line.replace(/^ {10}/, "")); }
  return body.join("\n");
}

function bash(script, cwd, env) {
  return spawnSync("bash", ["-eo", "pipefail", "-c", script], { timeout: 600_000, killSignal: "SIGKILL", cwd, env: { ...environment, ...env }, encoding: "utf8" });
}

/** A repository that looks like the public one: the check scripts, an export manifest and one exported file. */
async function publicLike() {
  const repository = join(temporary, `repo-${++counter}`);
  await mkdir(join(repository, "scripts"), { recursive: true });
  for (const name of checkScripts) await cp(join(root, "scripts", `${name}.mjs`), join(repository, "scripts", `${name}.mjs`));
  git(repository, "init", "-q", "-b", "main");
  await writeFile(join(repository, "a.txt"), "one\n");
  const files = { "a.txt": "one\n" };
  for (const name of checkScripts) files[`scripts/${name}.mjs`] = await readFile(join(repository, "scripts", `${name}.mjs`), "utf8");
  const write = async () => writeFile(join(repository, ".panorama-export.json"), JSON.stringify({ formatVersion: 2, sourceId: "a".repeat(64), files: Object.fromEntries(Object.entries(files).map(([path, text]) => [path, sha(text)])) }));
  await write();
  const commit = (message) => { git(repository, "add", "-A"); git(repository, "commit", "-q", "-m", message); return git(repository, "rev-parse", "HEAD").trim(); };
  return { repository, files, write, commit };
}

const exportIntegrity = (world, env) => {
  const runner = join(world.repository, "..", `runner-${++counter}`);
  const trusted = bash(stepScript("export-integrity", "Verification scripts from the base commit"), world.repository, { RUNNER_TEMP: runner, ...env });
  assert.equal(trusted.status, 0, trusted.stderr);
  return bash(stepScript("export-integrity", "Export manifest matches the files"), world.repository, { RUNNER_TEMP: runner, GITHUB_WORKSPACE: world.repository, ...env });
};

test("export-integrity stays green on main after a merged pull request, and is still a complete check on an export tag", async () => {
  const world = await publicLike();
  const first = world.commit("export");
  await writeFile(join(world.repository, "a.txt"), "one, edited by a pull request\n");
  const merged = world.commit("squash merge of a pull request");
  const common = { TRUSTED_SHA: merged };

  // The scenario that failed in the audit: a push to main whose change does not touch the manifest.
  const push = exportIntegrity(world, { ...common, EVENT_NAME: "push", REF_TYPE: "branch", PUSH_BEFORE: first, PR_BASE: "" });
  assert.equal(push.status, 0, push.stderr);
  assert.match(push.stdout, /nothing to verify/);
  const pullRequest = exportIntegrity(world, { ...common, EVENT_NAME: "pull_request", REF_TYPE: "branch", PR_BASE: first, PUSH_BEFORE: "" });
  assert.equal(pullRequest.status, 0, pullRequest.stderr);

  // Failing closed: an export tag, a first push, or a base that is not in the history is checked completely.
  for (const env of [{ EVENT_NAME: "push", REF_TYPE: "tag", PUSH_BEFORE: first, PR_BASE: "" },
    { EVENT_NAME: "push", REF_TYPE: "branch", PUSH_BEFORE: "0".repeat(40), PR_BASE: "" },
    { EVENT_NAME: "push", REF_TYPE: "branch", PUSH_BEFORE: "f".repeat(40), PR_BASE: "" }]) {
    const result = exportIntegrity(world, { ...common, ...env });
    assert.equal(result.status, 1, JSON.stringify(env));
    assert.match(result.stderr, /hash differs: a\.txt/);
  }

  // A change that does touch the manifest (an adoption) is verified, and passes when the manifest matches.
  world.files["a.txt"] = "one, edited by a pull request\n";
  await world.write();
  const adopted = world.commit("export 2");
  const adoption = exportIntegrity(world, { TRUSTED_SHA: adopted, EVENT_NAME: "push", REF_TYPE: "branch", PUSH_BEFORE: merged, PR_BASE: "" });
  assert.equal(adoption.status, 0, adoption.stderr);
  assert.match(adoption.stdout, /matches the files/);
});

test("a pull request cannot weaken the check that judges it: the scripts run from the base commit", async () => {
  const world = await publicLike();
  const base = world.commit("export");
  // The pull request replaces the scanner with one that approves everything, and adds a file that must never be public.
  await writeFile(join(world.repository, "scripts/leak-scan.mjs"), "process.exit(0);\n");
  await writeFile(join(world.repository, "CLAUDE.md"), "private instructions\n");
  world.commit("pull request that disables the scanner");
  const runner = join(temporary, `runner-${++counter}`);
  const env = { RUNNER_TEMP: runner, GITHUB_WORKSPACE: world.repository, TRUSTED_SHA: base };
  assert.equal(bash(stepScript("leak-scan", "Verification scripts from the base commit"), world.repository, env).status, 0);

  // What the pull request's own scanner says: nothing. That is the weakness the base copy removes.
  assert.equal(spawnSync(process.execPath, ["scripts/leak-scan.mjs", "--mode", "paths"], { timeout: 600_000, killSignal: "SIGKILL", cwd: world.repository }).status, 0);
  const judged = bash(stepScript("leak-scan", "Forbidden and withheld paths"), world.repository, env);
  assert.equal(judged.status, 1, "the scanner of the base commit still finds the forbidden file");
  assert.match(judged.stderr, /CLAUDE\.md: forbidden path/);
});

test("the private repository scans what it would export, and still looks for credentials in every file", async () => {
  for (const job of ["leak-scan", "secrets"]) {
    assert.match(stepScript(job, "What the scans read"), /if \[ -f "\$RUNNER_TEMP\/trusted\/scripts\/public-export\.mjs" \]/, `${job}: only a checkout with the exporter scans the export`);
    assert.match(jobText(job), /EXPORTER: \$\{\{ runner\.temp \}\}\/trusted\/scripts\/public-export\.mjs/, `${job}: the exporter comes from the base commit`);
  }
  assert.match(stepScript("leak-scan", "Forbidden and withheld paths"), /--root "\$\{SCAN_ROOT:-\$GITHUB_WORKSPACE\}"/);
  assert.match(stepScript("leak-scan", "SPDX identifiers"), /"\$\{SCAN_ROOT:-\$GITHUB_WORKSPACE\}"/);
  assert.match(stepScript("secrets", "Credentials and private or personal references"), /--root "\$\{SCAN_ROOT:-\$GITHUB_WORKSPACE\}"/);

  // A token and a key file in places the export never reads must still fail the jobs.
  const world = await publicLike();
  const base = world.commit("export");
  await mkdir(join(world.repository, "notes"), { recursive: true });
  await writeFile(join(world.repository, "notes/setup.md"), `token = "ghp_${"A".repeat(36)}"\n`);
  await writeFile(join(world.repository, "notes/server.pem"), "not really a key\n");
  world.commit("private notes");
  for (const [job, step, message] of [["leak-scan", "Credential files anywhere", /notes\/server\.pem: credential file/], ["secrets", "Credentials anywhere", /notes\/setup\.md: GitHub token/]]) {
    const runner = join(temporary, `runner-${++counter}`);
    const env = { RUNNER_TEMP: runner, GITHUB_WORKSPACE: world.repository, TRUSTED_SHA: base, LEAK_SCAN: join(runner, "trusted/scripts/leak-scan.mjs") };
    assert.equal(bash(stepScript(job, "Verification scripts from the base commit"), world.repository, env).status, 0);
    const result = bash(stepScript(job, step), world.repository, env);
    assert.equal(result.status, 1, `${job}: ${result.stdout}${result.stderr}`);
    assert.match(result.stderr, message);
  }
});

test("no verification step calls a script from the checked-out pull request", async () => {
  for (const name of checkScripts) {
    const direct = new RegExp(`node (\\./)?scripts/${name}\\.mjs`);
    assert.ok(!direct.test(workflow), `${name} must run from $RUNNER_TEMP/trusted, not from the checkout`);
  }
  for (const job of ["dco", "leak-scan", "secrets", "export-integrity"]) {
    assert.match(jobText(job), /git archive "\$TRUSTED_SHA" scripts/, `${job} extracts the base copy`);
    assert.match(jobText(job), /TRUSTED_SHA: \$\{\{ github\.event\.pull_request\.base\.sha/, `${job} takes it from the pull request base`);
  }
});

test("workflow safety: read-only token, no pull_request_target, every action pinned to a commit", async () => {
  assert.match(workflow, /^permissions:\n {2}contents: read$/m);
  assert.doesNotMatch(workflow, /pull_request_target/);
  assert.doesNotMatch(workflow, /secrets\./);
  assert.equal([...workflow.matchAll(/persist-credentials: false/g)].length, [...workflow.matchAll(/actions\/checkout@/g)].length, "no checkout leaves its token behind");
  const uses = [...workflow.matchAll(/uses:\s*(\S+)/g)].map((match) => match[1]);
  assert.ok(uses.length >= 3);
  for (const reference of uses) assert.match(reference, /@[0-9a-f]{40}$/, reference);
  assert.doesNotMatch(workflow, /: write/);
});

test("the DCO job exempts a dependency bot by the account that opened the pull request, not by a commit author", async () => {
  const job = jobText("dco");
  assert.match(job, /github\.event\.pull_request\.user\.login != 'dependabot\[bot\]'/);
  assert.match(job, /continue-on-error: \$\{\{ github\.event_name == 'push' \}\}/);
  assert.match(job, /--any-signoff/);
});

test("the protected-paths guard runs from the default branch and never runs code from the pull request", async () => {
  // In ci.yml the pull request itself would define the job, and could delete it.
  assert.doesNotMatch(workflow, /name: protected-paths/);
  assert.match(guard, /^on:\n {2}pull_request_target:\n/m);
  assert.doesNotMatch(guard, /^ {2}pull_request:/m);
  assert.match(guard, /ref: \$\{\{ github\.event\.repository\.default_branch \}\}/);
  assert.equal([...guard.matchAll(/actions\/checkout@/g)].length, 1);
  assert.doesNotMatch(guard, /: write|secrets\.|git (checkout|switch|merge|worktree)|npm |npx /);
  for (const match of guard.matchAll(/uses:\s*(\S+)/g)) assert.match(match[1], /@[0-9a-f]{40}$/);
  // Values a contributor controls reach the shell only as environment variables.
  assert.doesNotMatch(guard.slice(guard.indexOf("run: |")), /\$\{\{/);
});

test("the guard sees a protected file that the pull request deletes or renames", async () => {
  const world = await publicLike();
  const base = world.commit("export");
  git(world.repository, "mv", "scripts/leak-scan.mjs", "scripts/harmless.mjs");
  const head = world.commit("rename the scanner");
  const reviews = join(temporary, `reviews-${++counter}.json`);
  const judge = async (list) => {
    await writeFile(reviews, JSON.stringify(list));
    return spawnSync(process.execPath, [join(root, "scripts/check-protected-paths.mjs"), "--base", base, "--head", head, "--author", "eve", "--association", "NONE", "--reviews", reviews], { timeout: 600_000, killSignal: "SIGKILL", cwd: world.repository, encoding: "utf8" });
  };
  const refused = await judge([[]]);
  assert.equal(refused.status, 1);
  assert.match(refused.stderr, /scripts\/leak-scan\.mjs/);
  assert.equal((await judge([[{ state: "APPROVED", user: { login: "ana" }, author_association: "MEMBER", commit_id: head }]])).status, 0);
});

test("publish.yml: the job that can publish runs no project code, and publishes only the tarball it checked", async () => {
  assert.match(publish, /^on:\n {2}workflow_dispatch:/m);
  const [build, release] = publish.slice(publish.indexOf("\njobs:\n")).split("\n  publish:\n");
  assert.doesNotMatch(build, /id-token|environment:/);
  assert.match(release, /environment: npm-publish/);
  assert.match(release, /permissions:\n {6}id-token: write\n {4}steps:/);
  assert.doesNotMatch(release, /checkout@|npm (ci|install|test|run)|node /);
  assert.deepEqual([...publish.matchAll(/npm publish (.+)/g)].map((match) => match[1]), ['"$RUNNER_TEMP/package/getpanorama-data-$VERSION.tgz" --ignore-scripts --provenance --access public']);
  assert.ok(release.indexOf('test "$actual" = "$EXPECTED_INTEGRITY"') < release.indexOf("npm publish "));
  assert.doesNotMatch(publish, /NODE_AUTH_TOKEN|secrets\./);
  for (const match of publish.matchAll(/uses:\s*(\S+)/g)) assert.match(match[1], /@[0-9a-f]{40}$/);

  // The integrity step itself: the right tarball passes, one changed byte stops the job before anything is published.
  const runner = join(temporary, `runner-${++counter}`);
  await mkdir(join(runner, "package"), { recursive: true });
  const tarball = join(runner, "package/getpanorama-data-9.9.9.tgz");
  await writeFile(tarball, "tarball");
  const step = release.slice(release.indexOf("actual="), release.indexOf("- name: Publish the tarball")).replace(/^ {10}/gm, "");
  const env = { RUNNER_TEMP: runner, VERSION: "9.9.9", EXPECTED_INTEGRITY: `sha512-${createHash("sha512").update("tarball").digest("base64")}` };
  assert.equal(bash(step, temporary, env).status, 0);
  await writeFile(tarball, "tarbalL");
  assert.notEqual(bash(step, temporary, env).status, 0);
});

/** Problems with a ruleset, by its own content. */
function rulesetProblems(ruleset) {
  const problems = [];
  const types = new Set(ruleset.rules.map((rule) => rule.type));
  const immutable = ["update", "deletion", "non_fast_forward"].filter((type) => types.has(type));
  if (immutable.length && ruleset.bypass_actors.length) problems.push(`${ruleset.name}: ${immutable.join(", ")} can be bypassed`);
  if (ruleset.target === "tag" && types.has("creation") && immutable.length) problems.push(`${ruleset.name}: creation and immutability are in one ruleset`);
  return problems;
}

test("rulesets: nothing that can be bypassed protects a tag from being moved or deleted", async () => {
  const old = { name: "release-tags", target: "tag", bypass_actors: [{ actor_id: 5, actor_type: "RepositoryRole", bypass_mode: "always" }],
    rules: [{ type: "creation" }, { type: "update" }, { type: "deletion" }, { type: "non_fast_forward" }] };
  assert.equal(rulesetProblems(old).length, 2, "the audited configuration is detected as defective");

  const directory = join(root, ".github/rulesets");
  const rulesets = new Map();
  for (const file of (await readdir(directory)).filter((name) => name.endsWith(".json")).sort()) rulesets.set(file, JSON.parse(await readFile(join(directory, file), "utf8")));
  for (const [file, ruleset] of rulesets) assert.deepEqual(rulesetProblems(ruleset), [], file);
  const tagRules = [...rulesets.values()].filter((ruleset) => ruleset.target === "tag");
  const covered = new Set(tagRules.filter((ruleset) => !ruleset.bypass_actors.length).flatMap((ruleset) => ruleset.rules.map((rule) => rule.type)));
  for (const type of ["update", "deletion", "non_fast_forward"]) assert.ok(covered.has(type), `${type} on tags is enforced without bypass`);
  assert.ok(tagRules.some((ruleset) => ruleset.rules.some((rule) => rule.type === "creation") && ruleset.bypass_actors.length), "tag creation stays with the administrator");
  assert.deepEqual(rulesets.get("main-integrity.json").bypass_actors, [], "integrity of main has no bypass");
});

test("every check required by the integrity ruleset is a job of the workflow, and the other way round", async () => {
  const required = JSON.parse(await readFile(join(root, ".github/rulesets/main-integrity.json"), "utf8")).rules
    .find((rule) => rule.type === "required_status_checks").parameters.required_status_checks.map((check) => check.context).sort();
  const nodes = [...jobText("verify").match(/node: \[([^\]]+)\]/)[1].split(",").map((value) => value.trim())];
  const names = [];
  for (const match of `${workflow}${guard}`.matchAll(/\n {2}([a-z][a-z-]*):\n {4}name: ([^\n]+)/g)) {
    if (match[2].includes("matrix.node")) names.push(...nodes.map((node) => match[2].replace("${{ matrix.node }}", node)));
    else names.push(match[2]);
  }
  assert.deepEqual(names.sort(), required);
  const checks = JSON.parse(await readFile(join(root, ".github/rulesets/main-integrity.json"), "utf8")).rules.find((rule) => rule.type === "required_status_checks").parameters.required_status_checks;
  for (const check of checks) assert.equal(check.integration_id, 15368, `${check.context} must be reported by GitHub Actions`);
  assert.ok(required.includes("protected-paths"));
});

test("protected paths: weakening a verification mechanism needs a second reviewer, unless a maintainer opened it", async () => {
  assert.deepEqual(protectedChanges(["src/europe/index.ts", "README.md", "docs/cli.md"]), []);
  assert.deepEqual(protectedChanges(["scripts/leak-scan.mjs", ".github/workflows/ci.yml", "NOTICE", "CITATION.cff", "datasets/geography/global-cities/manifest.json", "package.json"]).length, 6);
  const review = (login, state = "APPROVED", association = "MEMBER", commit = "head") => [{ state, user: { login }, author_association: association, commit_id: commit }];
  const asContributor = (reviews) => assess({ files: [".github/workflows/ci.yml"], author: "eve", association: "CONTRIBUTOR", head: "head", reviews });

  assert.equal(assess({ files: ["src/a.ts"], author: "eve", association: "NONE" }).ok, true);
  const stranger = assess({ files: ["scripts/leak-scan.mjs"], author: "eve", association: "FIRST_TIME_CONTRIBUTOR", reviews: [] });
  assert.equal(stranger.ok, false);
  assert.match(stranger.message, /scripts\/leak-scan\.mjs/);
  assert.equal(asContributor([review("eve")]).ok, false, "self-approval does not count");
  assert.equal(asContributor([review("ana", "COMMENTED")]).ok, false);
  assert.equal(asContributor([review("mallory", "APPROVED", "NONE")]).ok, false, "an approval from a non-maintainer does not count");
  assert.equal(asContributor([[...review("ana")]]).ok, true, "reviews arrive per page");
  assert.equal(asContributor([review("ana")]).ok, true);
  assert.equal(asContributor([review("ana", "APPROVED", "MEMBER", "older")]).ok, false, "an approval of an earlier commit does not count");
  assert.equal(asContributor([review("ana"), review("ana", "CHANGES_REQUESTED")]).ok, false, "the latest verdict counts");
  assert.equal(asContributor([review("ana"), review("ana", "DISMISSED")]).ok, false);
  assert.equal(asContributor([review("ana"), review("ana", "COMMENTED")]).ok, true, "a later comment keeps the approval");
  assert.match(assess({ files: ["NOTICE"], author: "ana", association: "MEMBER" }).message, /without a second reviewer/);
});

test("protected paths: a repository role stands in for organization membership that GitHub hides", () => {
  const files = [".github/workflows/ci.yml"];
  const roles = parseRoles("ana\tadmin\nmia\tmaintain\nbob\twrite\ncarl\ttriage\neve\tread\n");
  // A private member opens the pull request: GitHub reports CONTRIBUTOR, the repository role says maintainer.
  assert.equal(assess({ files, author: "ana", association: "CONTRIBUTOR", roles }).ok, true);
  assert.equal(assess({ files, author: "mia", association: "CONTRIBUTOR", roles }).ok, true);
  assert.equal(assess({ files, author: "bob", association: "CONTRIBUTOR", roles }).ok, false, "write access is not a maintainer");
  assert.equal(assess({ files, author: "eve", association: "CONTRIBUTOR", roles }).ok, false);
  assert.equal(assess({ files, author: "zed", association: "CONTRIBUTOR", roles }).ok, false, "no role recorded means no role");
  const approval = (login) => [[{ state: "APPROVED", user: { login }, author_association: "CONTRIBUTOR", commit_id: "head" }]];
  const byEve = (reviewer) => assess({ files, author: "eve", association: "CONTRIBUTOR", head: "head", reviews: approval(reviewer), roles }).ok;
  assert.equal(byEve("bob"), true, "a hidden member with write access may approve");
  assert.equal(byEve("carl"), false, "triage may not approve");
  assert.equal(byEve("eve"), false, "still no self-approval");
  // The log is the same whether public membership or a repository role let someone through, and names no role.
  const byRole = assess({ files, author: "ana", association: "CONTRIBUTOR", roles }).message;
  assert.equal(byRole, assess({ files, author: "ana", association: "MEMBER" }).message);
  assert.doesNotMatch(byRole, /\b(admin|maintain|write|triage|member|role)\b/i);
});

test("protected paths: every doubt about a role counts as no role", () => {
  const roles = parseRoles([
    "ana\tadmin", "ana\tread",            // two lines that disagree
    "bob\tAdmin", "carl\trelease-manager", // unexpected case, custom role
    "dan\twrite\textra", "eve admin",       // wrong number of fields
    "-x\tadmin", "a/b\tadmin", "dependabot[bot]\tadmin", "\tadmin", "", // not a login
    "fay\tmaintain", "fay\tmaintain",       // a repeated, consistent line is fine
  ].join("\n"));
  assert.equal(roles.get("ana"), "none");
  for (const login of ["bob", "carl", "dan", "eve", "-x", "a/b", "dependabot[bot]"]) assert.equal(roles.has(login), false, login);
  assert.equal(roles.get("fay"), "maintain");
  const files = ["scripts/leak-scan.mjs"];
  assert.equal(assess({ files, author: "ana", association: "CONTRIBUTOR", roles }).ok, false);
  assert.equal(assess({ files, author: "bob", association: "CONTRIBUTOR", roles }).ok, false);
  // A role never removes what author_association already allows.
  assert.equal(assess({ files, author: "ana", association: "MEMBER", roles }).ok, true);
});

test("protected paths: the role lookup asks for no new permission and fails closed", () => {
  const permissions = guard.slice(guard.indexOf("    permissions:"), guard.indexOf("    steps:"));
  assert.deepEqual(permissions.trim().split("\n").map((line) => line.trim()), ["permissions:", "contents: read", "pull-requests: read"]);
  assert.match(guard, /collaborators\/\$login\/permission" --jq \.role_name 2>\/dev\/null\)" \|\| role=""/);
  assert.match(guard, /case "\$role" in admin\|maintain\|write\|triage\|read\) ;; \*\) role=none ;; esac/);
  assert.match(guard, /case "\$login" in ""\|-\*\|\*\[!A-Za-z0-9-\]\*\) continue ;; esac/);
  assert.match(guard, /--roles "\$RUNNER_TEMP\/roles\.tsv"/);
  assert.doesNotMatch(guard, /cat "\$RUNNER_TEMP\/roles\.tsv"|upload-artifact|echo "\$role"/);
});

test("protected paths: a roles file that was named but cannot be read stops the check", async () => {
  const world = await publicLike();
  const base = world.commit("export");
  await writeFile(join(world.repository, "NOTICE"), "changed\n");
  const head = world.commit("touch a protected file");
  const reviews = join(temporary, `reviews-${++counter}.json`);
  await writeFile(reviews, "[[]]");
  const run = (extra) => spawnSync(process.execPath, [join(root, "scripts/check-protected-paths.mjs"), "--base", base, "--head", head, "--author", "ana", "--association", "CONTRIBUTOR", "--reviews", reviews, ...extra], { timeout: 600_000, killSignal: "SIGKILL", cwd: world.repository, encoding: "utf8" });
  assert.notEqual(run(["--roles", join(temporary, "missing.tsv")]).status, 0);
  const roles = join(temporary, `roles-${counter}.tsv`);
  await writeFile(roles, "ana\tadmin\n");
  assert.equal(run(["--roles", roles]).status, 0);
  await writeFile(roles, "ana\tread\n");
  assert.equal(run(["--roles", roles]).status, 1);
});

test("publish.yml: the release job only attaches the checked build's spreadsheets, after publishing", async () => {
  // The job ends at the next blank line before a top-level entry (the comment of the MCP Registry job).
  const start = publish.indexOf("\n  release:\n");
  const end = publish.indexOf("\n\n  ", start + 1);
  const release = publish.slice(start, end < 0 ? undefined : end);
  assert.match(release, /needs: publish/);
  assert.match(release, /permissions:\n {6}contents: write\n {4}steps:/);
  assert.doesNotMatch(release, /checkout@|id-token|environment:|npm |node |secrets\./);
  assert.match(release, /gh release create "v\$VERSION" --repo "\$GITHUB_REPOSITORY" --verify-tag/);
  const build = publish.slice(publish.indexOf("\n  build:\n"), publish.indexOf("\n  publish:\n"));
  assert.match(build, /cp dist-public\/downloads\/\* "\$RUNNER_TEMP\/release\/"/);
});

test("publish.yml: the MCP Registry job runs only the pinned, verified publisher, after publishing, and cannot fail the release", () => {
  const job = publish.slice(publish.indexOf("\n  mcp-registry:\n"));
  assert.match(job, /needs: publish/);
  assert.match(job, /continue-on-error: true/);
  assert.match(job, /permissions:\n {6}id-token: write\n {4}env:/);
  assert.doesNotMatch(job, /checkout@|environment:|npm |secrets\.|releases\/latest/);
  assert.match(job, /MCP_PUBLISHER_VERSION: v\d+\.\d+\.\d+/);
  assert.match(job, /MCP_PUBLISHER_SHA256: [0-9a-f]{64}\n/);
  assert.match(job, /sha256sum --check/);
  // Only GitHub's own actions are allowed in this repository: a third-party action stops the whole workflow at startup.
  assert.doesNotMatch(publish, /uses: (?!actions\/)/);
  assert.match(job, /\.\/mcp-publisher login github-oidc/);
});
