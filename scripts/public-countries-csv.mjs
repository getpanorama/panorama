// SPDX-License-Identifier: Apache-2.0
// The public countries spreadsheet. It takes only the geography snapshot, so no other dataset can reach it.
const continentNames = { AF: "África", AN: "Antártida", AS: "Ásia", EU: "Europa", NA: "América do Norte", OC: "Oceania", SA: "América do Sul" };
const columns = ["id", "nome", "codigo_iso2", "codigo_iso3", "bandeira_emoji", "caminho_imagem_bandeira", "capital", "continente", "area_km2", "idiomas", "codigos_de_idioma", "moedas", "fusos_horarios", "codigo_iso_numerico", "ddi", "dominio_internet", "formato_codigo_postal", "padrao_codigo_postal"];

function quote(value) {
  if (value === null || value === undefined) return "";
  // Decimal comma, like the other spreadsheets: they are meant for software set to Brazilian Portuguese.
  const text = typeof value === "number" ? String(value).replace(".", ",")
    : Array.isArray(value) ? value.join("|") : typeof value === "object" ? JSON.stringify(value) : String(value);
  return `"${text.replaceAll('"', '""')}"`;
}

export function publicCountriesCsv(countries) {
  const rows = countries.map((country) => [
    country.id, country.name, country.codes.iso2, country.codes.iso3, country.flagEmoji, country.flagImage,
    country.capital, continentNames[country.continent] ?? country.continent, country.areaKm2,
    country.languageNamesPortuguese?.map((name, index) => name ?? country.languages[index]) ?? country.languages, country.languages, country.currencies.map((currency) => currency.name ? `${currency.name} (${currency.code})` : currency.code),
    country.timeZones ?? [],
    country.codes.isoNumeric, country.callingCodes ?? [], country.topLevelDomain, country.postalCode?.format, country.postalCode?.pattern,
  ]);
  return `\ufeff${[columns.map(quote).join(";"), ...rows.map((row) => row.map(quote).join(";"))].join("\r\n")}\r\n`;
}
