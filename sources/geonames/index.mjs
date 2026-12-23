// SPDX-License-Identifier: Apache-2.0
import { createHash } from "node:crypto";
import { fetchSource } from "../shared/fetch.mjs";

export const countryInfoUrl = "https://download.geonames.org/export/dump/countryInfo.txt";

export async function fetchCountryInfo() {
  const response = await fetchSource(countryInfoUrl);
  const body = response.bytes.toString("utf8");
  const countries = body.split(/\r?\n/)
    .filter((line) => line && !line.startsWith("#"))
    .map((line) => {
      const fields = line.split("\t");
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
