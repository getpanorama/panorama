// SPDX-License-Identifier: Apache-2.0
/** Lightweight discovery API. Dataset records are available from domain subpaths. */
export { getDataset, getSchemaCatalog, listDatasets } from "./public-catalog.js";
export type { PublicDataset, PublicSchemaCatalog, PublicSchemaField, PublicForeignKey, PublicSchemaResource } from "./public-catalog.js";
