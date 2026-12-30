// SPDX-License-Identifier: Apache-2.0
// Rebuilds provider responses from the committed snapshots, so an importer run with them must reproduce the snapshot.
import { crc32, gzipSync } from "node:zlib";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

/** Minimal single-entry ZIP without compression. */
function zip(name, text) {
  const data = Buffer.from(text);
  const fileName = Buffer.from(name);
  const common = Buffer.alloc(26);
  common.writeUInt16LE(20, 0);
  common.writeUInt32LE(crc32(data), 10);
  common.writeUInt32LE(data.length, 14);
  common.writeUInt32LE(data.length, 18);
  common.writeUInt16LE(fileName.length, 22);
  const local = Buffer.concat([Buffer.from("PK\x03\x04", "latin1"), common, fileName, data]);
  const central = Buffer.concat([Buffer.from("PK\x01\x02\x14\x00", "latin1"), common, Buffer.alloc(14), fileName]);
  const end = Buffer.alloc(22);
  end.write("PK\x05\x06", "latin1");
  end.writeUInt16LE(1, 8);
  end.writeUInt16LE(1, 10);
  end.writeUInt32LE(central.length, 12);
  end.writeUInt32LE(local.length, 16);
  return Buffer.concat([local, central, end]);
}

export function ptaxRoutes(quotes, currencies) {
  return currencies.map((currency) => ({
    match: ["olinda.bcb.gov.br", `%27${currency}%27`],
    body: JSON.stringify({ value: quotes.filter((quote) => quote.baseCurrency === currency).map((quote) => ({
      tipoBoletim: quote.bulletinType, dataHoraCotacao: quote.observationAt, cotacaoCompra: quote.rateBuy, cotacaoVenda: quote.rateSell,
    })) }),
  }));
}

export function crossrefRoutes(works) {
  const items = works.map((work) => ({
    DOI: work.identifiers.doi,
    title: [work.title],
    subject: work.categories,
    published: { "date-parts": [work.temporal.publishedAt.split("-").map(Number)] },
    author: work.creators.map((creator) => ({ given: creator.given, family: creator.family, ORCID: creator.orcid, affiliation: creator.affiliations })),
    "container-title": [work.publication.containerTitle],
    type: work.publication.type,
    deposited: { "date-time": work.provenance.sourceUpdatedAt },
  }));
  return [{ match: ["api.crossref.org/works"], body: JSON.stringify({ message: { items } }) }];
}

export function ilostatRoutes(observations, sourceUpdatedAt) {
  const header = "ref_area,source,indicator,sex,classif1,time,obs_value,obs_status,note_classif,note_indicator,note_source";
  const rows = observations.map((row) => [row.countryCode, row.sourceCode, row.indicatorCode, row.sex, row.ageGroup, row.referencePeriod,
    row.value, row.observationStatus, row.classificationNoteCode, row.indicatorNoteCode, row.sourceNoteCode].map((value) => value ?? "").join(","));
  return [
    { match: ["rplumber.ilo.org/data/indicator"], body: gzipSync([header, ...rows].join("\n")) },
    { match: ["bulk/indicator.html"], body: `<tr><td><a>UNE_DEAP_SEX_AGE_RT_A</a></td><td>${sourceUpdatedAt}</td></tr>` },
  ];
}

export function eurostatRoutes(observations, updated) {
  const category = (entries) => ({ category: { index: Object.fromEntries(entries.map(([code], index) => [code, index])), label: Object.fromEntries(entries) } });
  return [{ match: ["ec.europa.eu/eurostat/api"], body: JSON.stringify({
    class: "dataset",
    label: "Population on 1 January by broad age group, sex and NUTS 3 region",
    updated,
    id: ["freq", "unit", "sex", "age", "geo", "time"],
    size: [1, 1, 1, 1, observations.length, 1],
    dimension: { freq: category([["A", "Annual"]]), unit: category([["NR", "Number"]]), sex: category([["T", "Total"]]), age: category([["TOTAL", "Total"]]), geo: category(observations.map((row) => [row.regionCode, row.regionName])), time: category([["2025", "2025"]]) },
    value: Object.fromEntries(observations.map((row, index) => [index, row.value])),
    status: Object.fromEntries(observations.flatMap((row, index) => row.observationStatus === null ? [] : [[index, row.observationStatus]])),
  }) }];
}

