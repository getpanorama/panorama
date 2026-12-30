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

The same list in the visitor's language (104 languages, a few KB each):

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

## Countries grouped by region

A `<select>` with an `<optgroup>` per UN region (Africa, Americas, Asia, Europe, Oceania), or per subregion.

```js
import { countries } from "@getpanorama/data/global/countries";
import { getCountryConventions } from "@getpanorama/data/global/conventions";

const groups = new Map();
for (const country of countries) {
  const region = getCountryConventions(country.codes.iso2)?.region?.name ?? "Other";
  groups.set(region, [...(groups.get(region) ?? []), country.name]);
}
console.log([...groups.keys()].sort(), groups.get("Europe")?.length);
```

## Date picker and units that fit the user's country

The first day of the week, the clock and the units people expect, from the country alone (no locale string needed).

```js
import { getCountryConventions } from "@getpanorama/data/global/conventions";

const conventions = getCountryConventions("US");
const days = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
if (conventions) {
  console.log(`Week starts on ${days[conventions.week.firstDay - 1]}`); // Week starts on Sunday
  const time = new Intl.DateTimeFormat(conventions.locale, { hour: "numeric", minute: "2-digit", hourCycle: conventions.hourCycle, timeZone: "UTC" });
  console.log(time.format(new Date(Date.UTC(2026, 0, 1, 15, 30)))); // 3:30 PM
  console.log(conventions.temperatureUnit, conventions.paperSize); // fahrenheit US-Letter
}
```

`currencyDigits` gives the decimals of a price input: `getCountryConventions("JP")?.currencyDigits.JPY` is 0.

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

## State from a Brazilian phone number

The area code (DDD) of a phone number gives the state, which can prefill the state field of a form. Each area code carries the `divisionCode` of its states, the key of `global/divisions`:

```js
import { getStatesByAreaCode } from "@getpanorama/data/brazil/area-codes";
import { getAdministrativeDivision } from "@getpanorama/data/global/divisions";

const phone = "(61) 99999-0000";
const states = getStatesByAreaCode(phone).flatMap((state) => {
  const division = getAdministrativeDivision(state.divisionCode);
  return division ? [division] : [];
});

if (states.length === 1) console.log(`Prefill the state: ${states[0]?.name}`);
else console.log(`This area code covers ${states.map((division) => division.name).join(" and ")}: let the user choose.`);
```

Four codes cover two states (61, 42, 47 and 49), so keep the choice open for those. The data maps area codes to states, not to cities. A number without `+55` or `0055` is read as Brazilian: if your form also takes foreign numbers, prefill only when the user picked Brazil or typed `+55`. Prefill when the field loses focus (`change`), not on every keystroke: a number half typed can read as another code.

## A state's profile: capital, neighbors and biomes

`global/facts` gives a state's capital, bordering states, area and population, and `brazil/biomes` its biomes. Names come in the user's language:

```js
import { loadDivisionFacts } from "@getpanorama/data/global/facts";
import { getDivisionCapitalName, getDivisionName } from "@getpanorama/data/global/names";
import { getBiomesByState } from "@getpanorama/data/brazil/biomes";

const facts = await loadDivisionFacts("BR-MT"); // ISO 3166-2 code or GeoNames code ("BR.14"), not "MT" alone
if (facts) {
  const neighbors = await Promise.all((facts.neighbours ?? []).map((code) => getDivisionName(code, "pt-BR")));
  console.log({
    capital: await getDivisionCapitalName("BR-MT", "pt-BR"), // "Cuiabá"
    neighbors, // ["Amazonas", "Mato Grosso do Sul", "Pará", "Rondônia", "Goiás", "Tocantins"], in GeoNames code order
    population: facts.population, // { value, year }: the year varies, show it
    biomes: getBiomesByState("MT").map((biome) => biome.name), // ["Amazônia", "Cerrado", "Pantanal"]
  });
}
```

A fact Wikidata does not have is `null` and a name it does not have in a language is `undefined`: show a dash rather than a guess. `facts.neighboursSource` says whether the neighbors are Wikidata's or measured on the Natural Earth map.

## Convert a price from Brazilian reais to dollars

Uses the latest PTAX closing rate in this version's snapshot. Always show `referenceDate`: it is that day's rate, not today's, and a newer rate arrives only with a new release.

```js
import { getCurrencyQuotes } from "@getpanorama/data/economics/ptax";

const [usd] = getCurrencyQuotes("USD");
if (!usd) throw new Error("No USD quote in this snapshot");
const price = 199.9;
const reais = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(price);
const dollars = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(price / usd.rateSell);

console.log(`${reais} ≈ ${dollars} (PTAX of ${usd.referenceDate})`);
```

## State, then city: a cascading select

The user picks a state, then a city in it. States come from `loadAdministrativeDivisions`, which loads one country's states and no places; the places of one country come from `loadCities`, only when asked. In Brazil each place carries its municipality: `administrativeCodes.level2` is the 7-digit IBGE municipality code and `administrativeLevel2Name` its name, so a list of municipalities keeps one entry per code. Places alone are not a municipality list: districts share names with municipalities (Bahia has two "Laje"), and `PPLX` places are neighborhoods.

```js
import { loadAdministrativeDivisions } from "@getpanorama/data/global/divisions/load";
import { loadCities } from "@getpanorama/data/global/cities/load";

const states = [...await loadAdministrativeDivisions("BR")].sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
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

## Find a state or city from what the user typed

For a search box instead of a select, look states and places up by name. Within one country, filter that country's states yourself, as below: it loads only those states. `searchCities` ignores case and accents and puts the best match first:

```js
import { loadAdministrativeDivisions } from "@getpanorama/data/global/divisions/load";
import { searchCities } from "@getpanorama/data/global/cities/load";

