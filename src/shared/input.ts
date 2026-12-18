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
