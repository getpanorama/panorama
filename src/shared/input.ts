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

/** A name as name searches compare it: no accents or case, one kind of apostrophe, fullwidth letters folded. */
export function normalizeName(value: string): string {
  return value.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[\u2018\u2019\u02bc`´]/g, "'").trim().toLocaleLowerCase("en").replace(/ı/g, "i");
}

/** How well a normalized name matches a normalized query: 0 exact, 1 starts with it, 2 a word starts with it, 3 contains it, 4 no match. */
export function nameMatchRank(name: string, query: string): number {
  if (name === query) return 0;
  if (name.startsWith(query)) return 1;
  if (name.split(/[\s\-'(),.]+/).some((word) => word.startsWith(query))) return 2;
  return name.includes(query) ? 3 : 4;
}