const fold = (text = "") => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
const typed = fold("sao paulo");
const states = await loadAdministrativeDivisions("BR");
// "SP" is the end of the ISO code (BR-SP); otherwise match the start of the name.
const state = states.find((division) => division.isoCode?.toLowerCase() === `br-${typed}`) ?? states.find((division) => fold(division.name).startsWith(typed));
if (!state) throw new Error("No state matches");

const cities = (await searchCities("BR", "sao jose", { division: state.code })).slice(0, 10); // the first ten suggestions
// A district can share its municipality's name (Bahia has two "Laje"): show the municipality when it differs.
const labels = cities.map((city) => (city.administrativeLevel2Name && city.administrativeLevel2Name !== city.name ? `${city.name} (${city.administrativeLevel2Name})` : city.name));
console.log(state.name, labels.slice(0, 3));
```

`division` takes the state's GeoNames `code` (`"BR.27"`), as the state record carries it, or its ISO code (`"BR-SP"` or `"SP"`). To search states across every country, with ranked matches, use `searchAdministrativeDivisions(query, country?)` from `global/divisions`; it carries every country's states (about 140 KB in a bundle). Place names are GeoNames', so a local spelling it does not record finds nothing; offer the select as a fallback.

## What time it is in a country's largest cities

Every place carries its IANA time zone, ready for `Intl`.

```js
import { getCitiesByCountry } from "@getpanorama/data/global/cities";

const largest = getCitiesByCountry("US")
  .filter((city) => city.featureCode !== "PPLX")
  .sort((a, b) => (b.population ?? 0) - (a.population ?? 0))
  .slice(0, 3);
for (const city of largest) {
  const timeZone = city.timezone;
  const time = new Intl.DateTimeFormat("en-US", { timeZone, timeStyle: "short" }).format(new Date());
  console.log(`${city.name}: ${time} (${timeZone})`);
}
```

GeoNames lists New York's boroughs as places of their own, so Brooklyn comes third, ahead of Chicago.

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
  .flatMap((code) => getCountry(code)?.name ?? [])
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

// The defaults only give the parameters their shape, so the recipe also type-checks as TypeScript.
function haversineKm(a = { latitude: 0, longitude: 0 }, b = { latitude: 0, longitude: 0 }) {
  const toRadians = (degrees = 0) => (degrees * Math.PI) / 180;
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

## A country's time zones and local times

List every time zone in a country and show the current local time in each one. Sort the zones first, because `timeZones` follows the IANA `zone.tab` file order, which is not an order of importance or size.

```js
import { getCountry } from "@getpanorama/data/global/countries";

const country = getCountry("BR");
if (!country) throw new Error("Unknown country code");

if (country.timeZones.length === 0) {
  console.log(`${country.name} has no time zones listed.`);
} else {
  for (const timeZone of [...country.timeZones].sort()) {
    const time = new Intl.DateTimeFormat("en-US", {
      timeZone,
      timeStyle: "short",
    }).format(new Date());
    console.log(`${timeZone}: ${time}`);
  }
}
```

Some territories have no time zones listed, so keep the empty case. A zone name such as `America/Sao_Paulo` stays the same all year; `Intl.DateTimeFormat` applies the offset the zone has on that date, daylight saving time included where the zone has it.

## Countries the news covered most, with names and flags

Each news row carries the country's `countryId`, so the country record gives the flag and `global/names` the name in the reader's language:

```js
import { getNewsAttention, weeklyTrendsManifest } from "@getpanorama/data/trends";
import { getCountry } from "@getpanorama/data/global/countries";
import { loadCountryNames } from "@getpanorama/data/global/names";

const names = await loadCountryNames("pt-BR");
const { from, to } = weeklyTrendsManifest.referencePeriod;
console.log(`News coverage from ${from} to ${to}:`);

for (const row of getNewsAttention().slice(0, 5)) {
  const country = getCountry(row.countryId);
  if (!country) continue;
  const name = names?.[country.codes.iso2] ?? country.name;
  console.log(`${country.flagEmoji} ${name}: ${row.articles.toLocaleString("en-US")} articles`);
}
```

`articles` counts the articles that reported events in the country that week; it measures coverage, not importance. The week is the one in `weeklyTrendsManifest.referencePeriod`, not necessarily the last complete one: show it with the numbers.

## A European country's largest regions

Each European region carries its country's `countryId`. Start from the country and sort its regions by population:

```js
import { getCountry } from "@getpanorama/data/global/countries";
import { getEuropeanRegionalPopulation } from "@getpanorama/data/europe";

const country = getCountry("PT");
if (!country) throw new Error("Unknown country code");

const regions = [...getEuropeanRegionalPopulation(country.id)].sort((a, b) => b.value - a.value);
const total = regions.reduce((sum, region) => sum + region.value, 0);

console.log(`${country.name} (capital ${country.capital}, ${country.currencies[0]?.code}): ${regions.length} regions`);
for (const region of regions.slice(0, 3)) {
  const share = ((100 * region.value) / total).toFixed(1);
  console.log(`${region.regionName}: ${region.value.toLocaleString("en-US")} people (${share}%)`);
}
```

The regions are Eurostat's NUTS 3 statistical areas; they do not always match the states and provinces of `global/divisions`.
