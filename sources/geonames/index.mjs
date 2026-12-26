// SPDX-License-Identifier: Apache-2.0
import { createHash } from "node:crypto";
import { fetchSource } from "../shared/fetch.mjs";

export const countryInfoUrl = "https://download.geonames.org/export/dump/countryInfo.txt";

export async function fetchCountryInfo() {
  const response = await fetchSource(countryInfoUrl);
  const body = response.bytes.toString("utf8");
  // Fields are read by position, so a column GeoNames adds or moves would shift values silently: check the header first.
  const header = "#ISO\tISO3\tISO-Numeric\tfips\tCountry\tCapital\tArea(in sq km)\tPopulation\tContinent\ttld\tCurrencyCode\tCurrencyName\tPhone\tPostal Code Format\tPostal Code Regex\tLanguages\tgeonameid\tneighbours\tEquivalentFipsCode";
  if (!body.split(/\r?\n/).includes(header)) throw new Error("GeoNames countryInfo.txt header changed; check the column order before importing");
  const countries = body.split(/\r?\n/)
    .filter((line) => line && !line.startsWith("#"))
    .map((line) => {
      const fields = line.split("\t");
      if (fields.length !== 19) throw new Error(`GeoNames countryInfo.txt row with ${fields.length} fields instead of 19: ${fields[0]}`);
      if (!/^[A-Z]{2}$/.test(fields[0] ?? "") || !/^[A-Z]{3}$/.test(fields[1] ?? "")) return null;
      return {
        iso2: fields[0], iso3: fields[1], numeric: fields[2], name: fields[4], capital: fields[5],
        areaKm2: fields[6], continent: fields[8], currencyCode: fields[10], currencyName: fields[11],
        languages: fields[15], geonamesId: fields[16], neighbours: fields[17],
        tld: fields[9], phone: fields[12], postalCodeFormat: fields[13], postalCodeRegex: fields[14],
      };
    })
    .filter(Boolean);
  return {
    countries,
    sha256: createHash("sha256").update(body).digest("hex"),
    lastModified: response.headers.get("last-modified"),
    etag: response.headers.get("etag"),
  };
}
