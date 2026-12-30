// SPDX-License-Identifier: Apache-2.0
// Turns any ISO country code into the alpha-2 code the name and fact files use, from a 2 KB table (about 1 KB
// gzipped) instead of the country records, so global/names and global/facts stay light.
import { aliasedCode } from "./country-aliases.js";
import { countryCodeTable } from "./country-code-table.js";

let index: ReadonlyMap<string, string> | undefined;

function buildIndex(): ReadonlyMap<string, string> {
  const entries = new Map<string, string>();
  for (let start = 0; start < countryCodeTable.length; start += 8) {
    const iso2 = countryCodeTable.slice(start, start + 2);
    entries.set(countryCodeTable.slice(start + 2, start + 5), iso2);
    entries.set(countryCodeTable.slice(start + 5, start + 8), iso2);
  }
  return entries;
}

/**
 * The ISO alpha-2 code of a country from its alpha-2, alpha-3 (`"BRA"`) or numeric code (`"076"` or `"76"`),
 * case-insensitive, or from a common name or abbreviation (`"UK"`, `"USA"`, `"EUA"`), matching what `getCountry` accepts.
 * @param code A trimmed code.
 * @returns The alpha-2 code, or the upper-cased input when it is not a known alpha-3 or numeric code (so the caller's
 * lookup misses as before).
 */
export function countryIso2(code: string): string {
  const aliased = aliasedCode(code);
  if (aliased) return aliased;
  const value = code.toUpperCase();
  if (!/^(?:[A-Z]{3}|\d{1,3})$/.test(value)) return value;
  index ??= buildIndex();
  return index.get(/^\d/.test(value) ? value.padStart(3, "0") : value) ?? value;
}
