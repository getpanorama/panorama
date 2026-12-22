# Licenças dos dados

A licença Apache-2.0 do [LICENSE](LICENSE) cobre o **código** do Panorama. Ela **não** cobre os dados nem as ilustrações: cada conjunto mantém os termos das suas fontes, resumidos abaixo e registrados no manifesto que acompanha os dados. Ao redistribuir dados, mantenha a atribuição e cumpra os termos de cada fonte. A PTAX é ODbL: bases derivadas redistribuídas devem permanecer sob a mesma licença.

Esta matriz é uma revisão documental de termos públicos, feita em 12/12/2026 sobre o recorte distribuído. Não é parecer jurídico nem garantia para usos fora desse recorte.

| Dataset | Redistribuição | Comercial | Atribuição/restrições principais | Decisão |
|---|---|---|---|---|
| `global-countries` | Condicional aos arquivos e ao escopo manifestado | Sim sob termos consultados, cumpridas condições | Natural Earth, GeoNames e Twemoji; créditos e licença gráfica acompanham SVGs | Incluído com condições |
| `global-cities` | Condicional para o recorte GeoNames `cities15000` | Sim sob CC BY 4.0 | Creditar GeoNames, linkar a fonte e indicar adaptação; não é cadastro oficial completo | Incluído com condições |
| `bcb-ptax` | Condicional sob ODbL | Sim, cumpridas ODbL/share-alike aplicáveis | Atribuição ao Banco Central; avisos ODbL junto da base adaptada | Incluído com condições |
| `eurostat-nuts3-population` | Condicional, sujeita a exceções específicas | Sim com atribuição, sujeita a exceções | Creditar Eurostat, declarar adaptação e não sugerir endosso | Incluído com condições |

Os arquivos CSV do pacote acompanham `downloads/LICENCAS.md` com a atribuição de cada um.

### `global-countries`

- **Natural Earth:** domínio público para os dados geográficos deste projeto. Crédito recomendado: “Made with Natural Earth”. [Termos](https://www.naturalearthdata.com/about/terms-of-use/)
- **GeoNames:** CC BY 4.0; atribuir a GeoNames com link ou referência. [Termos de dados](https://www.geonames.org/export/)
- O dataset combina e normaliza dados destas fontes. O manifesto mantém atribuição, URL e hash por fonte. A geometria adota as convenções cartográficas do Natural Earth, sem declarar soberania jurídica.

- **Unicode CLDR 49.0.0:** nomes dos países em português do Brasil (`names.cldrPortuguese`), sob a Unicode License v3, que permite usar, copiar, modificar e redistribuir desde que o aviso de copyright e permissão acompanhe os dados. O aviso está em [LICENSES/Unicode-3.0.txt](LICENSES/Unicode-3.0.txt); a versão, as URLs e os hashes das respostas estão no manifesto. [CLDR](https://cldr.unicode.org/)

- **IANA Time Zone Database (tzdata 2026f):** fusos horários por país (`timeZones`), de `zone.tab`. Os dados estão em domínio público, segundo o arquivo `LICENSE` da distribuição. [tz](https://www.iana.org/time-zones)

### `global-cities`

- **GeoNames:** Creative Commons Attribution 4.0. A atribuição “GeoNames geographical database” e o link para GeoNames são preservados no manifesto. A extração contém lugares acima de 15 mil habitantes ou capitais e seus dados podem ser incompletos. As divisões de primeiro nível (`admin1CodesASCII.txt`) vêm do mesmo serviço, sob a mesma licença e atribuição. [Termos](https://www.geonames.org/export/)

### `bcb-ptax`

- **Banco Central do Brasil, PTAX:** a página oficial do conjunto no Portal de Dados Abertos do BCB indica a Open Database License (ODbL) 1.0. [Catálogo PTAX](https://dadosabertos.bcb.gov.br/dataset/taxas-de-cambio-todos-os-boletins-diarios) · [Texto da ODbL 1.0 neste pacote](LICENSES/ODbL-1.0.txt) · [ODbL 1.0 (opendatacommons.org)](https://opendatacommons.org/licenses/odbl/1-0/). O manifesto inclui a fonte, o endpoint, os hashes das respostas e os limites do uso da taxa.
- **O que a ODbL exige, separado da licença do código:**
  1. **Atribuição:** creditar o Banco Central do Brasil como fonte.
  2. **Aviso de licença:** ao redistribuir os arquivos do PTAX (JSON, CSV), informar que estão sob ODbL 1.0 e incluir o texto da licença ou seu endereço. Este pacote traz o texto em `LICENSES/ODbL-1.0.txt`.
  3. **Share-alike:** os arquivos `datasets/economics/bcb-ptax/*` e `cotacoes-ptax-banco-central.csv` são uma **base derivada** (seleção, normalização e renomeação de campos). Se você os redistribuir ou publicar uma base adaptada a partir deles, ela deve permanecer sob a ODbL.
  4. **Obras produzidas** (gráficos, relatórios, análises) feitas com esses dados não precisam estar sob a ODbL, mas devem indicar a origem.
  5. **Software que consulta a base** não se torna ODbL. O código do Panorama continua sob Apache-2.0.
  6. **Não misture o PTAX em um mesmo arquivo com outros dados**: isso poderia estender o share-alike ao conjunto.
- A licença Apache-2.0 **não** se aplica aos dados do PTAX, e a ODbL **não** se aplica ao código do Panorama.

### Imagens de bandeira

- **Twemoji v17.0.3:** 250 ilustrações SVG de bandeiras, licenciadas sob CC BY 4.0. A licença original está junto dos arquivos em `datasets/geography/global-countries/flags/LICENSE-GRAPHICS`; os créditos e o hash de cada imagem estão no manifesto do conjunto global.
- As imagens são ilustrações, não reproduções oficiais fornecidas por governos. Dois códigos da lista geográfica atual não têm imagem correspondente na versão fixada. Para todos os demais, o emoji em Unicode continua disponível como alternativa separada.
- A atribuição exigida é “Twemoji graphics © Twitter, Inc. and other contributors”, com referência à licença CC BY 4.0.

### `eurostat-nuts3-population`

- **Eurostat, tabela `demo_r_pjanaggr3`: `confirmada, com condições` para o recorte usado.** O aviso do Eurostat autoriza reutilização comercial e não comercial de dados estatísticos mediante atribuição; condições individuais e dados de terceiros são exceções. A ficha desta tabela identifica Eurostat como fonte. Manifesto e CSV registram fonte, data, alterações, atribuição, hashes e o aviso de que a adaptação é responsabilidade do Panorama. **O aviso permite o reuso comercial apenas para dados dos Estados-Membros da UE, dos países da EFTA e dos países candidatos oficiais;** para os demais países só há reuso não comercial. Todos os 36 países deste conjunto estão nesses grupos, e `validators/eurostat-regional-population.mjs` impede que um país de fora deles entre no snapshot sem uma revisão. Não sugerir endosso da Comissão Europeia/Eurostat. Esta decisão não vale para outras tabelas ou ativos do portal. [Condições gerais e exceções](https://ec.europa.eu/eurostat/help/copyright-notice), [ficha da tabela](https://ec.europa.eu/eurostat/databrowser/view/demo_r_pjanaggr3/default/map?lang=en).
