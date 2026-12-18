// SPDX-License-Identifier: Apache-2.0
import { withTransactionalDirectory } from "../sources/shared/transactional-directory.mjs";

/** Run every public build phase in a sibling stage and promote only after validation. */
export async function buildPublicArtifacts(outputDirectory, operations) {
  if (typeof operations?.generateSchemas !== "function"
    || typeof operations?.compile !== "function"
    || typeof operations?.assemble !== "function"
    || typeof operations?.validate !== "function") {
    throw new TypeError("Public build operations must define generateSchemas, compile, assemble, and validate callbacks.");
  }
  return withTransactionalDirectory(outputDirectory, {
    build: async (stage) => {
      await operations.generateSchemas(stage);
      await operations.compile(stage);
      await operations.assemble(stage);
    },
    validate: operations.validate,
    hooks: operations.hooks,
  });
}
