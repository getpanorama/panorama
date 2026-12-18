// SPDX-License-Identifier: Apache-2.0
import { recoverDirectoryPromotion } from "../../sources/shared/transactional-directory.mjs";
import { writeFile } from "node:fs/promises";

const [journal, target] = process.argv.slice(2);
try {
  await recoverDirectoryPromotion(journal, [target]);
} catch (error) {
  await writeFile(`${journal}.worker-error-${process.pid}`, `${error.code ?? error.name}: ${error.message}\n`).catch(() => {});
  await new Promise((resolve) => process.stderr.write(`${error.code ?? error.name}: ${error.message}\n`, resolve));
  process.exitCode = 2;
}
