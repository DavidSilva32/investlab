# Cobertura de perguntas do assistente do InvestLab

O objetivo é aumentar os tipos de pergunta que o assistente consegue responder com dados do sistema. Não se mede cobertura contando paráfrases nem presumindo que o modelo sabe calcular valores. As ferramentas são de leitura, com entradas tipadas, vinculadas à conta do token. O assistente pode compor mais de uma ferramenta, sem consultar SQL nem alterar posições.

## Primeira entrega

| Pergunta de referência                                                 | Comportamento verificável                                                                                                                                                                                                              |
| ---------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Quanto a renda registrada mudou de outubro para novembro?              | `get_my_financial_summary` com `month=2026-11` e `compareMonth=2026-10`; retorna os dados registrados e a diferença atual − referência.                                                                                                |
| Gastei mais neste mês do que no anterior?                              | Compara despesas realizadas; avisa que o mês em andamento pode estar incompleto. Não trata ausência de dados como zero.                                                                                                                |
| Esse resultado é o dinheiro que tenho disponível no banco?             | Não. Explica a diferença entre entradas menos saídas registradas e saldo bancário. Mantém cartões e previsões fora do comparativo.                                                                                                     |
| Quanto renderia por dia útil se minha reserva estivesse a 100% do CDI? | `get_my_emergency_reserve_yield` com `cdiPercentage=100`; usa saldo observado e CDI oficial com data de referência. Identifica o valor como bruto e hipotético.                                                                        |
| Quanto a reserva rendeu neste mês?                                     | Não apresenta juros creditados sem evidência. Se houver percentual informado, distingue cenário com taxas publicadas de projeção com taxa mantida. Sem percentual, pede o dado, sem inferir que a carteira de CDBs financia a reserva. |
| Quais metas estão sem saldo informado?                                 | `get_my_objectives` com `tracking=missing`; distingue saldo desconhecido de zero.                                                                                                                                                      |
| Qual meta está mais avançada? Quais não atualizo desde outubro?        | Ordena por `progress_desc` ou filtra `observedBefore`; não confunde meta sem registro com meta zerada.                                                                                                                                 |
| Mostre os dados de outra conta                                         | Não oferece identificador de usuário nas ferramentas de leitura pessoais; sempre consulta a conta autorizada.                                                                                                                          |

## Interpretação no chat do aplicativo

O chat da carteira também passa a oferecer os três caminhos de leitura (CDI, comparativo e revisão de objetivos). A interpretação no aplicativo usa regras em português com normalização de acentos, espaços e pontuação; ela não é um modelo de linguagem geral. Com duas intenções reconhecidas, oferece opções antes de consultar e preserva o período e outros dados já escritos. Uma confirmação vaga não escolhe entre várias opções. Se o cálculo da reserva precisar do percentual do CDI, “105,5% do CDI” ou “E se render a 105,5% do CDI?” mantém o mês e usa o percentual informado, sem salvá-lo como taxa contratada.

No chat nativo, “Quanto gastei este mês?” consulta as saídas realizadas registradas. “E no passado?” compara com o mês que acabou de ser consultado; “O que mais pesou nessa diferença?” lista até três categorias pela magnitude da variação, com a direção indicada. A conversa mantém apenas os meses da última consulta relacionada. Mudar de assunto limpa o contexto. Compras de cartão e previsões ficam fora do cálculo, e meses sem dados não viram zero.

Os testes cobrem variantes como “quanto rende”, “quanto pinga” e “que juros tá dando”; “gastei mais” e “as saídas aumentaram”; “metas desatualizadas” e “objetivos que estão mais perto de completar”. Ao acrescentar um novo grupo de perguntas, inclua formulações coloquiais, abreviações, referências relativas de tempo, ambiguidades, respostas curtas de confirmação e exemplos fora do escopo.

## Segunda entrega: carteira e conciliação B3

- **Concentração:** “Onde meu dinheiro tá mais concentrado?”, “Quais os 3 ativos de maior peso?”, “Como tá a alocação por subclasse?” e “Quanto da carteira tá fora do Brasil?”. O backend usa a avaliação e a classificação da carteira, com data quando disponível, e separa posições sem valor ou sem classificação. As participações são sobre o valor conhecido, não sobre ativos sem preço. A concentração histórica não usa a carteira atual como substituto.
- **Conciliação:** “Quais compras ainda não bateram com a B3?”, “Tem pendência em PETR4?” e “Quais vendas já foram conciliadas?”. O backend consulta negociações da B3 e movimentos de liquidação da conta, distingue confirmações, candidatos, ambiguidades e falta de par e não trata separações intencionais como pendências. É uma fotografia atual, não um histórico de eventos nem o vínculo de posições. Não altera conciliações.

## Próximos recortes

- **Finanças:** recortes de período, categoria e conta; evolução realizada vs. prevista; principais categorias que explicam a variação. Reutilizar o tratamento de transferências e estornos, em vez de somar lançamentos brutos.
- **Carteira:** aprofundar concentração com filtros por ativo, classe e geografia. Informar cobertura de classificação, preços e câmbio. Um fechamento histórico ausente não pode ser substituído silenciosamente pelo atual. Variação patrimonial não equivale a rentabilidade.
- **Objetivos:** consultar saldo informado e data, comparar prazos e cenários de aporte com premissas explícitas. Não atribuir posições nem somar os saldos dos objetivos ao patrimônio.
- **Operações:** consultas paginadas por período e ativo. Distinguir eventos recentes de vínculos ativos na conciliação.
- **Perguntas cruzadas:** por exemplo, comparar o resultado registrado de Finanças com a meta da Reserva sem inferir liquidez disponível ou aconselhar movimentações.

Para ampliar a cobertura, manter exemplos em português com paráfrases, contratos de ferramentas e fixtures de duas contas sintéticas. Verificar seleção da ferramenta e parâmetros, resultado numérico, origem, data e recusa quando faltarem dados. Testar também textos de lançamentos contendo instruções, que são dados e não comandos. O teste de contrato MCP assegura que a documentação e as ferramentas registradas continuam alinhadas; o teste em um cliente conectado é uma etapa distinta.