/** `readFlag` returns the committed SVG for an ISO alpha-2 code. */
export async function twemojiRoutes(countries, license, readFlag) {
  const flags = await Promise.all(countries.map(async ({ codes, flagEmoji, flagImage }) => ({
    match: [`/${[...flagEmoji].map((character) => character.codePointAt(0).toString(16)).join("-")}.svg`],
    ...(flagImage ? { body: await readFlag(flagImage) } : { body: "", status: 404 }),
  })));
  return [...flags, { match: ["LICENSE-GRAPHICS"], body: license }];
}

/** The CLDR language aliases the snapshot's names went through (cldr-core supplemental aliases.json). */
const cldrLanguageAliases = {
  bcl: { _reason: "macrolanguage", _replacement: "bik" },
  bh: { _reason: "macrolanguage", _replacement: "bho" },
  cmn: { _reason: "macrolanguage", _replacement: "zh" },
  diq: { _reason: "macrolanguage", _replacement: "zza" },
  fuc: { _reason: "macrolanguage", _replacement: "ff" },
};

/** CLDR pt territory names rebuilt from the snapshot, plus the licence text the importer requires. */
export function cldrRoutes(countries, license) {
  const territories = Object.fromEntries(countries.filter((country) => country.names.cldrPortuguese).map((country) => [country.codes.iso2, country.names.cldrPortuguese]));
  // Names by tag from the snapshot; a code named through a CLDR alias gives its name to the replacement instead.
  const snapshotNames = countries.flatMap((country) => country.languages.map((code, index) => [code, country.languageNamesPortuguese?.[index]])).filter(([, name]) => name);
  const ptLanguages = { ...committedNames("language-names").pt };
  for (const [code, name] of snapshotNames) {
    const alias = cldrLanguageAliases[code.split("-")[0]];
    if (!alias) ptLanguages[code] = name;
    else if (alias._reason === "macrolanguage" && ptLanguages[alias._replacement] && ptLanguages[alias._replacement] !== name) ptLanguages[`${alias._replacement}-alt-menu`] = name;
    else ptLanguages[alias._replacement] ??= name;
  }
  return [
    { match: ["cldr-localenames-full/main/pt/territories.json"], body: JSON.stringify({ main: { pt: { localeDisplayNames: { territories } } } }) },
    { match: ["cldr-localenames-full/main/pt/languages.json"], body: JSON.stringify({ main: { pt: { localeDisplayNames: { languages: ptLanguages } } } }) },
    { match: ["cldr-core/supplemental/aliases.json"], body: JSON.stringify({ supplemental: { metadata: { alias: { languageAlias: cldrLanguageAliases } } } }) },
    { match: ["cldr-json/", "/LICENSE"], body: license },
    // The other locales' names, as the committed name files hold them; English also names the UN regions.
    ...Object.entries(committedNames("names")).filter(([locale]) => locale !== "pt").map(([locale, names]) => ({
      match: [`cldr-localenames-full/main/${locale}/territories.json`],
      body: JSON.stringify({ main: { [locale]: { localeDisplayNames: { territories: locale === "en" ? { ...names, ...cldrRegionNames() } : names } } } }),
    })),
    ...cldrSupplementalRoutes(),
    ...Object.entries(committedNames("language-names")).filter(([locale]) => locale !== "pt").map(([locale, names]) => ({
      match: [`cldr-localenames-full/main/${locale}/languages.json`], body: JSON.stringify({ main: { [locale]: { localeDisplayNames: { languages: names } } } }),
    })),
    ...Object.entries(committedNames("currency-names")).map(([locale, names]) => ({
      match: [`cldr-numbers-full/main/${locale}/currencies.json`],
      body: JSON.stringify({ main: { [locale]: { numbers: { currencies: Object.fromEntries(Object.entries(names).map(([code, displayName]) => [code, { displayName }])) } } } }),
    })),
  ];
}

const committedConventions = () => JSON.parse(readFileSync(fileURLToPath(new URL("../../datasets/geography/global-countries/conventions.json", import.meta.url)), "utf8"));
const cldrRegionNames = () => Object.fromEntries(Object.values(committedConventions()).flatMap((entry) => [entry.region, entry.subregion]).filter(Boolean).map((region) => [region.code, region.name]));

