// SPDX-License-Identifier: Apache-2.0
import { readFileSync } from "node:fs";
// The public countries spreadsheet. It takes only the geography snapshot, so no other dataset can reach it.
// It is meant for people opening it by double-click in Excel or Google Sheets set to Brazilian Portuguese:
// Portuguese names first, the most wanted columns on the left, technical ones on the right, and no cell that a
// spreadsheet would read as a formula ("+1-876" becomes -875 in Excel). Zero-padded codes ("004") still lose their
// zeros when opened by double-click; the spreadsheet guide says to import those columns as text.
const continentNames = { AF: "África", AN: "Antártida", AS: "Ásia", EU: "Europa", NA: "América do Norte", OC: "Oceania", SA: "América do Sul" };
const columns = [
  "nome", "nome_em_ingles", "codigo_iso2", "codigo_iso3", "bandeira_emoji", "capital", "continente", "moedas",
  "idiomas", "ddi_sem_mais", "dominio_internet", "area_km2", "fusos_horarios", "quantidade_de_fusos_horarios",
  "vizinhos", "codigos_dos_vizinhos", "quantidade_de_vizinhos", "codigos_de_moeda", "codigos_de_idioma",
  "codigo_iso_numerico", "formato_codigo_postal", "padrao_codigo_postal", "caminho_imagem_bandeira", "id_geonames", "id",
  // Wikidata and Natural Earth facts (facts.json and fact-names/pt.json), added after the original columns.
  "capital_em_portugues", "gentilico", "idiomas_oficiais", "codigos_idiomas_oficiais", "mao_de_direcao", "sem_saida_para_o_mar",
  "ponto_mais_alto", "altitude_do_ponto_mais_alto_m", "populacao_wikidata", "ano_da_populacao_wikidata", "id_wikidata",
  // Unicode CLDR conventions (conventions.json), added after the facts. UN region names are CLDR's English ones.
  "regiao_onu", "sub_regiao_onu", "codigo_regiao_onu", "codigo_sub_regiao_onu", "locale_provavel", "primeiro_dia_da_semana",
  "fim_de_semana", "relogio", "sistema_de_medidas", "unidade_de_temperatura", "tamanho_do_papel", "casas_decimais_da_moeda",
  // The distinct standard-time UTC offsets of the country's IANA zones, added last: fusos_horarios lists zone names
  // (Brazil has 16), not the offsets people mean by time zones (Brazil has 4).
  "fusos_utc", "quantidade_de_fusos_utc",
  // Where each part comes from and when it was imported, as in the other spreadsheets.
  "fonte", "snapshot_importado_em",
];

/**
 * A zone's standard-time offset in minutes in a given year: the smaller of its offsets on January 15 and July 15
 * (daylight saving time only ever adds), from the IANA database the runtime carries.
 */
export function standardOffsetMinutes(zone, year) {
  // An older runtime may not know a new zone (Node.js 22.12 lacks America/Coyhaique, 2025): it is left out.
  let format;
  try { format = new Intl.DateTimeFormat("en-US", { timeZone: zone, timeZoneName: "longOffset" }); } catch { return undefined; }
  const offsetOn = (month) => {
    const name = format.formatToParts(new Date(Date.UTC(year, month, 15, 12)))
      .find((part) => part.type === "timeZoneName")?.value ?? "GMT";
    const match = /^GMT(?:([+-])(\d{2}):(\d{2}))?$/.exec(name);
    if (!match) return undefined;
    return match[1] ? (match[1] === "-" ? -1 : 1) * (Number(match[2]) * 60 + Number(match[3])) : 0;
  };
  const values = [offsetOn(0), offsetOn(6)].filter((value) => value !== undefined);
  return values.length ? Math.min(...values) : undefined;
}
// Standard offsets of every zone the snapshot uses, written by the IANA importer (scripts/write-time-zone-offsets.mjs) so
// that the spreadsheet is the same on every runtime: a runtime's own tzdata may be older (Paraguay moved to UTC-03:00 in
// 2024) or lack a zone (America/Coyhaique, 2025).
let zoneOffsets;
const loadZoneOffsets = () => (zoneOffsets ??= JSON.parse(readFileSync(new URL("./time-zone-offsets.json", import.meta.url), "utf8")).offsets);
const formatOffset = (minutes) => `UTC${minutes < 0 ? "-" : "+"}${String(Math.floor(Math.abs(minutes) / 60)).padStart(2, "0")}:${String(Math.abs(minutes) % 60).padStart(2, "0")}`;

