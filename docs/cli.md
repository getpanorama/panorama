# CLI do Panorama

O CLI do pacote `@getpanorama/data` (comando `panorama`; sem instalar, `npx @getpanorama/data`) opera somente sobre os quatro snapshots incluídos. Não chama provedores, não atualiza arquivos, não imputa ausências e não faz deploy.

## Descobrir conjuntos

```sh
panorama datasets
panorama datasets --json
panorama datasets global-countries
```

A listagem apresenta ID, nome, contagem de registros e estado de revisão. `panorama datasets <id>` acrescenta versão, fontes e limitações; com `--json` devolve fonte, hash, data de importação, período e limitações.

## Exportar um conjunto

```sh
panorama export global-countries --format csv --output paises.csv
panorama export global-cities --format json --output lugares.json
panorama export bcb-ptax --format csv
```

Se `--format` for omitido, JSON é usado. `--output` grava os registros no caminho indicado e cria automaticamente um sidecar `<arquivo>.meta.json`. O sidecar inclui o manifest original, versão e hash do snapshot, hash SHA-256 do arquivo exportado, período, fontes e atribuições, revisão de direitos, limitações, schema, chaves, formato e contagem. Sem `--output`, os registros vão para stdout e o CLI escreve um objeto JSON de proveniência em stderr.

CSV é UTF-8 com separador vírgula, cabeçalho e linhas CRLF. Arrays de valores simples são serializados com `|`; objetos e colunas com arrays de objetos (`currencies`) são JSON dentro da célula; nulos/campos ausentes são célula vazia. As colunas de arrays em JSON são listadas em `jsonArrayColumns`; esses detalhes e a lista de colunas também constam no sidecar. Para uso direto em planilhas brasileiras, os arquivos da pasta `dist-public/downloads/` do pacote usam `;`.

IDs disponíveis:

- `global-countries`
- `global-cities`
- `bcb-ptax` (a cotação mais recente de cada moeda; o histórico do último ano está em `dist-public/downloads/cotacoes-ptax-historico.csv` e na página de cada versão no GitHub)
- `eurostat-nuts3-population`

## Usar em automação

`--json` fornece objetos com proveniência e limitações. `panorama --version` imprime somente a versão do pacote.

| Código | Significado |
|---|---|
| `0` | Concluído |
| `1` | Falha de leitura, gravação ou integridade |
| `2` | Uso inválido: comando, ID, formato, opção desconhecida ou repetida, valor ausente ou argumento excedente |

Erros vão para stderr; com uso inválido, nada é escrito em stdout nem em disco. Opções usam espaço (`--format csv`, não `--format=csv`). Para gravar em um arquivo cujo nome começa com `-`, use `./-nome`. `--format` prevalece sobre a extensão de `--output`; se divergirem, o CLI grava no formato pedido e avisa em stderr.

`panorama datasets` carrega apenas manifests e o catálogo leve. `panorama export <id>` importa sob demanda o arquivo do domínio pedido. Exportar `global-cities` ou `eurostat-nuts3-population` também carrega `global-countries`, necessário para as relações territoriais da API, mas não carrega os demais snapshots de registros.

Para filtros por país, código de moeda ou região NUTS, use os subpaths TypeScript documentados em [public-api.md](public-api.md). O CLI atual não replica todos os filtros da API.
