---
title: "Quais modelos gratuitos respondem às perguntas: rodada 1"
date: 2026-12-07
lang: pt
reviewed_by_owner: false
---
# O que eu medi

O assistente deste site passa cada pergunta por algumas etapas, e cada etapa chama um modelo de linguagem.
**Route** decide do que trata a pergunta e se deve respondê-la (a mesma etapa também avalia os trechos
encontrados, reescreve uma pergunta de continuação e escolhe ferramentas). **Answer** escreve a resposta a
partir dos trechos. **Judge** confere cada afirmação da resposta com esses trechos antes de ela aparecer. Cada
etapa tem uma cadeia de modelos: primeiro os gratuitos e, no fim, um modelo pago, com teto diário, para quando
os gratuitos estão no limite de uso ou fora do ar.

Até esta rodada, a ordem de cada cadeia vinha de testes rápidos. Esta rodada mediu essa ordem, uma etapa de
cada vez, de 3 a 6 de dezembro de 2026 (UTC).

Cada etapa teve os mesmos nove candidatos gratuitos, de três provedores:

- Groq: `gpt-oss-20b`, `gpt-oss-120b` e `qwen3.8-27b`.
- Google AI Studio: `gemini-3.5-flash-lite`, `gemini-3.1-flash-lite` e `gemma-4-31b-it`.
- OpenRouter: `gemma-4-31b-it:free`, `ernie-5.5-flash-preview:free` e `openrouter/free` (um roteador que
  escolhe um modelo gratuito diferente a cada chamada).

Cada candidato passou por duas fases:

1. **Uma sondagem.** Todas as chamadas que a etapa faz, em inglês e em português. O candidato passa quando
   cada chamada responde de forma válida ao menos uma vez em cada língua e no máximo um quinto das chamadas
   falha. A sondagem mostra que o modelo consegue fazer o trabalho; não mostra o quanto ele é confiável.
2. **Uma rodada medida.** O candidato aprovado rodou sozinho na sua etapa, sem modelo pago por trás, sobre as
   perguntas de avaliação que exercitam essa etapa, nas duas línguas. Limite de uso, tempo esgotado, resposta
   vazia ou resposta fora do formato esperado contam contra ele. As outras etapas ficaram com a cadeia de
   produção, para que um candidato não seja julgado pelas falhas de outra etapa.

A etapa de rerank, que reordena os trechos, não teve candidato: nenhum reranker remoto gratuito pode atender
visitantes, então ela continua no modelo local, e nada foi medido ali.

As tabelas abaixo vêm direto dos arquivos de resultado que a avaliação gravou, um por etapa e candidato;
nenhum número nelas foi digitado à mão. Elas não têm o texto de nenhuma pergunta ou resposta.

# O que os números dizem

**Route.** Quatro candidatos passaram na sondagem: os três modelos do Groq e o `gemini-3.5-flash-lite`.
Nenhum deles atingiu todas as metas, então ainda não há modelo de route bom o bastante sozinho. O
`gpt-oss-20b` chegou mais perto: recusou o que devia recusar nas duas línguas, errando uma meta em português,
e foi de longe o que menos falhou. Os outros aceitaram perguntas demais que deviam ter recusado.

**Answer.** Seis candidatos passaram na sondagem. Os dois `gpt-oss` atingiram todas as metas sem nenhuma
chamada com falha; o `gemini-3.1-flash-lite` e o `qwen3.8-27b` também, com algumas falhas e latência maior. O
`openrouter/free` atingiu as metas nos poucos casos que respondeu, mas falhou em muitas chamadas com resposta
vazia. O `gemini-3.5-flash-lite` errou a meta de fidelidade em português.

**Judge.** Quatro candidatos passaram na sondagem: os três modelos do Groq e o `gemini-3.1-flash-lite`. Os
modelos do Groq atingiram a meta; o `gemini-3.1-flash-lite` não teve nenhuma afirmação em português julgada,
então não tem resultado ali.

O Gemma e o ERNIE gratuitos do OpenRouter e o `gemma-4-31b-it` do Google falharam na sondagem em todas as
etapas, quase sempre por limite de uso, tempo esgotado ou resposta vazia. O `openrouter/free` só passou em
answer, o `gemini-3.1-flash-lite` só falhou em route (tempo esgotado) e o `gemini-3.5-flash-lite` só em judge
(limite de uso).

