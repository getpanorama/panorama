// SPDX-License-Identifier: Apache-2.0
import { requireText } from "./shared/input.js";
import schemaCatalogJson from "../schemas/catalog.json" with { type: "json" };

// The catalog resources carry each manifest's version, provenance, counts and attribution (scripts/build-public-schemas.mjs),
// so the root import holds no manifest: those also list every source response and transformation, about 130 KB.
type CatalogResource = PublicSchemaResource & {
  title: string; datasetVersion: string; importedAt: string; contentSha256: string;
  referencePeriod: { from: string; to: string } | null; counts: Record<string, number | Record<string, number>>;
  sources: Array<Record<string, unknown>>; limitations: string[];
  rightsReview: { status: "conditional"; reviewedAt: string; evidence: string[]; note: string };
  attribution: "required" | "recommended";
};
/** IDs of the datasets in this package; `getDataset` also accepts any string and returns `undefined` for unknown ones. */
export type PublicDatasetId = "global-countries" | "global-cities" | "bcb-ptax" | "eurostat-nuts3-population" | "weekly-trends" | "br-area-codes" | "br-biomes";

export interface PublicDataset {
  id: PublicDatasetId; name: string; version: string; importedAt: string; contentSha256: string;
  referencePeriod: { from: string; to: string } | null; counts: CatalogResource["counts"];
  packageSubpath: string;
  /** Spreadsheet file names. They are not in the npm package: download them from the GitHub Release of the installed
   * version, https://github.com/getpanorama/panorama/releases/download/v<version>/<file>. */
  downloads: string[];
  rightsReview: CatalogResource["rightsReview"];
  /** Whether the sources' terms require crediting them (`"required"`) or only ask for it (`"recommended"`, as with CC0). */
  attribution: "required" | "recommended";
  sources: Array<{ name: string; url?: string; license?: string; licenseUrl?: string; attribution?: string }>;
  limitations: string[];
  schema: { format: "JSON Schema 2020-12"; path: string; catalogPath: "schemas/catalog.json"; version: string };
  primaryKey: string[];
  fields: PublicSchemaField[];
  foreignKeys: PublicForeignKey[];
  relationships: Array<{ field: string; cardinality: string; targetResource: string; targetField: string }>;
}
export interface PublicSchemaField {
  name: string; type: string; nullable: boolean; required: boolean;
  unit?: string; temporalRole?: string; references?: { resource: string; field: string };
}
export interface PublicForeignKey {
  fields: string[]; reference: { resource: string; fields: string[] };
}
export interface PublicSchemaResource {
  name: string; schema: string; primaryKey: string[]; fields: PublicSchemaField[]; foreignKeys: PublicForeignKey[];
  relationships: PublicDataset["relationships"];
}
export interface PublicSchemaCatalog { name: string; schemaVersion: string; description: string; resources: PublicSchemaResource[] }
const schemaCatalog = schemaCatalogJson as PublicSchemaCatalog;
const schemasByDataset = new Map((schemaCatalog.resources as CatalogResource[]).map((resource) => [resource.name, resource]));
const rows: Array<[PublicDatasetId, string, string[]]> = [
  ["global-countries", "@getpanorama/data/global/countries", ["paises-e-territorios.csv"]],
  ["global-cities", "@getpanorama/data/global/cities", ["lugares-povoados-do-mundo.csv", "estados-e-provincias.csv"]],
  ["bcb-ptax", "@getpanorama/data/economics/ptax", ["cotacoes-ptax-banco-central.csv", "cotacoes-ptax-historico.csv"]],
  ["eurostat-nuts3-population", "@getpanorama/data/europe", ["populacao-regional-europeia.csv"]],
  ["weekly-trends", "@getpanorama/data/trends", ["em-alta-na-wikipedia.csv", "atencao-do-noticiario-por-pais.csv"]],
  ["br-area-codes", "@getpanorama/data/brazil/area-codes", ["ddd-por-estado.csv", "ddd-por-estado-longo.csv"]],
  ["br-biomes", "@getpanorama/data/brazil/biomes", ["estados-e-provincias.csv"]],
];
function toEntry([id, packageSubpath, downloads]: typeof rows[number]): PublicDataset {
  const descriptor = schemasByDataset.get(id);
  if (!descriptor) throw new Error(`Missing formal schema for public dataset ${id}.`);
  return {
    id, name: descriptor.title, version: descriptor.datasetVersion, importedAt: descriptor.importedAt,
    contentSha256: descriptor.contentSha256, referencePeriod: descriptor.referencePeriod ?? null,
    counts: structuredClone(descriptor.counts), packageSubpath, downloads: [...downloads],
    rightsReview: { ...descriptor.rightsReview, evidence: [...descriptor.rightsReview.evidence] },
    attribution: descriptor.attribution === "recommended" ? "recommended" : "required",
    sources: descriptor.sources.map((source) => ({
      name: String(source.name),
      ...(source.url ? { url: String(source.url) } : {}),
      ...(source.license ? { license: String(source.license) } : {}),
      ...(source.licenseUrl ?? source.termsUrl ? { licenseUrl: String(source.licenseUrl ?? source.termsUrl) } : {}),
      ...(source.attribution ? { attribution: String(source.attribution) } : {}),
    })),
    limitations: [...descriptor.limitations],
    schema: {
      format: "JSON Schema 2020-12", path: `schemas/${descriptor.schema}`,
      catalogPath: "schemas/catalog.json", version: schemaCatalog.schemaVersion,
    },
    primaryKey: [...descriptor.primaryKey],
    fields: structuredClone(descriptor.fields),
    foreignKeys: structuredClone(descriptor.foreignKeys),
    relationships: structuredClone(descriptor.relationships),
  };
}
const catalog = rows.map(toEntry);
/** Lists the datasets in the package with their version, source, license and schema; loads no records. Returns a copy. */
export function listDatasets(): PublicDataset[] { return structuredClone(catalog); }
/**
 * Returns one dataset's catalog entry (version, source, license, schema), or `undefined` for an unknown ID.
 * @throws {TypeError} When `id` is not a string.
 * @example getDataset("bcb-ptax")?.sources[0]?.license
 */
export function getDataset(id: PublicDatasetId | (string & {})): PublicDataset | undefined {
  const datasetId = requireText(id, "id");
  const row = catalog.find((entry) => entry.id === datasetId);
  return row ? structuredClone(row) : undefined;
}
/** Returns the language-neutral dataset schema catalog without loading record snapshots. */
export function getSchemaCatalog(): PublicSchemaCatalog { return structuredClone(schemaCatalog); }
