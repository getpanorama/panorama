# Receitas

**Português** · [English](recipes.en.md)

Problemas comuns, resolvidos em poucas linhas. Cada receita roda como está, num arquivo `.mjs`, depois de `npm install @getpanorama/data`, e um teste do projeto roda todas elas a cada versão.

## Lista de países em português para um formulário

Nomes em português, com bandeira, em ordem alfabética do português (Á vem junto com A).

```js
import { countries, getCountry } from "@getpanorama/data/global/countries";

const collator = new Intl.Collator("pt-BR");
const options = countries
  .map((country) => ({ value: country.codes.iso2, name: getCountry(country.id, { locale: "pt-BR" }).name, flag: country.flagEmoji }))
  .toSorted((a, b) => collator.compare(a.name, b.name));

console.log(options.length, options.find((option) => option.value === "DE"));
```

## Converter um preço em dólar para reais

Usa o fechamento PTAX mais recente do pacote. Mostre sempre a data: é a cotação daquele dia, não a de agora.

```js
import { getCurrencyQuotes } from "@getpanorama/data/economics/ptax";

const [usd] = getCurrencyQuotes("USD");
const price = 49.9;
const reais = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(price * usd.rateSell);

console.log(`US$ ${price} ≈ ${reais} (PTAX de ${usd.referenceDate})`);
```

## Estados de um país para um formulário

As divisões de primeiro nível do GeoNames: estados no Brasil e nos Estados Unidos, províncias, regiões.

```js
import { getAdministrativeDivisions } from "@getpanorama/data/global/cities";

const states = getAdministrativeDivisions("BR").toSorted((a, b) => a.name.localeCompare(b.name, "pt-BR"));

console.log(states.length, states.slice(0, 3).map((state) => state.name));
```

## Que horas são nas maiores cidades de um país

Cada lugar traz o seu fuso IANA, pronto para o `Intl`.

```js
import { getCitiesByCountry } from "@getpanorama/data/global/cities";

const largest = getCitiesByCountry("BR").toSorted((a, b) => b.population - a.population).slice(0, 3);
for (const city of largest) {
  const time = new Intl.DateTimeFormat("pt-BR", { timeZone: city.timezone, timeStyle: "short" }).format(new Date());
  console.log(`${city.name}: ${time} (${city.timezone})`);
}
```

## Cidades de um país só quando o usuário escolher

Num app web, carregue as cidades do país escolhido, sem levar as do mundo todo para o bundle.

```js
import { loadCities } from "@getpanorama/data/global/cities/load";

const cities = await loadCities("PT");
const names = cities.toSorted((a, b) => b.population - a.population).slice(0, 5).map((city) => city.name);

console.log(names);
```

## Contorno de um país para um mapa

Um GeoJSON pronto para Leaflet, MapLibre ou D3. A escala é 1:110m, feita para mapas-múndi.

```js
import { getCountry } from "@getpanorama/data/global/countries";
import { getCountryBoundary } from "@getpanorama/data/global/boundaries";

const country = getCountry("BR");
const feature = { type: "Feature", properties: { name: country.name, iso3: country.codes.iso3 }, geometry: getCountryBoundary("BR").geometry };

console.log(feature.geometry.type, feature.properties);
```
