// SPDX-License-Identifier: Apache-2.0
// Brazilian area codes (DDD) and the states they cover, from Anatel. Pairs with the calling codes (DDI) of
// `@getpanorama/data/global/countries`: +55 is Brazil, 11 is São Paulo.
import areaCodesJson from "../../datasets/geography/br-area-codes/area-codes.json" with { type: "json" };
import manifestJson from "../../datasets/geography/br-area-codes/manifest.json" with { type: "json" };
import { freezeSnapshot, type DeepReadonly } from "../shared/immutable.js";
import { requireText } from "../shared/input.js";

const fold = (text: string) => text.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
export type { DeepReadonly } from "../shared/immutable.js";

/** A state an area code covers. */
export interface AreaCodeState {
  /** ISO 3166-2 code, such as `"BR-SP"`. */
  readonly isoCode: string;
  /** GeoNames division code, as in the divisions of `@getpanorama/data/global/cities` (`"BR.27"`). */
  readonly divisionCode: string;
  readonly name: string;
  /** Municipalities of this state that use the code. */
  readonly municipalities: number;
}

/** A Brazilian area code (DDD). */
export interface AreaCode {
  /** Two digits, such as `"11"`. */
  readonly areaCode: string;
  readonly countryId: string;
  readonly countryCode: "BR";
  /** The states the code covers, its main state first (the one with the largest share of its municipalities in the code). Most codes cover one; 42, 47, 49 and 61 cover two. */
  readonly states: readonly AreaCodeState[];
  /** Municipalities that use the code. */
  readonly municipalities: number;
}

export interface AreaCodesManifest {
  readonly id: string;
  readonly datasetVersion: string;
  readonly importedAt: string;
  /** When Anatel last changed its file. */
  readonly sourceUpdatedAt: string | null;
  readonly counts: { readonly areaCodes: number; readonly states: number; readonly municipalities: number };
  readonly contentSha256: string;
}

export const areaCodes: DeepReadonly<AreaCode[]> = /* @__PURE__ */ freezeSnapshot(areaCodesJson as AreaCode[]);
export const areaCodesManifest: DeepReadonly<AreaCodesManifest> = /* @__PURE__ */ freezeSnapshot(manifestJson as AreaCodesManifest);

/**
 * Two digits from what people write: `"11"`, `"(11)"`, `"011"`, `"+55 11"`, `"+55 (011)"`, or a whole phone number with
 * its area code (`"(21) 99999-0000"`, `"+55 21 3333-4444"`, `"5521999990000"`, `"0 21 11 98765-4321"` with a carrier
 * code). A lone `"+55"` is no area code. Without `+` or `00`, a number is taken as Brazilian.
 */
function digitsOf(code: string): string {
  const raw = requireText(code, "code")
    // Invisible direction marks that phones add when a number is copied, and a "tel:" link prefix.
    .replace(/\p{Cf}/gu, "").trim().replace(/^tel:/i, "")
    // An extension is not part of the number: "(55) 3222-1234 ramal 12".
    .replace(/\s*(?:\b(?:ramal|ext|extens[aã]o|r)\b\.?|\bx)\s*:?\s*\d{1,5}\s*$/iu, "").trim();
  let digits = raw.replace(/\D/g, "");
  // "+1 212…", "tel:+1…", "(+1) 212…" and "0055 11" are international forms; only +55 is Brazil.
  const international = /^[^\d]*\+/.test(raw) || (/^[^\d]*00/.test(raw) && digits.length > 4);
  if (international) {
    digits = digits.replace(/^00/, "");
    if (!digits.startsWith("55")) return "";
    digits = digits.slice(2);
  } else if ((digits.length === 12 || digits.length === 13) && digits.startsWith("55")) {
    // "55 11 98765-4321": the country code without "+". A DDD 55 number is 10 or 11 digits, so it never gets here.
    digits = digits.slice(2);
  }
  if (digits.length === 3 && digits.startsWith("0")) digits = digits.slice(1);
  // Dialled with a carrier: 0, the two-digit carrier code, the area code and 8 or 9 digits ("0 21 11 98765-4321").
  if ((digits.length === 13 || digits.length === 14) && digits.startsWith("0")) digits = digits.slice(3);
  // A whole number: the area code and 8 (landline) or 9 (mobile) digits, perhaps after the trunk prefix 0.
  if ((digits.length === 11 || digits.length === 12) && digits.startsWith("0")) digits = digits.slice(1);
  if (digits.length === 10 || digits.length === 11) digits = digits.slice(0, 2);
  return digits;
}

/**
 * One area code and the states it covers.
 * @param code `"11"`, `"(11)"`, `"011"`, `"+55 11"` or a whole phone number such as `"(21) 99999-0000"`.
 * @returns The frozen record, or `undefined` for a code Anatel does not assign or a foreign number (`"+1 212…"`). A
 *   number without `+` or `00` is read as Brazilian: pass only numbers you know are from Brazil.
 * @throws {TypeError} When `code` is not a string.
 * @example getAreaCode("61")?.states.map((state) => state.isoCode) // ["BR-DF", "BR-GO"]
 */
export function getAreaCode(code: string): DeepReadonly<AreaCode> | undefined {
  const digits = digitsOf(code);
  return areaCodes.find((row) => row.areaCode === digits);
}

/**
 * The states an area code covers, its main state first (the one with the largest share of its municipalities in the code).
 * @param code `"11"`, `"(11)"`, `"011"`, `"+55 11"` or a whole phone number such as `"(21) 99999-0000"`.
 * @returns Frozen states; `[]` for a code Anatel does not assign.
 * @throws {TypeError} When `code` is not a string.
 * @example getStatesByAreaCode("21")[0]?.name // "Rio de Janeiro"
 */
export function getStatesByAreaCode(code: string): DeepReadonly<AreaCodeState[]> {
  return getAreaCode(code)?.states ?? freezeSnapshot([]);
}

/**
 * The area codes used in a state, in numeric order.
 * @param state ISO 3166-2 code (`"BR-SP"`), the two-letter state abbreviation (`"SP"`), the GeoNames division
 * code the state records carry (`"BR.27"`) or the state's name (`"São Paulo"`, `"sao paulo"`; case and accents ignored).
 * @returns Frozen records; `[]` for an unknown state.
 * @throws {TypeError} When `state` is not a string.
 * @example getAreaCodesByState("SP").map((row) => row.areaCode) // ["11", "12", …, "19"]
 */
export function getAreaCodesByState(state: string): DeepReadonly<AreaCode[]> {
  const value = requireText(state, "state").trim().toUpperCase();
  const isoCode = value.startsWith("BR-") ? value : `BR-${value}`;
  const name = fold(value);
  return freezeSnapshot(areaCodes.filter((row) => row.states.some((candidate) => candidate.isoCode === isoCode || candidate.divisionCode.toUpperCase() === value || fold(candidate.name) === name)));
}
