// SPDX-License-Identifier: Apache-2.0
import test from "node:test";
import assert from "node:assert/strict";
import { nextDatasetVersion } from "../sources/shared/dataset-version.mjs";

test("dataset versions remain stable when normalized content is unchanged", () => {
  assert.equal(nextDatasetVersion({ datasetVersion: "1.2.3", contentSha256: "same" }, "same"), "1.2.3");
});

test("dataset versions bump patch when content changes", () => {
  assert.equal(nextDatasetVersion({ datasetVersion: "1.2.3", contentSha256: "old" }, "new"), "1.2.4");
});

test("new datasets start at 0.1.0", () => {
  assert.equal(nextDatasetVersion(null, "new"), "0.1.0");
});
