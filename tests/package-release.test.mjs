// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { findBlockedPackageDatasets } from "../scripts/check-package-datasets.mjs";

test("package license gate blocks datasets explicitly awaiting publication review", async () => {
  const root = await mkdtemp(join(tmpdir(), "panorama-package-gate-"));
  try {
    const manifestDirectory = join(root, "datasets", "geography", "br-administrative-divisions");
    await mkdir(manifestDirectory, { recursive: true });
    await writeFile(join(manifestDirectory, "manifest.json"), JSON.stringify({
      id: "br-administrative-divisions",
      license: { status: "review-required-before-publication" },
    }));

    const blocked = await findBlockedPackageDatasets(root);
    assert.equal(blocked[0]?.id, "br-administrative-divisions");
    assert.ok(blocked[0]?.reasons.includes("legacy license status blocks distribution"));
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("package license gate passes datasets whose manifests have no blocking status", async () => {
  const root = await mkdtemp(join(tmpdir(), "panorama-package-gate-"));
  try {
    const manifestDirectory = join(root, "datasets", "demography", "example");
    await mkdir(manifestDirectory, { recursive: true });
    await writeFile(join(manifestDirectory, "manifest.json"), JSON.stringify({
      id: "example",
      name: "Example data",
      source: { name: "Example source", license: "CC0" },
      counts: { rows: 1 },
      contentSha256: "a".repeat(64),
      rightsReview: {
        status: "conditional",
        reviewedAt: "2026-12-12",
        evidence: ["https://example.org/terms"],
        reviewMethod: "documented terms review",
        scope: "the example snapshot",
        note: "reuse with attribution",
      },
    }));

    assert.deepEqual(await findBlockedPackageDatasets(root), []);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("package license gate blocks a redistribution policy awaiting publication review", async () => {
  const root = await mkdtemp(join(tmpdir(), "panorama-package-gate-"));
  try {
    const manifestDirectory = join(root, "datasets", "economics", "example");
    await mkdir(manifestDirectory, { recursive: true });
    await writeFile(join(manifestDirectory, "manifest.json"), JSON.stringify({
      id: "example",
      redistribution: { status: "review-required-before-publication" },
    }));

    assert.equal((await findBlockedPackageDatasets(root))[0]?.id, "example");
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("a new conditional review cannot override a legacy publication block", async () => {
  const root = await mkdtemp(join(tmpdir(), "panorama-package-gate-"));
  try {
    const directory = join(root, "datasets", "example");
    await mkdir(directory, { recursive: true });
    await writeFile(join(directory, "manifest.json"), JSON.stringify({
      id: "example", name: "Example", source: { name: "Source" }, counts: { rows: 1 }, contentSha256: "c".repeat(64),
      license: { status: "review-required-before-publication" },
      rightsReview: { status: "conditional", reviewedAt: "2026-12-12", evidence: ["https://example.org"] },
    }));
    assert.ok((await findBlockedPackageDatasets(root))[0]?.reasons.includes("legacy license status blocks distribution"));
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("package license gate fails closed on missing, unknown, prohibited and incomplete rights records", async () => {
  const root = await mkdtemp(join(tmpdir(), "panorama-package-gate-"));
  try {
    const createManifest = async (id, rightsReview, license = "CC BY 4.0") => {
      const directory = join(root, "datasets", id);
      await mkdir(directory, { recursive: true });
      await writeFile(join(directory, "manifest.json"), JSON.stringify({
        id,
        name: id,
        source: { name: "Source", license },
        counts: { rows: 1 },
        contentSha256: "b".repeat(64),
        ...(rightsReview ? { rightsReview } : {}),
      }));
    };
    await createManifest("missing", undefined);
    await createManifest("unknown", { status: "unknown", reviewedAt: "2026-12-12", evidence: ["https://example.org"] });
    await createManifest("prohibited", { status: "prohibited", reviewedAt: "2026-12-12", evidence: ["https://example.org"] });
    await createManifest("incomplete", { status: "conditional", reviewedAt: "2026-12-12", evidence: [] });
    await createManifest("unknown-license", { status: "conditional", reviewedAt: "2026-12-12", evidence: ["https://example.org"], reviewMethod: "review", scope: "snapshot", note: "conditions" }, "unknown");

    const blocked = await findBlockedPackageDatasets(root);
    assert.deepEqual(blocked.map(({ id }) => id), ["incomplete", "missing", "prohibited", "unknown-license", "unknown"]);
    assert.ok(blocked.find(({ id }) => id === "unknown-license")?.reasons.some((reason) => reason.includes("unknown or missing license")));
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("package license gate fails closed when no dataset manifests are present", async () => {
  const root = await mkdtemp(join(tmpdir(), "panorama-package-gate-"));
  try {
    assert.equal((await findBlockedPackageDatasets(root))[0]?.id, "package-datasets");
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