// Text cells that start like a formula get a leading apostrophe; the postal format ("@@ ##") is a code that starts
// with "@" on purpose and stays as it is. No row needs the guard today: it is there for names GeoNames users can edit.
const codeColumns = new Set(["formato_codigo_postal", "padrao_codigo_postal"]);
// Region codes keep their zeros only as text: "005" is South America, not 5.
const weekdayNames = ["segunda-feira", "terça-feira", "quarta-feira", "quinta-feira", "sexta-feira", "sábado", "domingo"];
const measurementNames = { metric: "métrico", US: "americano", UK: "britânico" };

function quote(value, column) {
  if (value === null || value === undefined) return "";
  // Decimal comma, like the other spreadsheets: they are meant for software set to Brazilian Portuguese.
  const text = typeof value === "number" ? String(value).replace(".", ",")
    : Array.isArray(value) ? value.join(", ") : typeof value === "object" ? JSON.stringify(value) : String(value);
  const safe = typeof value !== "number" && !codeColumns.has(column) && /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  return `"${safe.replaceAll('"', '""')}"`;
}

/** "+1-876" → "1 876": digits only, so no spreadsheet does arithmetic on it. */
const dialCode = (code) => code.replace(/^\+/, "").replace("-", " ");

/** A sparse name list of fact-names/<locale>.json (a number skips that many countries) as values by index. */
function expandSparse(list = []) {
  const values = [];
  for (const value of list) {
    if (typeof value === "number") for (let skip = 0; skip < value; skip += 1) values.push(undefined);
    else values.push(value);
  }
  return values;
}

const yesNo = (value) => (value === true ? "sim" : value === false ? "não" : null);
// List columns join their items with ", ", so an item must not hold one ("Washington, D.C.", "chinês, mandarim").
const listItem = (name) => (typeof name === "string" ? name.replaceAll(", ", " ") : name);

/**
 * @param countries the countries.json records
 * @param currencyNames Portuguese currency names by ISO 4217 code (currency-names/pt.json); English names when omitted
 * @param facts `{ facts, names, languageNames, languageNamesEnglish, conventions }`: facts.json, fact-names/pt.json,
 *   language-names/pt.json, language-names/en.json (the English name where Portuguese has none: "Fiji Hindi") and
 *   conventions.json; the fact and convention columns are empty without them
 */
