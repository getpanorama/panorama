import { getCountry } from "@getpanorama/data/global/countries";
import { getCitiesByCountry } from "@getpanorama/data/global/cities";
import { getCurrencyQuotes } from "@getpanorama/data/economics/ptax";
import { listDatasets } from "@getpanorama/data";
import { getEuropeanRegionalPopulation } from "@getpanorama/data/europe";

const brazil = getCountry("BR");
if (!brazil) throw new Error("BR not found in the local country snapshot");

const result = {
  country: { id: brazil.id, name: brazil.name, capital: brazil.capital, flag: brazil.flagEmoji },
  samplePlaces: getCitiesByCountry("BR").slice(0, 3),
  ptaxUsd: getCurrencyQuotes("USD")[0] ?? null,
  europeanRegions: getEuropeanRegionalPopulation("DE").slice(0, 3),
  includedDatasets: listDatasets().map((dataset) => dataset.id),
};

console.log(JSON.stringify(result, null, 2));
