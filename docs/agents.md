# Panorama para agentes de IA

O Panorama fornece snapshots locais de dados públicos, com fontes, datas de referência e condições de uso. Ele não é um serviço hospedado, não tem endpoints HTTP nem servidor MCP e não garante dados em tempo real. A aplicação que integra o agente decide quais funções expor como ferramentas.

## Como consultar

```ts
import { getCountry } from "@getpanorama/data/global/countries";
import { getEuropeanRegionalPopulation } from "@getpanorama/data/europe";

const country = getCountry("BR");
// Confira o país antes: um identificador `undefined` significaria "todos os países".
const europeanRegions = country ? getEuropeanRegionalPopulation(country.id) : [];
```

Câmbio está em `@getpanorama/data/economics/ptax` (o fechamento mais recente com `getCurrencyQuotes`, o último ano com `getCurrencyQuoteHistory`) e cidades, com os estados e províncias de cada país (`getAdministrativeDivisions`, `getCityAdministrativeDivision`), em `@getpanorama/data/global/cities` (carregue só quando necessário). Contratos completos na [API](public-api.md). Sem código, use a [CLI](cli.md) ou os CSVs do pacote.

## Regras para respostas confiáveis

1. Devolva o resultado junto da fonte, do período de referência e das limitações do manifesto.
2. Não apresente um snapshot como dado em tempo real.
3. Campo ausente não é zero. Relacione registros por ID, nunca por nomes parecidos.
4. O recorte Eurostat tem só população NUTS3 de 2025: não é série, mapa nem cobertura global.
5. Não invente valores nem permissões de redistribuição; confira [DATA-LICENSES.md](../DATA-LICENSES.md).
