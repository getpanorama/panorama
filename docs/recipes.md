# Recipes

Common problems, solved in a few lines. Each recipe runs as is in a `.mjs` file after `npm install @getpanorama/data`, and also type-checks as TypeScript with `strict` on. A project test runs all of them for every version.

## Country list for a form

English names, with flags, in alphabetical order.

```js
import { countries } from "@getpanorama/data/global/countries";

const collator = new Intl.Collator("en");
const options = countries
  .map((country) => ({ value: country.codes.iso2, name: country.name, flag: country.flagEmoji }))
  .sort((a, b) => collator.compare(a.name, b.name));

console.log(options.length, options.find((option) => option.value === "DE"));
```

In a `<select>`, put the flag after the name or leave it out: an option that starts with an emoji breaks typing a letter to jump to a country, screen readers read the flag aloud first, and Windows shows flag emoji as two letters. The [flag images](public-api.md#flag-images) work everywhere.

The same list in the visitor's language (104 languages, about 2 KB each):

```js
import { countries } from "@getpanorama/data/global/countries";
import { loadCountryNames } from "@getpanorama/data/global/names";

const locale = "pt-BR"; // navigator.language in the browser
const names = (await loadCountryNames(locale)) ?? {};
const collator = new Intl.Collator(locale);
const localized = countries
  .map((country) => ({ value: country.codes.iso2, name: names[country.codes.iso2] ?? country.name }))
  .sort((a, b) => collator.compare(a.name, b.name));

console.log(localized.find((option) => option.value === "DE")); // { value: "DE", name: "Alemanha" }
```

## Phone prefix and postal code in an address form

Each country has its calling codes and the shape of its postal code. The pattern checks the shape, not that the code exists.

```js
import { getCountry } from "@getpanorama/data/global/countries";

const brazil = getCountry("BR");
const pattern = brazil?.postalCode?.pattern;
const isValidShape = (code = "") => (pattern ? new RegExp(pattern).test(code.trim()) : true);

console.log(brazil?.callingCodes[0], brazil?.postalCode?.format, isValidShape("01310-100"), isValidShape("1310-100"));
```

Some countries have no postal system (`postalCode` is `null`), and the source pattern can be strict: Brazil's requires the hyphen, so normalize what people type (`"01310100"` to `"01310-100"`) before testing.

## Convert a price from Brazilian reais to dollars

Uses the latest PTAX closing rate in the package. Always show the date: it is that day's rate, not today's.

```js
import { getCurrencyQuotes } from "@getpanorama/data/economics/ptax";

const [usd] = getCurrencyQuotes("USD");
if (!usd) throw new Error("No USD quote in this snapshot");
const price = 199.9;
const dollars = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(price / usd.rateSell);

console.log(`R$ ${price} ≈ ${dollars} (PTAX of ${usd.referenceDate})`);
```

## State, then city: a cascading select

The user picks a state, then a city in it. States come from `global/divisions`, which loads no places; the places of one country come from `loadCities`, only when asked. In Brazil each place carries its municipality: `administrativeCodes.level2` is the 7-digit IBGE municipality code and `administrativeLevel2Name` its name, so a list of municipalities keeps one entry per code. Places alone are not a municipality list: districts share names with municipalities (Bahia has two "Laje"), and `PPLX` places are neighborhoods.

```js
import { getAdministrativeDivisions } from "@getpanorama/data/global/divisions";
import { loadCities } from "@getpanorama/data/global/cities/load";

const states = [...getAdministrativeDivisions("BR")].sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
const state = states.find((division) => division.isoCode === "BR-BA"); // the value the user picked
if (!state) throw new Error("Unknown state");

const municipalities = new Map();
for (const place of await loadCities("BR")) {
  const { level1, level2 } = place.administrativeCodes;
  if (level1 === state.admin1Code && level2 && place.administrativeLevel2Name) municipalities.set(level2, place.administrativeLevel2Name);
}
const cities = [...municipalities].map(([ibgeCode, name]) => ({ ibgeCode, name })).sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));

console.log(states.length, state.name, cities.length, cities.slice(0, 3));
// 27 Bahia 416 [{ ibgeCode: "2900108", name: "Abaíra" }, …]
```

GeoNames carries the municipality of about 99% of them: Bahia shows 416 of its 417 (Guaratinga is filed under Itabela). Outside Brazil, `level2` is GeoNames' own second-level code.

## What time it is in a country's largest cities

Every place carries its IANA time zone, ready for `Intl`.

```js
import { getCitiesByCountry } from "@getpanorama/data/global/cities";

const largest = getCitiesByCountry("US")
  .filter((city) => city.featureCode !== "PPLX")
  .sort((a, b) => (b.population ?? 0) - (a.population ?? 0))
  .slice(0, 3);
for (const city of largest) {
  const timeZone = city.timezone ?? "UTC";
  const time = new Intl.DateTimeFormat("en-US", { timeZone, timeStyle: "short" }).format(new Date());
  console.log(`${city.name}: ${time} (${timeZone})`);
}
```

## A country's cities only when the user picks it

In a web app, load the chosen country's cities without bundling the whole world's.

```js
import { loadCities } from "@getpanorama/data/global/cities/load";

const cities = await loadCities("JP");
const names = cities
  .filter((city) => city.featureCode !== "PPLX")
  .sort((a, b) => (b.population ?? 0) - (a.population ?? 0))
  .slice(0, 5)
  .map((city) => city.name);

console.log(names);
```

## A country's outline for a map

GeoJSON ready for Leaflet, MapLibre or D3. The scale is 1:110m, made for world maps.

```js
import { getCountry } from "@getpanorama/data/global/countries";
import { getCountryBoundary } from "@getpanorama/data/global/boundaries";

const country = getCountry("JP");
const boundary = getCountryBoundary("JP");
if (!country || !boundary) throw new Error("No outline for this code");
const feature = { type: "Feature", properties: { name: country.name, iso3: country.codes.iso3 }, geometry: boundary.geometry };

console.log(feature.geometry.type, feature.properties);
```

## A country's neighbors

Each country lists the codes of the countries it borders in `neighbourCodes`. Map each code back through `getCountry` to get its name, drop any code that does not resolve, and sort the names:

```js
import { getCountry } from "@getpanorama/data/global/countries";

const country = getCountry("BR");
if (!country) throw new Error("Unknown country code");

const neighbors = country.neighbourCodes
  .map((code) => getCountry(code)?.name)
  .filter((name) => name !== undefined)
  .sort((a, b) => a.localeCompare(b, "en"));

console.log(neighbors.length, neighbors);
```

For names in Brazilian Portuguese, pass `{ locale: "pt-BR" }` to each `getCountry` call and sort with `a.localeCompare(b, "pt-BR")` instead.

## Nearest city to a coordinate

Find the closest city to a latitude and longitude within one country. Load that country's cities with `loadCities`, leave out neighborhoods and small places, then rank the remaining cities by haversine distance.

```js
import { loadCities } from "@getpanorama/data/global/cities/load";

const point = { latitude: 52.52, longitude: 13.405 }; // Berlin
const countryCode = "DE";
const minimumPopulation = 100000;

function haversineKm(a, b) {
  const toRadians = (degrees) => (degrees * Math.PI) / 180;
  const earthRadiusKm = 6371;
  const dLat = toRadians(b.latitude - a.latitude);
  const dLon = toRadians(b.longitude - a.longitude);
  const lat1 = toRadians(a.latitude);
  const lat2 = toRadians(b.latitude);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  return 2 * earthRadiusKm * Math.asin(Math.sqrt(h));
}

const cities = await loadCities(countryCode);
const nearest = cities
  .filter((city) => city.featureCode !== "PPLX" && (city.population ?? 0) >= minimumPopulation)
  .map((city) => ({ city, distanceKm: haversineKm(point, city) }))
  .sort((a, b) => a.distanceKm - b.distanceKm)[0];

if (nearest) console.log(nearest.city.name, `${nearest.distanceKm.toFixed(1)} km`);
else console.log("No city passes the population filter; lower minimumPopulation.");
```

Notes:

- Change `countryCode` to search another country. Loading one country avoids bundling or scanning every city in the world.
- Places with `featureCode` `"PPLX"` are neighborhoods. Without that filter, the nearest place to central Berlin is the Mitte borough, not Berlin.
- Lower `minimumPopulation` if you need smaller places, or raise it when only major cities should be considered.
- The haversine result is a straight-line distance over the Earth, not a road distance or travel time.
- If `nearest` is `undefined`, the filters left out every city in that country. Lower the threshold and try again.


## Convert an amount with the PTAX rate

PTAX quotes are in Brazilian reais per unit of the foreign currency. To convert between two foreign currencies, go through reais: multiply by the sell rate of the source currency, then divide by the sell rate of the target currency. The example converts 250 euros to dollars with the latest bulletin, then shows the euro rate on a given date from the history.

```js
import { getCurrencyQuotes, getCurrencyQuoteHistory } from "@getpanorama/data/economics/ptax";

const [eur] = getCurrencyQuotes("EUR");
const [usd] = getCurrencyQuotes("USD");
if (!eur || !usd) throw new Error("No EUR or USD quote in this snapshot");

const amountEur = 250;
const amountBrl = amountEur * eur.rateSell;
const amountUsd = amountBrl / usd.rateSell;
const euros = new Intl.NumberFormat("en-US", { style: "currency", currency: "EUR" }).format(amountEur);
const dollars = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(amountUsd);
console.log(`${euros} = ${dollars} (PTAX of ${eur.referenceDate})`);

const [eurOnDate] = getCurrencyQuoteHistory("EUR", { from: "2026-12-01", to: "2026-12-01" });
if (eurOnDate) {
  console.log(`EUR sell rate on ${eurOnDate.referenceDate}: R$ ${eurOnDate.rateSell}`);
} else {
  console.log("No EUR bulletin on that date. It may be a weekend or holiday.");
}
```

Notes:

- Always show the bulletin date. It is that day's rate, not necessarily today's.
- Weekends and Brazilian holidays have no bulletin, so a history lookup for one date can return an empty list. Widen the range and take the latest entry if you need the most recent rate on or before a date.
- Use `rateSell` for both legs, as in the existing reais to dollars recipe. Do not mix `rateBuy` and `rateSell` unless you mean to model the spread.