/** CLDR supplemental tables rebuilt from the committed conventions.json, each country stated explicitly. */
function cldrSupplementalRoutes() {
  const conventions = committedConventions();
  const days = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];
  const hours = { h12: "h", h23: "H", h11: "K", h24: "k" };
  const weekData = { minDays: { "001": "1" }, firstDay: { "001": "mon" }, weekendStart: { "001": "sat" }, weekendEnd: { "001": "sun" } };
  const timeData = { "001": { _allowed: "H h", _preferred: "H" } };
  const measurementData = { measurementSystem: { "001": "metric" }, "measurementSystem-category-temperature": {}, paperSize: { "001": "A4" } };
  const likelySubtags = { und: "en-Dflt-US", en: "en-Dflt-US" };
  const fractions = { DEFAULT: { _digits: "2", _rounding: "0" } };
  const containment = { "001": { _contains: [] } };
  const contain = (parent, child) => {
    containment[parent] ??= { _contains: [] };
    if (!containment[parent]._contains.includes(child)) containment[parent]._contains.push(child);
  };
  for (const [iso2, entry] of Object.entries(conventions)) {
    weekData.minDays[iso2] = String(entry.week.minimalDays);
    weekData.firstDay[iso2] = days[entry.week.firstDay - 1];
    weekData.weekendStart[iso2] = days[entry.week.weekend[0] - 1];
    weekData.weekendEnd[iso2] = days[entry.week.weekend.at(-1) - 1];
    timeData[iso2] = { _allowed: hours[entry.hourCycle], _preferred: hours[entry.hourCycle] };
    measurementData.measurementSystem[iso2] = entry.measurementSystem;
    measurementData["measurementSystem-category-temperature"][iso2] = entry.temperatureUnit === "fahrenheit" ? "US" : "metric";
    measurementData.paperSize[iso2] = entry.paperSize;
    const [language, script, region] = entry.locale.split("-");
    if (region) likelySubtags[`und-${iso2}`] = entry.locale;
    else if (language !== "en") {
      likelySubtags[`und-${iso2}`] = `${language}-Dflt-${iso2}`;
      likelySubtags[language] ??= `${language}-Dflt-${iso2}`;
    }
    void script;
    for (const [code, digits] of Object.entries(entry.currencyDigits)) fractions[code] = { _digits: String(digits), _rounding: "0" };
    if (entry.region) contain("001", entry.region.code);
    if (entry.subregion) { contain(entry.region.code, entry.subregion.code); contain(entry.subregion.code, iso2); } else if (entry.region) contain(entry.region.code, iso2);
  }
  const tables = { weekData, timeData, measurementData, likelySubtags, currencyData: { fractions }, territoryContainment: containment };
  return Object.entries(tables).map(([file, value]) => ({ match: [`cldr-core/supplemental/${file}.json`], body: JSON.stringify({ supplemental: { [file]: value } }) }));
}

/** `{ locale: names }` from one committed name folder of the countries dataset. */
function committedNames(folder) {
  const directory = fileURLToPath(new URL(`../../datasets/geography/global-countries/${folder}/`, import.meta.url));
  return Object.fromEntries(readdirSync(directory).filter((file) => file.endsWith(".json")).map((file) => [file.slice(0, -5), JSON.parse(readFileSync(join(directory, file), "utf8"))]));
}

/** A gzipped ustar archive holding the given text files, enough for `tar -xzOf`. */
function tarGz(files) {
  const blocks = Object.entries(files).flatMap(([name, text]) => {
    const data = Buffer.from(text);
    const header = Buffer.alloc(512);
    header.write(name, 0);
    header.write("0000644\0", 100); header.write("0000000\0", 108); header.write("0000000\0", 116);
    header.write(`${data.length.toString(8).padStart(11, "0")}\0`, 124);
    header.write("00000000000\0", 136);
    header.write("        ", 148);
    header.write("0", 156);
    header.write("ustar\0", 257); header.write("00", 263);
    const checksum = [...header].reduce((sum, byte) => sum + byte, 0);
    header.write(`${checksum.toString(8).padStart(6, "0")}\0 `, 148);
    return [header, data, Buffer.alloc((512 - (data.length % 512)) % 512)];
  });
  return gzipSync(Buffer.concat([...blocks, Buffer.alloc(1024)]));
}

/** tzdata rebuilt from the snapshot: zone.tab rows per country, the version file and the licence. */
export function tzdataRoutes(countries, { version, license = "Unless specified below, all files in the tz code and data (including\nthis LICENSE file) are in the public domain.\n" } = {}) {
  const rows = countries.flatMap((country) => (country.timeZones ?? []).map((zone) => `${country.codes.iso2}\t+0000+00000\t${zone}`));
  return [{ match: ["tzdata", ".tar.gz"], body: tarGz({ "zone.tab": `# comment\n${rows.join("\n")}\n`, version: `${version}\n`, LICENSE: license }) }];
}

