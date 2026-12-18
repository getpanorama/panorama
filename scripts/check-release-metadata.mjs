// SPDX-License-Identifier: Apache-2.0
import { access, readFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const manifest = JSON.parse(await readFile(resolve(root, "package.json"), "utf8"));
const blockers = [];
// The private repository must stay unpublishable by npm itself; only an export (it has a manifest) is publishable.
const exported = await access(resolve(root, ".panorama-export.json")).then(() => true, () => false);
if (exported && manifest.private !== false) blockers.push("an exported copy must set private:false");
if (!exported && manifest.private !== true) blockers.push("the private repository must keep private:true; publish from the exported public copy");
if (typeof manifest.license !== "string" || !manifest.license.trim() || manifest.license === "UNLICENSED") blockers.push("package code license has not been selected and authorized");
if (blockers.length) {
  console.error("Release blocked by software distribution metadata:");
  for (const blocker of blockers) console.error(`- ${blocker}`);
  console.error("Do not change these fields until the copyright holders authorize a code license and public distribution.");
  process.exitCode = 1;
} else console.log(`Release metadata passed (${manifest.license}).`);
