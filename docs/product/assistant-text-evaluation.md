# Avaliação offline do texto livre do assistente

Escopo: #384. Referência: regras em `07d88aa`. As frases foram escritas para o teste; não vêm de chats, registros ou posições de clientes. Não há modelo externo, chaves, banco ou tráfego de rede: o componente de chat real recebe as mensagens e o teste intercepta toda chamada `fetch`.

## Rodar

```sh
pnpm exec vitest run tests/components/portfolio-chat-text-evaluation.test.tsx
```

A suíte roda também nos testes regulares do repositório. A resposta da API é sintética: a avaliação verifica interpretação e encaminhamento, não a exatidão dos cálculos. As suites existentes do controlador e dos serviços podem ser executadas junto para verificar validação e efeitos das leituras tipadas.

## Corpus de regressão

| Comportamento avaliado                                                          |  Casos |
| ------------------------------------------------------------------------------- | -----: |
| Reserva/rendimento e percentual CDI decimal                                     |      2 |
| Gastos: total mensal e comparação de períodos                                   |      3 |
| Revisão de objetivos (ausência, atualização, progresso)                         |      3 |
| Concentração: dimensões e limite de itens                                       |      3 |
| Conciliação: modo, ticker e lado da negociação                                  |      3 |
| Carteira: classe, lista e ativo individual                                      |      3 |
| Sobra: resultado registrado, saldo e projeção                                   |      3 |
| Esclarecimento ou não execução: ambiguidade, histórico, recomendação ou escrita |      7 |
| Conversa: escolha do sentido e manutenção da conta ao mudar o mês               |      1 |
| **Total**                                                                       | **28** |

As leituras só passam se o corpo completo coincidir com a expectativa (inclusive campos omitidos). Os casos de esclarecimento/não execução exigem uma resposta apropriada e zero chamadas à ferramenta; requisições inesperadas também falham. O roteiro com várias mensagens verifica a ausência de consulta antes da escolha e o corpo das duas consultas posteriores.

## Comparação com as regras atuais

Uma sondagem direta das funções determinísticas em `07d88aa` identificou estas lacunas fora do corpus de regressão. Elas não foram convertidas em expectativas aceitas nem corrigidas neste PR:

| Pergunta sintética                                      | O que as regras atuais fazem                               | Capacidade desejável                                                      |
| ------------------------------------------------------- | ---------------------------------------------------------- | ------------------------------------------------------------------------- |
| “As despesas subiram de outubro para novembro de 2026?” | Não reconhecem a consulta.                                 | Captar a comparação e confirmar o ano se houver ambiguidade.              |
| “Quanto saiu com mercado em novembro de 2026?”          | Interpretam `2026` como referência de ativo.               | Ler despesas por categoria, ou explicar que esse recorte não é suportado. |
| “Qual a média de gastos dos últimos 3 meses?”           | Não reconhecem a consulta.                                 | Tratar janela de vários meses sem inferir dados ausentes.                 |
| “Confirme a conciliação de PETR4.”                      | Podem iniciar uma consulta de resumo, não uma confirmação. | Dizer que o chat não confirma negociações e orientar a revisão.           |

A amostra é intencional e pequena. A aprovação da suíte não estima acurácia em produção nem valida sotaques, áudio, rótulos reais de contas ou linguagem arbitrária. O PR não altera código de produção, ferramentas, saldos nem fornecedor.