# A ordem escolhida

- **Route:** `gpt-oss-20b`, `gpt-oss-120b`, `qwen3.8-27b`, `gemini-3.5-flash-lite` e depois o modelo pago.
- **Answer:** `gpt-oss-120b`, `gpt-oss-20b`, `gemini-3.1-flash-lite`, `qwen3.8-27b` e depois o modelo pago.
- **Judge:** `gpt-oss-120b`, `gemini-3.1-flash-lite`, `gpt-oss-20b`, `qwen3.8-27b` e depois o modelo pago.

A regra que planejei era: um modelo que atinge todas as metas fica acima de um que erra alguma; depois, menos
chamadas com falha primeiro; depois, a principal métrica de qualidade da etapa; depois, a latência. E, se os
dois primeiros são do mesmo provedor, o melhor modelo de outro provedor sobe para o segundo lugar, para que o
limite de um provedor não pare uma etapa.

O judge segue essa regra ao pé da letra: o `gpt-oss-120b` foi melhor em português que o `gpt-oss-20b`, e o
`gemini-3.1-flash-lite` sobe para o segundo lugar para espalhar os provedores. Em route e answer saí da regra,
de propósito:

- **Limite de uso é cota, não defeito do modelo.** Os limites gratuitos do Groq são por modelo, e esta rodada
  rodou uma etapa depois da outra com uma chave só, então alguns modelos do Groq esgotaram a cota diária no
  meio da medição. Em route, todas as falhas do `gpt-oss-120b` foram limite de uso, então ele fica acima do
  `qwen3.8-27b`, que também esgotou o tempo e saiu do formato.
- **O Google fica em todas as cadeias, mas nem sempre em segundo.** Cada modelo do Groq tem sua própria cota,
  então dois modelos do Groq seguidos não dividem um limite, e o Google em cada cadeia ainda cobre uma queda
  do Groq. Em route, o `gemini-3.5-flash-lite` recusou pouco demais para ficar logo atrás do primeiro modelo,
  onde receberia toda pergunta que o primeiro não conseguisse responder.
- **Em answer, a latência é um desempate fino demais.** Os dois `gpt-oss` empataram em chamadas com falha e
  em fidelidade; a regra escolheria o `gpt-oss-20b` por 74 ms de latência, mas o `gpt-oss-120b` acertou mais
  perguntas de referência nas duas línguas.

A ordem de answer é a escolha mais fraca desta rodada, porque os números são próximos; a próxima rodada vai
testá-la.

# O modelo pago no fim

O modelo pago no fim de cada cadeia troca o `mistral-small-24b` pelo `gpt-oss-120b`, no OpenRouter. Antes da
rodada, rodei o conjunto de avaliação inteiro com todas as etapas num único modelo pago, para três candidatos
baratos. O `gpt-oss-120b` deixou muito menos perguntas no modo só-busca que os outros dois, com preço por token
na mesma faixa, embora uma rodada completa tenha custado mais com ele, porque ele raciocina antes de
responder. Ele continua sendo reserva: a cadeia gratuita roda primeiro, e o modelo pago só responde quando os
gratuitos não conseguem, dentro do teto diário. Se um modelo pago deve vir primeiro é uma pergunta para a
próxima rodada completa.

# Ressalvas

- **Muitos casos não foram medidos.** Os planos gratuitos respondem com limite de uso, e um caso em que
  alguma etapa, ou o próprio juiz da avaliação, ficou sem resposta não entra em nenhuma métrica. Algumas
  células se apoiam em poucos casos, e algumas em nenhum, então uma diferença pequena entre dois modelos diz
  pouco.
- **Uma rodada, uma chave, vários dias.** As etapas rodaram em dias diferentes, então cada uma encontrou um
  estado diferente das cotas diárias dos provedores. O juiz da avaliação também roda no Groq, então dividiu
  essas cotas.
- **Um retrato do momento.** Os modelos gratuitos e seus limites mudam. Cada rodada futura, como um novo
  modelo gratuito ou um novo provedor, é um post novo; este fica como está.
- **O que a rodada não cobriu.** A etapa de route agora também escolhe as ferramentas de que a pergunta
  precisa; esta rodada não mediu essa chamada. A próxima rodada completa com a nova ordem mede, e é ela que
  decide se esta ordem vai para produção.
