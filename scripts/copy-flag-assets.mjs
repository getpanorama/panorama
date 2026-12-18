// SPDX-License-Identifier: Apache-2.0
import { cp, mkdir } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const source = resolve(root, "datasets/geography/global-countries/flags");
const outputDirectory = resolve(root, process.argv[2] ?? "dist");
const destination = resolve(outputDirectory, "datasets/geography/global-countries/flags");
await mkdir(destination, { recursive: true });
await cp(source, destination, { recursive: true, force: true });
console.log("Flag SVGs and their license copied into dist with the datasets.");
