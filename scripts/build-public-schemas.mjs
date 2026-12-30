// SPDX-License-Identifier: Apache-2.0
import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { readCities } from "../sources/shared/city-files.mjs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const schemaDirectory = resolve(root, process.argv[2] ?? "schemas");
await mkdir(schemaDirectory, { recursive: true });
const datasets = [
  { id: "global-countries", file: "datasets/geography/global-countries/countries.json", key: ["id"], relationships: [{ field: "neighbourIds", cardinality: "many-to-many", targetResource: "global-countries", targetField: "id" }] },
  { id: "global-cities", file: "datasets/geography/global-cities/by-country", parts: true, key: ["id"], foreignKeys: [{ fields: ["countryId"], reference: { resource: "global-countries", fields: ["id"] } }] },
  { id: "bcb-ptax", file: "datasets/economics/bcb-ptax/observations.json", key: ["baseCurrency", "quoteCurrency", "referenceDate"] },
  { id: "eurostat-nuts3-population", file: "datasets/demography/eurostat-nuts3-population/observations.json", key: ["id"], foreignKeys: [{ fields: ["countryId"], reference: { resource: "global-countries", fields: ["id"] } }] },
  { id: "weekly-trends", file: "datasets/trends/weekly-trends/observations.json", key: ["id"], foreignKeys: [{ fields: ["countryId"], reference: { resource: "global-countries", fields: ["id"] } }] },
  { id: "br-area-codes", file: "datasets/geography/br-area-codes/area-codes.json", key: ["areaCode"], foreignKeys: [{ fields: ["countryId"], reference: { resource: "global-countries", fields: ["id"] } }] },
  { id: "br-biomes", file: "datasets/geography/br-biomes/states.json", key: ["isoCode"], foreignKeys: [{ fields: ["countryId"], reference: { resource: "global-countries", fields: ["id"] } }] },
];

function schemaFor(values) {
  const present = values.filter((value) => value !== null && value !== undefined);
  const nullable = present.length !== values.length;
  const types = new Set();
  if (present.some(Array.isArray)) types.add("array");
  if (present.some((value) => typeof value === "object" && !Array.isArray(value))) types.add("object");
  if (present.some((value) => typeof value === "string")) types.add("string");
  if (present.some((value) => typeof value === "boolean")) types.add("boolean");
  const numbers = present.filter((value) => typeof value === "number");
  if (numbers.length) types.add(numbers.every(Number.isInteger) ? "integer" : "number");
  if (nullable) types.add("null");
  if (types.size === 0) return {};

  const schema = { type: [...types] };
  if (types.has("array")) {
    const items = present.filter(Array.isArray).flat();
    if (items.length) schema.items = schemaFor(items);
  }
  if (types.has("object")) {
    const objects = present.filter((value) => typeof value === "object" && value !== null && !Array.isArray(value));
    const keys = [...new Set(objects.flatMap((value) => Object.keys(value)))].sort();
    schema.properties = Object.fromEntries(keys.map((key) => [key, schemaFor(objects.flatMap((value) => Object.hasOwn(value, key) ? [value[key]] : []))]));
    schema.required = keys.filter((key) => objects.every((value) => Object.hasOwn(value, key)));
    schema.additionalProperties = false;
  }
  return schema;
}

function tableFields(recordSchema, manifest) {
  const indicatorUnit = manifest.indicator?.unit;
  return Object.entries(recordSchema.properties ?? {}).map(([name, fieldSchema]) => {
    const typeValues = Array.isArray(fieldSchema.type) ? fieldSchema.type : [fieldSchema.type];
    const type = typeValues.includes("string") ? "string"
      : typeValues.includes("integer") ? "integer"
        : typeValues.includes("number") ? "number"
          : typeValues.includes("boolean") ? "boolean"
            : typeValues.includes("object") ? "object"
              : typeValues.includes("array") ? "array" : "any";
    const nullable = typeValues.includes("null");
    const field = { name, type, nullable, required: (recordSchema.required ?? []).includes(name) };
    if (name === "value" && indicatorUnit) field.unit = indicatorUnit;
    if (name === "referencePeriod") field.temporalRole = "reference-period";
    if (name === "countryId") field.references = { resource: "global-countries", field: "id" };
    return field;
  });
}

