# Contribuindo

> **In English:** contributions are welcome in English or Portuguese. Open an issue first for anything large; sign every commit with `git commit -s` (DCO, no CLA); run `npm ci`, then `npm test` and `npm run data:validate` before opening a pull request against `main`. Data fixes need the official source that confirms them. Don't edit snapshots or generated files by hand. The rest of this guide, in Portuguese, has the details; a translation tool works fine, and you can ask anything in the [Discussions](https://github.com/getpanorama/panorama/discussions).

## Primeira contribuição

Não precisa programar para ajudar: corrigir um dado com a fonte oficial, melhorar uma explicação, traduzir um trecho da documentação para o inglês ou contar o que você construiu nas [Discussions](https://github.com/getpanorama/panorama/discussions) já ajuda muito. As issues marcadas com [good first issue](https://github.com/getpanorama/panorama/labels/good%20first%20issue) são pequenas e bem descritas. Comente na issue que vai pegá-la, e pergunte o que quiser: ninguém começa sabendo.

Contribuições são bem-vindas: correções, melhorias de documentação, testes, importadores e propostas de novas fontes de dados. Este repositório é a fonte oficial da versão Free do Panorama, e os Pull Requests são revisados e mergeados aqui. As regras de decisão estão em [GOVERNANCE.md](GOVERNANCE.md).

O código é Apache-2.0. Ao enviar uma contribuição, você a licencia nos mesmos termos (seção 5 da licença) e declara ter o direito de fazê-lo. Os dados seguem as licenças de suas fontes ([DATA-LICENSES.md](DATA-LICENSES.md)); uma contribuição não altera a licença de nenhum dado.

## Reconhecimento

Toda contribuição que entra numa versão é agradecida nas notas da Release no GitHub e no changelog, com o seu nome ou usuário do GitHub, e o seu commit fica no histórico do projeto com você como autor. Se preferir não ser citado, diga no PR.

## Developer Certificate of Origin (DCO)

Não há acordo de licença de contribuidor (CLA). Em vez disso, cada commit precisa de uma linha `Signed-off-by` com o seu nome e o e-mail do autor do commit, o que declara o [Developer Certificate of Origin 1.1](https://developercertificate.org/): você escreveu a contribuição ou tem o direito de enviá-la sob a licença do projeto.

```sh
git commit -s -m "docs: corrige a descrição de um campo"
```

Esqueceu? `git commit --amend -s` corrige o último commit; para vários, `git rebase --signoff <base>`. O check `dco` bloqueia o merge de PR com commit sem assinatura.

## Como contribuir

1. Abra uma issue descrevendo o problema, o impacto e o escopo, e aguarde a conversa antes de uma mudança grande. Vulnerabilidades seguem o [SECURITY.md](SECURITY.md), nunca uma issue pública.
2. Faça um fork, crie um branch a partir de `main` e prepare o ambiente com Node.js 22.12 ou superior: `npm ci`. Os testes rodam sobre o código compilado e sem acesso à rede: `npm test`.
3. Antes de enviar, rode `npm test`, `npm run data:validate`, `node scripts/check-spdx.mjs` e `git diff --check`. Arquivos de código novos começam com `// SPDX-License-Identifier: Apache-2.0`.
4. Atualize a documentação e o `CHANGELOG.md`; mudanças de API ou de schema também atualizam `docs/VERSIONING.md`.
5. Abra o Pull Request contra `main`, preenchendo o modelo. Mantenha o PR pequeno e com um único propósito.

## O que acontece com o PR

- O CI roda os testes em três versões do Node, o DCO, a varredura de vazamentos e segredos, a conferência do conteúdo do pacote e a revisão de dependências. Todos precisam passar. Mudanças nos próprios scripts de verificação, em `.github/`, nas licenças, no `package.json` ou no manifesto de um dataset exigem a aprovação de outro mantenedor; as varreduras de vazamentos, segredos e DCO usam os scripts da versão base, não os do seu PR.
- Um mantenedor revisa e aprova. Pedidos de mudança são normais e fazem parte do processo.
- O merge é **squash**: o PR vira um único commit em `main`, com você como autor. O título do PR vira a mensagem do commit; use o formato `tipo(escopo): descrição`.
- Não há prazo de resposta garantido.

## Regras do projeto

- **Dados:** não edite snapshots à mão; hashes e manifestos precisam ser reproduzíveis. Importadores são testados com respostas simuladas, sem rede. Proponha uma nova fonte por uma issue de dados, com recurso, campos, fonte, termos, atribuição, direito de redistribuição, data de consulta, transformações, cobertura e limitações. Fontes sem revisão de direitos não entram, e quem decide a inclusão é o mantenedor, depois de confirmar os termos na fonte oficial.
- **Arquivos gerados:** não edite `package.json`, `package-lock.json`, `.gitignore`, `.gitattributes`, `.panorama-export.json`, `metadata/sources/catalog.json`, `schemas/` nem `downloads/*.csv` à mão. Descreva a mudança desejada no texto do PR; os mantenedores regeneram esses arquivos.
- **Sem dependências de execução:** o pacote não tem e não deve ganhar dependências. Dependências de desenvolvimento exigem justificativa e licença permissiva (Apache-2.0, MIT, BSD ou ISC).
- **Sem segredos ou dados pessoais** em código, testes, exemplos ou mensagens de commit.
- Dado ausente não é zero; relacione registros por ID, nunca por nome.
