# Fontes, proveniência e confiança

Todos os dados são snapshots: representam o que a fonte publicava na data de importação. As condições de uso estão em [DATA-LICENSES.md](../DATA-LICENSES.md).

## Países, lugares, câmbio e bandeiras

O PTAX cobre as dez moedas que o Banco Central publica (USD, EUR, GBP, JPY, AUD, CAD, CHF, DKK, NOK, SEK), com os fechamentos diários dos 365 dias anteriores à importação. O campo `limitations` do manifesto registra a cobertura de cada importação.

- **Natural Earth:** geometrias administrativas mundiais em escala 1:110m; domínio público. O conjunto marca disputas com convenções cartográficas próprias, não com decisão jurídica sobre soberania.
- **GeoNames:** arquivo `countryInfo.txt` com países/áreas, códigos, capitais, continentes, idiomas, moedas e vizinhos; licença CC BY 4.0 e atribuição obrigatória.

- **GeoNames `cities15000.zip`:** 34.301 lugares em 244 países/áreas, incluindo lugares com população acima de 15 mil ou capitais. A população, quando presente, é o valor registrado no GeoNames. O manifesto contém hash do arquivo original, atribuição, transformação e limitações. Não é um cadastro completo de municípios/cidades.
- **GeoNames `admin1CodesASCII.txt`:** 3.803 divisões de primeiro nível (estados, províncias, regiões) em `divisions.json`, ligadas às cidades por `administrativeCodes.level1`. Os códigos são do GeoNames (`BR.27` é São Paulo), não ISO 3166-2; algumas cidades têm código sem divisão correspondente.
- **Banco Central do Brasil — PTAX:** boletins de fechamento de cada dia útil do último ano, em `history.json`, e o fechamento mais recente de cada moeda, em `observations.json`. Compra e venda são mantidas separadas; cada moeda tem sua data, e dias sem expediente não têm boletim. A fonte disponibiliza a API OData e indica licença ODbL. Os dados são referências de mercado, não oferta de câmbio no varejo.
- **Bandeiras:** cada país pode usar o campo Unicode `flagEmoji` ou o caminho local `flagImage`. Os SVGs são Twemoji v17.0.3 sob CC BY 4.0, com licença, atribuição e hashes locais. São ilustrações, não arquivos oficiais de governos; dois códigos não têm imagem correspondente.

## População regional (Eurostat)

- **Eurostat, `demo_r_pjanaggr3`:** snapshot da população total em 1º de janeiro de 2025 por região NUTS 3. O recorte atual tem 1.338 regiões em 36 países/áreas; foram preservados nome, código, ligação explícita ao país, valor e status original (`e`, `p` ou ausente).
- A API Statistics pública retorna JSON-stat 2.0; não exige autenticação e é gratuita. A base pode ser atualizada até duas vezes ao dia, mas a API só serve a versão atual e não fornece o histórico de snapshots anteriores. O importador fixado consulta apenas 2025 e registra a atualização da fonte e o hash da resposta. [Dataset e cobertura](https://ec.europa.eu/eurostat/databrowser/view/demo_r_pjanaggr3/default/map?lang=en), [API oficial](https://ec.europa.eu/eurostat/en/web/user-guides/data-browser/api-data-access/api-introduction).
- O aviso geral permite reutilização comercial e não comercial de dados estatísticos com atribuição, sujeito a avisos específicos e exceções de terceiros. O cadastro desta tabela informa Eurostat como fonte; isso foi confirmado para este recorte, sem estender a conclusão a outros produtos do portal. [Aviso de reutilização](https://ec.europa.eu/eurostat/help/copyright-notice).
- Atualize com `npm run data:update:europe`; valide com `npm run data:validate`. O snapshot local permite uso offline e guarda os status sem interpretá-los automaticamente.

Cada dataset tem um manifesto em `datasets/` com fonte, data de importação, período de referência, hash do conteúdo, transformações e limitações. `getDataset(id)` expõe esses metadados, e a CLI grava um sidecar `<arquivo>.meta.json` em cada exportação.

## O que o hash garante

`contentSha256` é o SHA-256 de `JSON.stringify` dos registros. No PTAX, ele cobre as cotações mais recentes; `historySha256` cobre o histórico, e `versionHash` combina os dois. Ele detecta alteração do conteúdo, mas não prova que a fonte estava correta, não identifica quem publicou e não substitui assinatura.

## Estado de redistribuição

Os manifestos incluídos no pacote trazem `rightsReview` e `redistribution`, com uso, redistribuição, uso comercial, atribuição, share-alike, restrições e URL dos termos.

`conditional` significa que uma revisão documental permite o uso dentro do recorte e das condições descritas. Não é parecer jurídico. Metadado ausente não equivale a aprovação. Veja [DATA-LICENSES.md](../DATA-LICENSES.md).
