# Carteira — Objetivos

## Referências ativas

O fluxo atual de `/portfolio` acompanha objetivos pelo saldo informado e sua data. Não atribui ou transfere posições. Saldos de objetivos não compõem o patrimônio. As referências abaixo são ilustrativas; os dados são sintéticos.

| Arquivo                                                                  | Experiência/estado           | Conteúdo real representado                                                                       | Limites visuais                                                                                                                                    | Status                                                                                                                               |
| ------------------------------------------------------------------------ | ---------------------------- | ------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| [objective-edit-reference-blue.png](./objective-edit-reference-blue.png) | Sheet de edição de objetivo. | Nome, finalidade, meta financeira opcional, aporte mensal planejado opcional, Cancelar e Salvar. | Finalidades disponíveis: objetivo pessoal e investimento de longo prazo. Aporte planejado é intenção, sem desconto automático. Valores sintéticos. | Contexto revisado; formulário implementado; verificação estrutural não refeita; comparação visual real pendente; aprovação pendente. |

## Tokens e adaptação

- Use `destination-reserve` (azul), `destination-personal` (roxo), `destination-long-term` (verde), `destination-purpose-unknown` (amarelo) e `destination-unassigned` (neutro) somente para finalidades/destinos.
- Use cores de classe apenas quando a classe estiver identificada; não transforme finalidade em classe de ativo.
- Preserve os estados de confirmação, persistência e dados ausentes descritos pelos componentes ativos.

## Imagens históricas

Os arquivos anteriores — `design-reference.png`, `detail-balance-reference.png`, `objective-edit-reference.png`, `position-assignment-reference.png`, `organizer-reference.png` e `reserve-settings-reference.png` — permanecem preservados como histórico. Eles usam a antiga identidade verde e nomenclatura visual anterior; não são referências ativas após esta atualização.

As versões em azul do organizador, da atribuição, da visão geral e do detalhe/configuração e as imagens de composição por destino também são históricas. Elas registram o comportamento anterior da carteira e não devem orientar a implementação atual.
