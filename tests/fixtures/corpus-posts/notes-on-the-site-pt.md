---
doc_key: notes-on-the-site-pt
title: Notas sobre o site
kind: post
lang: pt
authority: 2
source_url: https://zorzo.dev.br/pt/blog/notes-on-the-site/
updated: 2026-12-09
reviewed_by_owner: true
---
# O portão

Toda pergunta passa pelo portão antes de chegar a um modelo.

O portão falha fechado.

# A resposta

A resposta cita os trechos, como o [código](https://github.com/andrezorzo/zorzo-api) mostra.

# O que eu medi

A página lê os números de `zorzo-site/src/components/Results.astro:42`, nunca do texto.

> **Nota:** uma medição que não atinge a meta diz isso, na mesma tabela.

Cada rodada faz as mesmas perguntas a todos os candidatos, então duas rodadas se comparam linha a linha.

Uma rodada que não consegue medir um candidato mostra a lacuna em vez de um palpite.

A etapa de rota pergunta qual ferramenta responde; a etapa de resposta pergunta o que a resposta diz.

O juiz lê cada resposta contra os trechos que ela cita e marca o que eles não sustentam.

Cada número guarda o commit e a configuração de modelos em que rodou, para que alguém rode de novo.

A latência é a mediana e o percentil 95 das requisições que deram certo, em milissegundos.

Uma falha conta pelo tipo: limite de taxa, tempo esgotado, vazia, fora do esquema ou outra.

O conjunto de avaliação tem versão junto com o corpus, então um número sempre nomeia as perguntas que respondeu.

Nada aqui é média entre rodadas: cada tabela é uma rodada, como rodou.

Quando um candidato ganha em qualidade e perde em custo, os dois aparecem, e a escolha fica escrita no post.

As tabelas rolam dentro da própria caixa no celular, então o texto mantém a largura da tela.
