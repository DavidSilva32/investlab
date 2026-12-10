# Codex no Invest Lab

Escolha papéis conforme a tarefa. Não abra agentes para consultas rápidas de status ou para revisar duas vezes o mesmo ponto.

| Papel            | Quando usar                                                         | Entrega                                                             |
| ---------------- | ------------------------------------------------------------------- | ------------------------------------------------------------------- |
| `implementation` | Um recorte pode ser implementado sem competir pelos mesmos arquivos | Diff e testes focados                                               |
| `mobile_ux`      | Um fluxo visível mudou                                              | Tarefa completa no navegador, pontos de atrito e evidência fictícia |
| `review_quality` | Mudanças críticas ou revisão antes de integrar                      | Achados reproduzíveis e riscos ainda não verificados                |

## Modelos curtos de delegação

**Implementação:** “No card [referência], implemente [comportamento] apenas em [arquivos]. Preserve [regras]. Demonstre com [cenários]. Não faça push nem publique. Devolva diff, testes e limites.”

**UX responsiva:** “Com dados fictícios, faça [tarefa] em [rota] a 390 e 1440 px. Em celular, valide leitura, ação principal, teclado e rolagem. Cubra [vazio/falha/sucesso]. Informe resultado por largura e anexe evidência sem dados pessoais.”

**Revisão:** “Revise [diff/commit] sem editar. Priorize [riscos]. Separe achados confirmados de hipóteses; indique arquivos, cenários e se falta algum gate.”

Em paralelo, mantenha apenas um agente por arquivo de escrita. Pode-se revisar em paralelo uma revisão estável, investigar um componente independente ou preparar cenários enquanto a implementação avança. Não trate testes isolados, screenshots ou previews como verificação de produção.
