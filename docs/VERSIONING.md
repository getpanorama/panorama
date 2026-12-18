# Política de versões

## Código e dados têm versões distintas

- A versão do pacote segue Semantic Versioning (`MAJOR.MINOR.PATCH`). Antes da `1.0.0`, mudanças incompatíveis incrementam o MINOR e são anunciadas no changelog.
- Cada dataset mantém `datasetVersion`, `contentSha256`, período de referência e data de importação próprios. Atualizar dados não implica mudar o código.
- Registre ambas as versões. O hash identifica o conteúdo normalizado; não certifica a fonte nem a permissão de uso.

## O que altera cada componente

- **MAJOR:** remoção ou mudança incompatível em funções, tipos, subpaths, formatos de retorno, identificadores estáveis, unidade, schema ou semântica de campo.
- **MINOR:** API aditiva retrocompatível, novo subpath ou dataset, campo opcional ou ferramenta compatível.
- **PATCH:** correção sem mudança contratual. Correção de dado sem alteração de schema incrementa o patch do dataset e muda seu hash.
- Mudança de schema, significado, identificador, unidade ou regras de compatibilidade incrementa a versão minor ou major do dataset conforme o impacto, com migração documentada.
- Snapshots publicados são imutáveis. Correções geram nova versão.

## Compatibilidade

Versões candidatas usam sufixos de pré-lançamento (`-alpha.N`, `-rc.N`). IDs removidos passam por depreciação e tabela de migração, salvo remoção exigida por lei ou licença. A superfície ainda pode mudar antes da `1.0.0`; consulte o [changelog](../CHANGELOG.md).

## Retirada de um dataset por pendência de direitos

Se os termos de redistribuição de um dataset não puderem ser confirmados na fonte oficial, ele é retirado da distribuição na versão seguinte, mesmo que isso remova um subpath (`@getpanorama/data/labor`, no caso do ILOSTAT). Antes da `1.0.0` isso incrementa o MINOR e é anunciado no changelog. As versões já publicadas continuam disponíveis; marcá-las com `npm deprecate` é uma decisão separada, tomada depois de uma análise de impacto.