export function publicCountriesCsv(countries, currencyNames = {}, { facts = {}, names = {}, languageNames = {}, languageNamesEnglish = {}, conventions = {}, importedAt = null } = {}) {
  const source = ["GeoNames (CC BY 4.0)", "Natural Earth", Object.keys(facts).length ? "fatos: Wikidata" : null, Object.keys(conventions).length ? "nomes e convenções: Unicode CLDR" : "nomes: Unicode CLDR"].filter(Boolean).join(", ");
  const utcOffsets = (country) => {
    const table = loadZoneOffsets();
    const offsets = [...new Set((country.timeZones ?? []).map((zone) => table[zone]).filter((value) => typeof value === "number"))].sort((a, b) => a - b);
    return offsets.length ? [offsets.map(formatOffset), offsets.length] : [null, null];
  };
  const position = new Map(countries.map((country, index) => [country.codes.iso2, index]));
  const [capitalNames, demonyms, peaks] = ["capital", "demonym", "highestPoint"].map((kind) => expandSparse(names[kind]));
  const factColumns = (country) => {
    const fact = facts[country.codes.iso2];
    const index = position.get(country.codes.iso2);
    if (!fact) return Array.from({ length: 11 }, () => null);
    const capital = capitalNames[index];
    return [
      Array.isArray(capital) ? capital.filter(Boolean).map(listItem) : listItem(capital), demonyms[index],
      fact.officialLanguages.map((code) => listItem(languageNames[code] ?? languageNamesEnglish[code] ?? code)), fact.officialLanguages,
      fact.drivingSide === "right" ? "direita" : fact.drivingSide === "left" ? "esquerda" : null, yesNo(fact.landlocked),
      fact.highestPoint ? peaks[index] : null, fact.highestPoint?.elevationM, fact.population?.value, fact.population?.year, fact.wikidataId,
    ];
  };
  const conventionColumns = (country) => {
    const entry = conventions[country.codes.iso2];
    if (!entry) return Array.from({ length: 12 }, () => null);
    return [
      entry.region?.name, entry.subregion?.name, entry.region?.code, entry.subregion?.code, entry.locale, weekdayNames[entry.week.firstDay - 1],
      entry.week.weekend.map((day) => weekdayNames[day - 1]), entry.hourCycle === "h12" || entry.hourCycle === "h11" ? "12 horas" : "24 horas",
      measurementNames[entry.measurementSystem], entry.temperatureUnit === "fahrenheit" ? "Fahrenheit" : "Celsius",
      entry.paperSize === "US-Letter" ? "Carta (US Letter)" : "A4", Object.entries(entry.currencyDigits).map(([code, digits]) => `${code} ${digits}`),
    ];
  };
  // The library's pt-BR rule (getCountry with locale "pt-BR"): CLDR, unless CLDR uses a disambiguation form.
  const portugueseName = (country) => {
    const cldr = country.names?.cldrPortuguese?.replace(/, RAE da China$/, ""); // "Hong Kong, RAE da China" is plain "Hong Kong"
    const naturalEarth = country.names?.naturalEarthPortuguese;
    if (cldr && !(naturalEarth && /\s-\s|\(|, RAE /.test(cldr))) return cldr;
    return naturalEarth ?? cldr ?? country.name;
  };
  const collator = new Intl.Collator("pt-BR");
  const sorted = [...countries].sort((a, b) => collator.compare(portugueseName(a), portugueseName(b)) || (a.codes.iso2 < b.codes.iso2 ? -1 : 1));
  const byCode = new Map(countries.map((country) => [country.codes.iso2, country]));
  // Land neighbours, by Portuguese name in the sheet's own order (GeoNames' neighbour list).
  const neighbours = (country) => (country.neighbourCodes ?? []).map((code) => byCode.get(code)).filter(Boolean)
    .sort((a, b) => collator.compare(portugueseName(a), portugueseName(b)));
  const rows = sorted.map((country) => [
    portugueseName(country), country.name, country.codes.iso2, country.codes.iso3, country.flagEmoji, country.capital,
    continentNames[country.continent] ?? country.continent,
    country.currencies.map((currency) => listItem(currencyNames[currency.code] ?? currency.name ?? currency.code)),
    country.languageNamesPortuguese?.map((name, index) => listItem(name ?? country.languages[index])) ?? country.languages,
    (country.callingCodes ?? []).map(dialCode), country.topLevelDomain, country.areaKm2, country.timeZones ?? [],
    (country.timeZones ?? []).length, neighbours(country).map((neighbour) => listItem(portugueseName(neighbour))), neighbours(country).map((neighbour) => neighbour.codes.iso2),
    neighbours(country).length, country.currencies.map((currency) => currency.code), country.languages,
    country.codes.isoNumeric, country.postalCode?.format, country.postalCode?.pattern, country.flagImage, country.geoNamesId, country.id,
    ...factColumns(country),
    ...conventionColumns(country),
    ...utcOffsets(country),
    source, importedAt,
  ]);
  return `\ufeff${[columns.map((column) => quote(column)).join(";"), ...rows.map((row) => row.map((value, index) => quote(value, columns[index])).join(";"))].join("\r\n")}\r\n`;
}
