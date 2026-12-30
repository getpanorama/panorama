// SPDX-License-Identifier: Apache-2.0
import countriesManifestJson from "../datasets/geography/global-countries/manifest.json" with { type: "json" };
import citiesManifestJson from "../datasets/geography/global-cities/manifest.json" with { type: "json" };
import quotesManifestJson from "../datasets/economics/bcb-ptax/manifest.json" with { type: "json" };
import eurostatManifestJson from "../datasets/demography/eurostat-nuts3-population/manifest.json" with { type: "json" };
import trendsManifestJson from "../datasets/trends/weekly-trends/manifest.json" with { type: "json" };
import areaCodesManifestJson from "../datasets/geography/br-area-codes/manifest.json" with { type: "json" };
import biomesManifestJson from "../datasets/geography/br-biomes/manifest.json" with { type: "json" };
import { requireText } from "./shared/input.js";
import schemaCatalogJson from "../schemas/catalog.json" with { type: "json" };

type Manifest = {
  id: string; name: string; datasetVersion: string; importedAt: string; contentSha256: string;
  referencePeriod?: { from: string; to: string } | null; counts: Record<string, number | Record<string, number>>;
  source?: Record<string, unknown>; sources?: Array<Record<string, unknown>>; limitations?: string[];
  rightsReview: { status: "conditional"; reviewedAt: string; evidence: string[]; note: string };
  redistribution: { attribution: "required" | "recommended" };
};
/** IDs of the datasets in this package; `getDataset` also accepts any string and returns `undefined` for unknown ones. */
export type PublicDatasetId = "global-countries" | "global-cities" | "bcb-ptax" | "eurostat-nuts3-population" | "weekly-trends" | "br-area-codes" | "br-biomes";

export interface PublicDataset {
  id: PublicDatasetId; name: string; version: string; importedAt: string; contentSha256: string;
  referencePeriod: { from: string; to: string } | null; counts: Manifest["counts"];
  packageSubpath: string;
  /** Spreadsheet file names. They are not in the npm package: download them from the GitHub Release of the installed
   * version, https://github.com/getpanorama/panorama/releases/download/v<version>/<file>. */
  downloads: string[];
  rightsReview: Manifest["rightsReview"];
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
const schemasByDataset = new Map(schemaCatalog.resources.map((resource) => [resource.name, resource]));
const rows: Array<[Manifest, string, string[]]> = [
  [countriesManifestJson as Manifest, "@getpanorama/data/global/countries", ["paises-e-territorios.csv"]],
  [citiesManifestJson as Manifest, "@getpanorama/data/global/cities", ["lugares-povoados-do-mundo.csv", "estados-e-provincias.csv"]],
  [quotesManifestJson as Manifest, "@getpanorama/data/economics/ptax", ["cotacoes-ptax-banco-central.csv", "cotacoes-ptax-historico.csv"]],
  [eurostatManifestJson as Manifest, "@getpanorama/data/europe", ["populacao-regional-europeia.csv"]],
  [trendsManifestJson as Manifest, "@getpanorama/data/trends", ["em-alta-na-wikipedia.csv", "atencao-do-noticiario-por-pais.csv"]],
  [areaCodesManifestJson as Manifest, "@getpanorama/data/brazil/area-codes", ["ddd-por-estado.csv"]],
  [biomesManifestJson as Manifest, "@getpanorama/data/brazil/biomes", ["estados-e-provincias.csv"]],
];
function toEntry([manifest, packageSubpath, downloads]: typeof rows[number]): PublicDataset {
  const descriptor = schemasByDataset.get(manifest.id);
  if (!descriptor) throw new Error(`Missing formal schema for public dataset ${manifest.id}.`);
  const sources = manifest.sources ?? (manifest.source ? [manifest.source] : []);
  return {
    id: manifest.id as PublicDatasetId, name: manifest.name, version: manifest.datasetVersion, importedAt: manifest.importedAt,
    contentSha256: manifest.contentSha256, referencePeriod: manifest.referencePeriod ?? null,
    counts: structuredClone(manifest.counts), packageSubpath, downloads: [...downloads],
    rightsReview: { ...manifest.rightsReview, evidence: [...manifest.rightsReview.evidence] },
    attribution: manifest.redistribution.attribution === "recommended" ? "recommended" : "required",
    sources: sources.map((source) => ({
      name: String(source.name ?? source.institution ?? "Source not identified"),
      ...(source.url ? { url: String(source.url) } : {}),
      ...(source.license ? { license: String(source.license) } : {}),
      ...(source.licenseUrl ?? source.termsUrl ? { licenseUrl: String(source.licenseUrl ?? source.termsUrl) } : {}),
      ...(source.attribution ? { attribution: String(source.attribution) } : {}),
    })),
    limitations: [...(manifest.limitations ?? [])],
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
