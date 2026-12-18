# Segurança

O Panorama é uma biblioteca local de snapshots e ferramentas. Não recebe credenciais, não oferece serviço hospedado e seus comandos de consulta não fazem chamadas à internet. Os scripts `data:update:*` acessam as fontes declaradas nos manifests.

## Versões suportadas

Recebe correções de segurança a última versão minor publicada no npm.

## Relatar uma vulnerabilidade

Não publique detalhes exploráveis em issue pública. Use o relato privado do GitHub: [Security → Report a vulnerability](https://github.com/getpanorama/panorama/security/advisories/new). Não inclua segredos, dados pessoais ou amostras de credenciais no relato.

Inclua versão ou commit, ambiente, passos mínimos de reprodução, impacto e mitigação conhecida.

## O que está no escopo

- Código, importadores, CLI e scripts de build e de verificação.
- Integridade dos dados: manifestos, hashes e proveniência.
- Atribuição ou licença incorretas de um dataset (podem exigir suspender o pacote afetado). Identifique o dataset, o hash e a fonte.
- Fluxos de CI que possam vazar segredos ou publicar sem a revisão prevista.

Fora do escopo: dados desatualizados em relação à fonte, indisponibilidade de fontes de terceiros e comportamento de dependências de desenvolvimento sem impacto no pacote publicado.

## O que esperar

Estas são metas, não garantias contratuais.

| Etapa | Meta |
|---|---|
| Confirmação de recebimento | 5 dias úteis |
| Triagem e classificação | 14 dias |
| Correção coordenada | até 90 dias, conforme a gravidade |
| Aviso público | depois que uma versão corrigida estiver disponível |

A divulgação é coordenada: o aviso sai como GitHub Security Advisory, a versão afetada recebe `npm deprecate` e a correção é registrada no [CHANGELOG.md](CHANGELOG.md). Quem relatou é creditado se quiser.

## Pesquisa de boa-fé

Testes de boa-fé feitos de acordo com esta política não serão tratados como violação. Teste só no seu próprio ambiente e não acesse dados de terceiros nem degrade serviços.
