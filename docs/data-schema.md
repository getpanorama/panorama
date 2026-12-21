# Schemas e catálogo de dados

O pacote público inclui `dist-public/schemas/catalog.json` e um JSON Schema 2020-12 para cada dataset. O catálogo pode ser lido sem importar os registros:

```ts
import { getDataset, getSchemaCatalog } from "@getpanorama/data";

const catalog = getSchemaCatalog();
const countries = getDataset("global-countries");
console.log(catalog.resources.length, countries?.schema.path, countries?.fields);
```

Cada recurso informa seu caminho relativo ao catálogo, formato JSON/UTF-8, schema, chaves primárias, campos e relações conhecidas. `fields` apresenta o tipo observado, nulabilidade e presença dos campos; quando o manifesto declara unidade, ela é copiada para o campo correspondente. Chaves estrangeiras registradas aqui foram verificadas contra os IDs no snapshot incluído. O catálogo de países ainda informa a relação de vizinhança por IDs Panorama.

Os schemas são produzidos por `npm run schemas:build` a partir dos snapshots existentes. A geração não altera os registros. O script verifica que as chaves primárias declaradas não se repetem; os testes validam os quatro arquivos de registros contra os schemas e verificam as referências de país. Não se infere domínio estatístico, classificação de status ou comparabilidade apenas pelo tipo do campo.

Python, SQL e outros consumidores podem usar os caminhos e a descrição dos campos sem instalar o pacote TypeScript. Por exemplo, abra `dist-public/schemas/catalog.json`, localize um recurso e leia seu `path`, `schema`, `fields`, `primaryKey` e `foreignKeys`. Os JSON Schemas descrevem a estrutura dos registros; fontes, versões, hashes e limitações permanecem também nos manifests originais em `dist-public/datasets/`.

O catálogo usa `schemaVersion` separado de `datasetVersion` e da versão do pacote. Mudanças estruturais futuras devem atualizar o schema e seus testes. A descrição é limitada aos quatro datasets do pacote e não decide permissões de redistribuição.

## Que garantias o schema oferece

O schema gerado é **observacional**: tipos JSON, nulabilidade, campos presentes e campos obrigatórios descrevem os registros do snapshot usado na geração. Isso ajuda ferramentas a ler o snapshot; não prova que esses campos são completos ou válidos para todos os futuros snapshots da fonte.

As garantias são distintas:

- **Inferidas do snapshot:** tipos observados, nulabilidade, campos e presença no conjunto atual. Os schemas são regeneráveis e comparados byte a byte por `npm run schemas:check`.
- **Verificadas pelos validadores:** hashes canônicos, contagens, unicidade de chaves declaradas e as relações e restrições específicas que cada validador implementa. A cobertura exata consta em `validators/` e nos testes; uma restrição não implementada ali não deve ser presumida.
- **Documentadas pela fonte:** unidades, períodos, definições, códigos de status e limites metodológicos quando descritos nos manifests e documentos da fonte. A documentação é informação de proveniência, não uma validação automática de cada valor.
- **Ainda não verificadas pelo schema:** completude em relação à fonte, validade semântica universal, formatos que não foram declarados, comparabilidade entre conceitos e validade futura de códigos. O schema não converte esses pontos em garantias.

O catálogo/schema não é um contrato semântico completo. Uma mudança de forma pode exigir nova versão de schema; uma mudança de significado exige revisão de contrato, documentação e versionamento de dataset.
