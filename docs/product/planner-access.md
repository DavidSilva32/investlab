# Liberação do piloto da Área do Planejador

A migração cria uma capacidade independente das funções de conta. Um administrador ativo pode abrir a própria Área do Planejador. Ele não recebe acesso às carteiras de outros planejadores; todo acesso depende de convite e consentimento do titular. O modo de suporte continua sem acesso à área. Para contas comuns, a área exige concessão explícita. O cadastro público e as permissões do investidor não mudam.

Para liberar uma conta comum, depois de autorizar a conta exata e aplicar a migração no ambiente pretendido, o operador de banco concede acesso pelo ID canônico da conta ativa, em operação auditada. Não usar e-mail informado pelo navegador nem alterar a função ADMIN/USER. Em desenvolvimento, valide primeiro com contas sintéticas.

1. Confira o identificador e o estado da conta na ferramenta administrativa. Confirme o mesmo ambiente no console autorizado.
2. No banco, uma operação com parâmetro `$1` (o ID já aprovado) pode usar:

   ```sql
   INSERT INTO planner_access_grants ("userId")
   SELECT id FROM auth_users WHERE id = $1 AND "accountStatus" = 'ACTIVE'
   ON CONFLICT ("userId") DO NOTHING;
   ```

3. Confirme que existe exatamente uma concessão para a conta. Em uma nova navegação, confira a entrada **Área do Planejador** e a criação de um convite fictício.
4. Para retirar a capacidade de uma conta comum, remova apenas a concessão pelo mesmo ID. Essa conta deixa de acessar a área e os dados compartilhados. O titular continua podendo retirar consentimento em **Privacidade e dados → Compartilhamento com planejador**.

Registre a autorização e a execução no histórico operacional. Não rode esses comandos em produção só para testar.
