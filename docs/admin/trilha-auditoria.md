# Trilha de auditoria do InvestLab

Escopo do beta: início e fim da visualização de suporte e alterações ou remoções de contas feitas por um administrador. Não é um histórico de navegação nem um monitoramento de clientes.

- Registro mínimo: instante, identificador interno do responsável, ação, identificador interno da conta afetada e resultado. No início do suporte, guardar apenas uma categoria de motivo selecionada, nunca texto livre.
- Não guardar e-mail, foto, senha, token, formulário original, histórico da carteira, valores, extrato, endereço IP ou dados de navegação.
- A consulta de leitura é exclusiva para administradores em sessão normal. Em modo de suporte, não é permitido abrir essa trilha. As referências não viram links para contas de clientes.
- Prazo de visibilidade: últimos 90 dias. A rotina semanal existente remove os registros que passaram do prazo, antes de consultar fontes externas. Se a limpeza falhar, o histórico de mais de 90 dias segue oculto e a falha fica nos registros internos, sem impedir a tarefa de dados.
- Para uma mudança bem-sucedida, persistir o evento junto do efeito correspondente. Validar separadamente alterações rejeitadas, sem registrar informações fornecidas para confirmar senhas ou exclusões.

Trocar a conta em suporte registra o fim da visualização anterior e o início da nova. O fim também é registrado ao clicar em sair. A expiração do cookie não é apresentada como se alguém tivesse clicado em sair.
