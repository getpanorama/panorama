# Recipes

[Português](receitas.md) · **English**

Common problems, solved in a few lines. Each recipe runs as is, in a `.mjs` file, after `npm install @getpanorama/data`, and a project test runs all of them for every version.

## Country list for a form

English names, with flags, in alphabetical order.

```js
import { countries } from "@getpanorama/data/global/countries";

const collator = new Intl.Collator("en");
const options = countries
  .map((country) => ({ value: country.codes.iso2, name: country.name, flag: country.flagEmoji }))
  .toSorted((a, b) => collator.compare(a.name, b.name));

console.log(options.length, options.find((option) => option.value === "DE"));
```

## Convert a price from Brazilian reais to dollars

Uses the latest PTAX closing rate in the package. Always show the date: it is that day's rate, not today's.

```js
import { getCurrencyQuotes } from "@getpanorama/data/economics/ptax";

const [usd] = getCurrencyQuotes("USD");
const price = 199.9;
const dollars = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(price / usd.rateSell);

console.log(`R$ ${price} ≈ ${dollars} (PTAX of ${usd.referenceDate})`);
```

## States of a country for a form

GeoNames first-level divisions: states in Brazil and the United States, provinces, regions.

```js
import { getAdministrativeDivisions } from "@getpanorama/data/global/cities";

const states = getAdministrativeDivisions("US").toSorted((a, b) => a.name.localeCompare(b.name, "en"));

console.log(states.length, states.slice(0, 3).map((state) => state.name));
```

## What time it is in a country's largest cities

Every place carries its IANA time zone, ready for `Intl`.

```js
import { getCitiesByCountry } from "@getpanorama/data/global/cities";

const largest = getCitiesByCountry("US").toSorted((a, b) => b.population - a.population).slice(0, 3);
for (const city of largest) {
  const time = new Intl.DateTimeFormat("en-US", { timeZone: city.timezone, timeStyle: "short" }).format(new Date());
  console.log(`${city.name}: ${time} (${city.timezone})`);
}
```

## A country's cities only when the user picks it

In a web app, load the chosen country's cities without bundling the whole world's.

```js
import { loadCities } from "@getpanorama/data/global/cities/load";

const cities = await loadCities("JP");
const names = cities.toSorted((a, b) => b.population - a.population).slice(0, 5).map((city) => city.name);

console.log(names);
```

## A country's outline for a map

GeoJSON ready for Leaflet, MapLibre or D3. The scale is 1:110m, made for world maps.

```js
import { getCountry } from "@getpanorama/data/global/countries";
import { getCountryBoundary } from "@getpanorama/data/global/boundaries";

const country = getCountry("JP");
const feature = { type: "Feature", properties: { name: country.name, iso3: country.codes.iso3 }, geometry: getCountryBoundary("JP").geometry };

console.log(feature.geometry.type, feature.properties);
```
