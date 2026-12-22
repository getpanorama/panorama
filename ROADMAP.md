# Roadmap

**Português** · [English](ROADMAP.en.md)

O que vem a seguir no Panorama, e por quê. É um plano, não uma promessa de data: as prioridades mudam com o que as pessoas pedem e usam. Para sugerir, abra uma conversa em [Ideas](https://github.com/getpanorama/panorama/discussions/categories/ideas), onde dá para votar nas ideias dos outros, ou uma [issue de dados](https://github.com/getpanorama/panorama/issues/new?template=data.md).

## Princípios que não mudam

- Gratuito e open source, com o código sob Apache-2.0.
- Offline: nenhuma consulta vai para a rede, e não há servidor nem chave de API.
- Cada dado com fonte, licença, data e hash, e nenhuma fonte sem os termos confirmados.
- Leve e sem dependências de execução.
- Sem telemetria, sem plano pago e sem serviço hospedado.

## Agora

- Documentação completa em inglês: guia da linha de comando, fontes e licenças dos dados.
- Exemplos de problemas reais, em TypeScript e em Python.

## Em avaliação

- **Explorador no navegador:** uma página estática no GitHub Pages para consultar os dados sem instalar nada, sem servidor.
- **Diferença entre versões:** mostrar o que entrou, saiu ou mudou em um conjunto de uma versão para outra.
- **Pacote para Python:** hoje o Python lê os CSVs e os JSON do pacote; um pacote próprio só se houver procura.
- **Planilhas fora do pacote npm na 1.0:** elas continuariam na Release do GitHub, e o pacote ficaria menor.

## Como um conjunto novo entra

Uma proposta de conjunto é avaliada em público, na issue ou na conversa, por estes critérios:

- A fonte é oficial e os termos permitem redistribuir, confirmados na própria fonte.
- A atualização é reproduzível por um importador, com hash e data de importação.
- Os registros têm schema, chave e testes de integridade.
- O tamanho cabe no pacote sem pesar para quem não usa o conjunto.
- Há uso real: alguém precisa dele e explica para quê.

## Fora dos planos

- Dados em tempo real ou uma API hospedada: o Panorama é uma fotografia versionada e offline.
- Fontes com licença incerta, mesmo que populares.