export function citiesRoutes(cities, divisions = []) {
  const lines = cities.map((city) => {
    const row = Array(19).fill("");
    Object.assign(row, { 0: city.sourceId, 1: city.name, 2: city.asciiName, 4: city.latitude, 5: city.longitude, 7: city.featureCode, 8: city.countryCode,
      10: city.administrativeCodes.level1 ?? "", 11: city.administrativeCodes.level2 ?? "", 14: city.population ?? 0, 17: city.timezone ?? "", 18: city.sourceModifiedAt ?? "" });
    return row.join("\t");
  });
  const divisionLines = divisions.map((division) => [division.code, division.name, division.asciiName, division.geoNamesId].join("\t"));
  const level2 = new Map(cities.filter((city) => city.administrativeLevel2Name && city.administrativeCodes.level1 && city.administrativeCodes.level2)
    .map((city) => [`${city.countryCode}.${city.administrativeCodes.level1}.${city.administrativeCodes.level2}`, city.administrativeLevel2Name]));
  const level2Lines = [...level2].map(([code, name]) => [code, name, name, "1"].join("\t"));
  const isoLines = divisions.filter((division) => division.isoCode).map((division) => `${division.geoNamesId},${division.isoCode}`);
  return [{ match: ["cities1000.zip"], body: zip("cities1000.txt", `${lines.join("\n")}\n`) },
    { match: ["admin1CodesASCII.txt"], body: `${divisionLines.join("\n")}\n` },
    { match: ["admin2Codes.txt"], body: `${level2Lines.length ? level2Lines.join("\n") : "XX.1.1\tNone\tNone\t1"}\n` },
    { match: ["query.wikidata.org"], body: `gn,iso\n${isoLines.join("\n")}\n` }];
}

export function globalRoutes(countries, observations, boundaries = []) {
  // The snapshot holds the corrected facts; GeoNames still has the old ones, so the source served here does too.
  const geoNamesStale = { BG: { currency: { code: "BGN", name: "Lev" } }, KZ: { capital: "Nur-Sultan" } };
  const countryInfo = countries.map((country) => {
    const row = Array(19).fill("");
    const stale = geoNamesStale[country.codes.iso2] ?? {};
    const currency = stale.currency ?? country.currencies[0];
    if (stale.capital) country = { ...country, capital: stale.capital };
    Object.assign(row, { 0: country.codes.iso2, 1: country.codes.iso3, 2: country.codes.isoNumeric ?? "", 4: country.names.geoNames, 5: country.capital ?? "",
      6: country.areaKm2 ?? "", 8: country.continent ?? "", 10: currency?.code ?? "", 11: currency?.name ?? "", 15: country.languages.join(","),
      16: country.geoNamesId ?? "", 17: country.neighbourCodes.join(","), 9: country.topLevelDomain ?? "", 12: (country.callingCodes ?? []).join(" and "),
      13: country.postalCode?.format ?? "", 14: country.postalCode?.pattern?.slice(4, -2) ?? "" });
    return row.join("\t");
  });
  const boundaryById = new Map(boundaries.map((boundary) => [boundary.countryId, boundary]));
  const features = countries.filter((country) => boundaryById.has(country.id)).map(({ id, codes, names }) => [codes, names, boundaryById.get(id)]).map(([codes, names, boundary]) => ({
    properties: { ISO_A3_EH: codes.iso3, NAME_EN: names.naturalEarthEnglish, NAME_PT: names.naturalEarthPortuguese, ADMIN: boundary.naturalEarthName,
      SOVEREIGNT: boundary.sovereignEntity, NOTE_ADM0: boundary.notes[0], NOTE_BRK: boundary.notes[1] },
    geometry: boundary.geometry,
  }));
  const indicatorCodes = [...new Set(observations.map((row) => row.indicatorCode))];
  return [
    { match: ["countryInfo.txt"], body: ["#ISO\tISO3\tISO-Numeric\tfips\tCountry\tCapital\tArea(in sq km)\tPopulation\tContinent\ttld\tCurrencyCode\tCurrencyName\tPhone\tPostal Code Format\tPostal Code Regex\tLanguages\tgeonameid\tneighbours\tEquivalentFipsCode", ...countryInfo].join("\n") },
    { match: ["ne_110m_admin_0_countries.geojson"], body: JSON.stringify({ features }) },
    ...indicatorCodes.map((code) => ({ match: ["api.worldbank.org", code], body: JSON.stringify([{ lastupdated: "2026-11-11" },
      observations.filter((row) => row.indicatorCode === code).map((row) => ({ countryiso3code: row.countryCode, date: row.referencePeriod, value: row.value }))]) })),
  ];
}
