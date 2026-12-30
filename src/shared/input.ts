// SPDX-License-Identifier: Apache-2.0
/** Trim a required text argument, naming the parameter when an untyped caller omits it. */
export function requireText(value: unknown, parameter: string): string {
  if (typeof value !== "string") {
    throw new TypeError(`${parameter} must be a string; received ${value === null ? "null" : typeof value}.`);
  }
  return value.trim();
}

/** Validate an optional year filter; a malformed year is a caller bug, not a filter that matches nothing. */
export function optionalYear(value: unknown, parameter: string): number | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== "number") throw new TypeError(`${parameter} must be a number; received ${value === null ? "null" : typeof value}.`);
  if (!Number.isInteger(value)) throw new RangeError(`${parameter} must be an integer year; received ${value}.`);
  return value;
}

// Letters NFKD leaves whole (a stroke or a ligature is not an accent): "Đà Lạt" and GeoNames' "Ðà Lạt" both read "da lat".
const foldedLetters: Record<string, string> = { đ: "d", ð: "d", ł: "l", ø: "o", æ: "ae", œ: "oe", ß: "ss", ı: "i", þ: "th" };

/**
 * A name as name searches compare it: no accents or case, fullwidth letters folded, no apostrophes ("Hawaiʻi" is
 * "hawaii"), and hyphens and runs of spaces read as one space ("saint denis" finds Saint-Denis).
 */
export function normalizeName(value: string): string {
  return value.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("en")
    .replace(/[đðłøæœßıþ]/g, (letter) => foldedLetters[letter] ?? letter)
    .replace(/['\u2018\u2019\u02bb\u02bc`´]/g, "")
    .replace(/[\s\-\u2010-\u2015]+/g, " ").trim();
}

/** How well a normalized name matches a normalized query: 0 exact, 1 starts with it, 2 a word starts with it, 3 contains it, 4 no match. */
export function nameMatchRank(name: string, query: string): number {
  if (name === query) return 0;
  if (name.startsWith(query)) return 1;
  if (name.split(/[\s\-'(),.]+/).some((word) => word.startsWith(query))) return 2;
  if (name.includes(query)) return 3;
  // Apostrophes are dropped ("d'Oeste" is "doeste"), so a space typed in their place ("D Oeste") would miss: compare
  // without spaces as a last resort, ranked as a partial match.
  const [bareName, bareQuery] = [name.replace(/ /g, ""), query.replace(/ /g, "")];
  return bareQuery && bareQuery !== query && bareName.includes(bareQuery) ? 3 : 4;
}
