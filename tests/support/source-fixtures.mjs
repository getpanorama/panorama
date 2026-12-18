// SPDX-License-Identifier: Apache-2.0
// Rebuilds provider responses from the committed snapshots, so an importer run with them must reproduce the snapshot.
import { crc32, gzipSync } from "node:zlib";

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
    dimension: { geo: category(observations.map((row) => [row.regionCode, row.regionName])), time: category([["2025", "2025"]]) },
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

export function citiesRoutes(cities) {
  const lines = cities.map((city) => {
    const row = Array(19).fill("");
    Object.assign(row, { 0: city.sourceId, 1: city.name, 2: city.asciiName, 4: city.latitude, 5: city.longitude, 7: city.featureCode, 8: city.countryCode,
      10: city.administrativeCodes.level1 ?? "", 11: city.administrativeCodes.level2 ?? "", 14: city.population ?? 0, 17: city.timezone ?? "", 18: city.sourceModifiedAt ?? "" });
    return row.join("\t");
  });
  return [{ match: ["cities15000.zip"], body: zip("cities15000.txt", `${lines.join("\n")}\n`) }];
}

export function globalRoutes(countries, observations) {
  const countryInfo = countries.map((country) => {
    const row = Array(19).fill("");
    const [currency] = country.currencies;
    Object.assign(row, { 0: country.codes.iso2, 1: country.codes.iso3, 2: country.codes.isoNumeric ?? "", 4: country.names.geoNames, 5: country.capital ?? "",
      6: country.areaKm2 ?? "", 8: country.continent ?? "", 10: currency?.code ?? "", 11: currency?.name ?? "", 15: country.languages.join(","),
      16: country.geoNamesId ?? "", 17: country.neighbourCodes.join(",") });
    return row.join("\t");
  });
  const features = countries.filter((country) => country.boundary).map(({ codes, names, boundary }) => ({
    properties: { ISO_A3_EH: codes.iso3, NAME_EN: names.naturalEarthEnglish, NAME_PT: names.naturalEarthPortuguese, ADMIN: boundary.naturalEarthName,
      SOVEREIGNT: boundary.sovereignEntity, NOTE_ADM0: boundary.notes[0], NOTE_BRK: boundary.notes[1] },
    geometry: boundary.geometry,
  }));
  const indicatorCodes = [...new Set(observations.map((row) => row.indicatorCode))];
  return [
    { match: ["countryInfo.txt"], body: countryInfo.join("\n") },
    { match: ["ne_110m_admin_0_countries.geojson"], body: JSON.stringify({ features }) },
    ...indicatorCodes.map((code) => ({ match: ["api.worldbank.org", code], body: JSON.stringify([{ lastupdated: "2026-11-11" },
      observations.filter((row) => row.indicatorCode === code).map((row) => ({ countryiso3code: row.countryCode, date: row.referencePeriod, value: row.value }))]) })),
  ];
}
