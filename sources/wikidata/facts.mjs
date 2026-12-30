// SPDX-License-Identifier: Apache-2.0
// Reading Wikidata query results: the CSV the query service returns, and the rules that pick one value from several
// statements. Kept apart from the importer so the rules can be tested without the network.

/** Rows of a CSV document (RFC 4180: quoted fields may hold commas, quotes and line breaks). */
export function parseCsv(text) {
  const rows = [];
  let row = [], field = "", quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const c = text[i];
    if (quoted) {
      if (c !== '"') field += c;
      else if (text[i + 1] === '"') { field += '"'; i += 1; }
      else quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === ",") { row.push(field); field = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i += 1;
      row.push(field); rows.push(row); row = []; field = "";
    } else field += c;
  }
  if (field || row.length) { row.push(field); rows.push(row); }
  return rows;
}

const entity = /^http:\/\/www\.wikidata\.org\/entity\/(Q\d+)$/;

/**
 * Query results as objects keyed by column. Entity URIs become QIDs ("Q155"); a value that is not an item (an
 * unknown value, written as a blank node) becomes null; ranks become "preferred" or "normal".
 */
export function csvRecords(text) {
  const [header, ...rows] = parseCsv(text);
  if (!header?.length) throw new Error("Wikidata answered without a CSV header");
  return rows.filter((row) => row.length === header.length).map((row) => Object.fromEntries(header.map((column, index) => {
    const value = row[index];
    if (column === "rank") return [column, value.endsWith("#PreferredRank") ? "preferred" : value.endsWith("#NormalRank") ? "normal" : value];
    if (value.startsWith("http://www.wikidata.org/")) return [column, entity.exec(value)?.[1] ?? null];
    if (value.startsWith("t") && /^t\d+$/.test(value)) return [column, null];
    return [column, value];
  })));
}

/** The statements Wikidata ranks best: the preferred ones when there are any, otherwise all. */
export function bestRanked(statements) {
  const preferred = statements.filter((statement) => statement.rank === "preferred");
  return preferred.length ? preferred : statements;
}

/** The one value of the best-ranked statements, or null when they disagree or there are none. */
export function singleValue(statements, key = "value") {
  const values = [...new Set(bestRanked(statements).map((statement) => statement[key]).filter((value) => value !== null && value !== ""))];
  return values.length === 1 ? values[0] : null;
}

/**
 * A population figure and its year: the statement with the latest point in time (P585) among the preferred and normal
 * ones, so a newer census or estimate wins over an older one Wikidata still ranks preferred; where some statement is
 * preferred, a normal one counts only when it cites a source (`referenced`), so an unsourced newer figure does not
 * displace a vetted one. Among several for the latest date, the preferred ones. A date after `currentYear` is a
 * projection and does not count; statements without a date count only when none has one, best-ranked first. Null when
 * the figures for the latest date disagree, or when there is no figure.
 */
export function latestFigure(statements, currentYear = new Date().getUTCFullYear()) {
  const numeric = statements.filter((statement) => /^\d+(\.0+)?$/.test(statement.value ?? ""));
  const anyPreferred = numeric.some((statement) => statement.rank === "preferred");
  const figures = numeric.filter((statement) => !anyPreferred || statement.rank === "preferred" || statement.referenced !== "false");
  const year = (statement) => (/^\+?(\d{4})-/.exec(statement.time ?? "")?.[1] ?? null);
  const dated = figures.filter((statement) => year(statement) && Number(year(statement)) <= currentYear);
  const pool = dated.length ? dated : bestRanked(figures.filter((statement) => !year(statement)));
  if (!pool.length) return null;
  const latest = pool.map((statement) => statement.time ?? "").sort().at(-1);
  const candidates = bestRanked(pool.filter((statement) => (statement.time ?? "") === latest));
  const values = [...new Set(candidates.map((statement) => Number(statement.value)))];
  if (values.length !== 1 || !Number.isSafeInteger(values[0]) || values[0] <= 0) return null;
  return { value: values[0], year: year(candidates[0]) ? Number(year(candidates[0])) : null };
}

// Grammatical-feature qualifiers (P5713 "requires grammatical feature", or P518 "applies to part") of demonym forms.
const otherForms = new Set(["Q1775415", "Q146786", "Q47088292", "Q47088293", "Q47088295"]); // feminine, plural, masculine plural, feminine singular, feminine plural
const formPriority = ["Q47088290", "Q499327", "Q110786"]; // masculine singular, masculine, singular

/**
 * One demonym per language, the dictionary form: of the best-ranked forms, leaving out those with only feminine or
 * plural qualifiers (a form tagged both masculine and feminine, or singular and plural, stays), the masculine singular
 * one, then the masculine, then the singular, then an unqualified one; null when that still leaves several.
 * @param statements `{ value, lang, rank, feature }` rows, one per statement and qualifier.
 * @returns Map of Wikidata language code to demonym.
 */
export function demonymsByLanguage(statements) {
  const forms = new Map();
  for (const row of statements) {
    const key = `${row.lang}\u0000${row.value}\u0000${row.rank}`;
    const form = forms.get(key) ?? { lang: row.lang, value: row.value.trim(), rank: row.rank, features: new Set() };
    if (row.feature) form.features.add(row.feature);
    forms.set(key, form);
  }
  const byLanguage = new Map();
  for (const form of forms.values()) byLanguage.set(form.lang, [...(byLanguage.get(form.lang) ?? []), form]);
  const result = new Map();
  const otherOnly = (form) => [...form.features].some((feature) => otherForms.has(feature)) && !formPriority.some((feature) => form.features.has(feature));
  for (const [lang, list] of byLanguage) {
    const plain = bestRanked(list.filter((form) => form.value && !otherOnly(form)));
    const rank = (form) => { const found = formPriority.findIndex((feature) => form.features.has(feature)); return found !== -1 ? found : form.features.size === 0 ? formPriority.length : formPriority.length + 1; };
    const best = Math.min(...plain.map(rank));
    const values = [...new Set(plain.filter((form) => rank(form) === best).map((form) => form.value))];
    if (values.length === 1) result.set(lang, values[0]);
  }
  return result;
}

/** A number of the given unit in a normalized Wikidata quantity, rounded to `digits` decimals; null when not a number. */
export function quantity(value, divisor = 1, digits = 0) {
  const number = Number(value);
  if (value === null || value === "" || !Number.isFinite(number) || number <= 0 && divisor !== 1) return null;
  const scale = 10 ** digits;
  return Math.round((number / divisor) * scale) / scale;
}
