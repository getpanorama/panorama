# Governança

Este documento diz quem decide, como as mudanças entram e quais proteções valem neste repositório. Ele descreve a configuração em `.github/rulesets/`, que pode ser importada no GitHub.

## Papéis

- **Mantenedor:** revisa, aprova e faz o merge de Pull Requests, publica releases e decide sobre dados, licenças e segurança. Hoje o projeto tem um único mantenedor.
- **Contribuidor:** qualquer pessoa que envia um Pull Request ou abre uma issue, conforme o [CONTRIBUTING.md](CONTRIBUTING.md).

## Como as mudanças entram

1. Todo código chega por Pull Request. Não há push direto em `main`, nem para o mantenedor.
2. Cada PR precisa passar nos checks obrigatórios: `Node 22.12.0`, `Node 22.x`, `Node 24.x`, `dco`, `leak-scan`, `secrets`, `package-content`, `export-integrity`, `protected-paths` e `dependency-review`.
3. O método de merge é **squash**. O histórico de `main` é linear.
4. Tags de release (`v*`) e de exportação (`export-*`) só são criadas pelo administrador (`release-tags-create`) e **ninguém** pode movê-las ou apagá-las, nem o administrador (`release-tags-immutable`, sem bypass). Corrigir uma tag errada exige desativar esse ruleset, o que fica registrado no log de auditoria do GitHub.
5. Os commits de `main` mantêm o `Signed-off-by` do contribuinte: o squash usa a mensagem dos commits do PR (configuração do repositório), e o CI confere que o commit tem a assinatura. Um PR do Dependabot é isento do DCO pela conta que abriu o PR, não pelo autor do commit (que qualquer pessoa pode forjar).

## Os checks não podem ser enfraquecidos pelo PR que eles julgam

- Os scripts que verificam um PR (`leak-scan`, `check-dco`, `check-spdx`, `verify-export-manifest`) rodam a partir de uma **cópia do commit-base**. Um PR que troque o scanner por um que aprove tudo continua sendo julgado pelo scanner antigo.
- O GitHub, porém, executa o `ci.yml` **como o PR o define**. Por isso o check `protected-paths` fica em um workflow separado, que sempre roda a partir da `main` e nunca executa código do PR. Ele exige a aprovação de **outra pessoa** (mantenedor ou colaborador), dada no último commit, quando o PR altera as verificações, `.github/`, licenças, `package.json` ou o manifesto de um dataset. Depois de aprovar, é preciso reexecutar esse check.
- A exceção é um PR aberto por um mantenedor (hoje, o único): um membro da organização ou uma pessoa com papel `admin` ou `maintain` no repositório. O check passa com um aviso. O papel é lido na API do GitHub com o token do próprio job, sem permissão extra, porque o `author_association` mostra como `CONTRIBUTOR` um membro com participação privada. Uma consulta que falha, ou que devolve algo inesperado, conta como sem papel. **Mantenha a organização restrita a mantenedores**, pois a exceção vale para qualquer membro.
- Limite conhecido: um PR pode criar no `ci.yml` um job com o nome de outro check. Todo PR que mexe em `.github/` precisa ter essa mudança lida por uma pessoa antes do merge, e os workflows de contribuidores externos só rodam depois de aprovados.
- `CODEOWNERS` cobre os mesmos caminhos e exige a revisão do mantenedor.
- Os testes, os validadores e o check `package-content` rodam com o código do PR; `protected-paths` cobre esses scripts de verificação e `validators/`.

## Revisão com um único mantenedor

Dois conjuntos de regras (rulesets) se somam em `main`:

| Ruleset | Quem não pode contornar | Regras principais |
|---|---|---|
| `main-integrity` | **ninguém** | PR obrigatório, checks obrigatórios com branch atualizada, sem force-push, sem exclusão, histórico linear, conversas resolvidas, só squash |
| `main-review` | quem não é administrador | 1 aprovação de um code owner, aprovações antigas descartadas, aprovação do último push |

Um Pull Request de terceiros precisa da aprovação do mantenedor, que o aprova e faz o merge sem usar nenhum bypass. O mantenedor não pode aprovar o próprio PR, então, **enquanto for o único mantenedor**, ele pode usar o bypass do `main-review` (modo "somente pull requests"). Esse bypass dispensa apenas a segunda aprovação: **CI, DCO e varreduras continuam obrigatórios**, porque pertencem ao `main-integrity`, que ninguém contorna.

### Quando o bypass é permitido

1. PR do próprio mantenedor, enquanto não houver um segundo revisor.
2. Correção de segurança coordenada em um aviso privado, com o PR aberto logo depois.
3. Correção de falha do CI causada por infraestrutura, com justificativa.

### Quando o bypass não é permitido

- PRs de terceiros.
- Para pular DCO, CI ou varreduras (o ruleset de integridade não tem bypass).
- Para alterar `LICENSE`, `NOTICE`, `LICENSES/`, `DATA-LICENSES.md` ou `datasets/` sem uma issue que descreva a mudança.
- Para criar uma release.

Cada uso deixa um comentário no PR começando com `Bypass:` e o motivo, e o log de auditoria é revisado a cada trimestre. Quando houver um segundo mantenedor, o bypass do `main-review` é removido e toda mudança passa a exigir uma aprovação de outra pessoa.

## Releases

Uma release sai de um commit de `main` com a tag `vX.Y.Z`, publicado no npm pelo workflow `publish.yml` (disparo manual, ambiente `npm-publish` com aprovador, publicação confiável com proveniência, sem token armazenado), e depois de todas as verificações do projeto. Versões com problema são marcadas com `npm deprecate`, nunca removidas.

## Segurança

Veja o [SECURITY.md](SECURITY.md). Segredos e credenciais nunca entram no repositório; a varredura `secrets` e a proteção de push do GitHub bloqueiam os padrões conhecidos.

## Mudanças neste documento

Alterações em `GOVERNANCE.md`, `.github/` (rulesets, workflows, CODEOWNERS, Dependabot) e nos scripts de verificação são feitas por PR, com uma issue de discussão aberta antes.
