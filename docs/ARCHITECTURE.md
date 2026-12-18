# Arquitetura

Este documento descreve como o `@getpanorama/data` é organizado e o que esperar de cada parte. Ele é voltado a quem usa o pacote ou quer contribuir.

## Princípios

- **Offline.** Consultas leem arquivos locais. Nenhuma chamada de rede acontece em tempo de consulta.
- **Sem dependências de execução.** O pacote é só ESM e não depende de outros pacotes.
- **Proveniência primeiro.** Cada conjunto traz fonte, licença, período, data de importação e hash.
- **Dado ausente não é zero.** Nada é imputado e variantes de fontes diferentes não são misturadas.
- **Registros imutáveis.** Resultados são congelados; clone antes de alterar.

## Fluxo dos dados

```
sources/<fonte>/   importadores (único código que acessa a rede, rodado pelo mantenedor)
      ↓
datasets/<domínio>/<id>/   registros em JSON + manifest.json (versão, hash, licença)
      ↓
src/<domínio>/   módulos de consulta tipados
      ↓
dist-public/   pacote publicado (import, CLI, schemas e CSVs)
```

Importadores gravam em um diretório temporário, validam e só então promovem o resultado. Veja `validators/` e `schemas/`.

## Conjuntos da versão Free

| Domínio | Subcaminho | Conjunto |
|---|---|---|
| Geografia | `@getpanorama/data/global/countries`, `/global/cities` | países e territórios, lugares povoados |
| Economia | `@getpanorama/data/economics/ptax` | cotações PTAX do Banco Central |
| Demografia | `@getpanorama/data/europe` | população regional NUTS3 (Eurostat) |

A entrada principal traz apenas o catálogo e não carrega registros. Cada subcaminho carrega somente os dados do próprio domínio.

## O que fica fora deste repositório

Este repositório contém somente conjuntos cuja redistribuição foi revisada. Outras fontes, e componentes que o mantenedor possa oferecer separadamente, não fazem parte dele. Nenhuma funcionalidade documentada aqui depende deles, e a API pública descrita em [public-api.md](public-api.md) é independente de qualquer infraestrutura privada.

## Como o repositório é mantido

Este repositório é a fonte oficial da versão Free: os Pull Requests são revisados e mergeados aqui, com DCO, CI obrigatório e revisão humana. As regras estão em [CONTRIBUTING.md](../CONTRIBUTING.md) e [GOVERNANCE.md](../GOVERNANCE.md). Mudanças na API ou nos schemas seguem [VERSIONING.md](VERSIONING.md).
