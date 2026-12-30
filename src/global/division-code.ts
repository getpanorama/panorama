// SPDX-License-Identifier: Apache-2.0
// Turns a division code as people pass it into the GeoNames code the fact files use, loading only that country's divisions.
import { requireText } from "../shared/input.js";

/**
 * The GeoNames code of a first-level division from its GeoNames code (`"BR.27"`) or its ISO 3166-2 code (`"BR-SP"`),
 * case-insensitive. An ISO code loads that country's divisions (`global/divisions/load`) to look it up.
 * @returns A promise of the GeoNames code, or of `undefined` for a code in neither form or an unknown ISO code.
 */
export async function geoNamesDivisionCode(code: string): Promise<string | undefined> {
  const value = requireText(code, "code").toUpperCase();
  if (/^[A-Z]{2}\.[^.\s]+$/.test(value)) return value;
  if (!/^[A-Z]{2}-[A-Z0-9]{1,3}$/.test(value)) return undefined;
  const { loadAdministrativeDivisions } = await import("./division-loader.js");
  return (await loadAdministrativeDivisions(value.slice(0, 2))).find((division) => division.isoCode === value)?.code;
}