const resources = [];
for (const dataset of datasets) {
  // Places ship one file per country; their records, concatenated in file-name order, are the snapshot.
  const partNames = dataset.parts ? (await readdir(resolve(root, dataset.file))).filter((name) => /^[A-Z]{2}\.json$/.test(name)).sort() : [];
  const data = dataset.parts ? await readCities(resolve(root, dirname(dataset.file))) : JSON.parse(await readFile(resolve(root, dataset.file), "utf8"));
  if (!Array.isArray(data) || data.length === 0) throw new Error(`${dataset.id}: expected a non-empty array snapshot.`);
  const manifestPath = resolve(root, dirname(dataset.file), "manifest.json");
  const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
  if (manifest.id !== dataset.id) throw new Error(`${dataset.id}: manifest ID mismatch.`);
  const recordSchema = schemaFor([data]);
  const primaryKey = dataset.key;
  const seen = new Set();
  for (const row of data) {
    const key = JSON.stringify(primaryKey.map((field) => row[field]));
    if (primaryKey.some((field) => row[field] === undefined)) throw new Error(`${dataset.id}: primary key field is missing.`);
    if (seen.has(key)) throw new Error(`${dataset.id}: duplicate primary key ${key}.`);
    seen.add(key);
  }
  const schema = {
    $schema: "https://json-schema.org/draft/2020-12/schema",
    title: manifest.name,
    description: `Record array schema inferred from the ${dataset.id} snapshot fields and values; see the dataset manifest for source, scope, and limitations.`,
    ...recordSchema,
  };
  const schemaFile = `${dataset.id}.schema.json`;
  await writeFile(resolve(schemaDirectory, schemaFile), `${JSON.stringify(schema, null, 2)}\n`);
  resources.push({
    name: dataset.id,
    title: manifest.name,
    path: dataset.parts ? partNames.map((name) => `../${dataset.file}/${name}`) : `../${dataset.file}`,
    format: "json",
    // The place files are compact rows; the schema describes the records they expand to (docs/public-api.md).
    ...(dataset.parts ? { storage: "panorama-places/1" } : {}),
    encoding: "utf-8",
    mediaType: "application/json",
    schema: schemaFile,
    primaryKey,
    fields: tableFields(recordSchema.items, manifest),
    foreignKeys: dataset.foreignKeys ?? [],
    relationships: dataset.relationships ?? [],
    referencePeriod: manifest.referencePeriod ?? null,
    datasetVersion: manifest.datasetVersion,
    importedAt: manifest.importedAt,
    contentSha256: manifest.contentSha256,
    sources: (manifest.sources ?? (manifest.source ? [manifest.source] : [])).map((source) => ({
      name: source.name ?? source.institution ?? "Source not identified",
      ...(source.url ? { url: source.url } : {}),
      ...(source.license ? { license: source.license } : {}),
      ...(source.licenseUrl ? { licenseUrl: source.licenseUrl } : {}),
      ...(source.termsUrl ? { termsUrl: source.termsUrl } : {}),
      ...(source.attribution ? { attribution: source.attribution } : {}),
    })),
    rightsReview: manifest.rightsReview,
    limitations: manifest.limitations ?? [],
    // listDatasets reads its entries from this catalog alone, so the root import carries no manifest.
    counts: manifest.counts,
    attribution: manifest.redistribution?.attribution === "recommended" ? "recommended" : "required",
  });
}

const catalog = {
  name: "@getpanorama/data",
  schemaVersion: "1.0.0",
  description: `Machine-readable schemas and provenance for the ${datasets.length} datasets in the public package.`,
  resources,
};
await writeFile(resolve(schemaDirectory, "catalog.json"), `${JSON.stringify(catalog, null, 2)}\n`);
console.log(`Built ${resources.length} public dataset schemas from the current snapshots and manifests.`);
