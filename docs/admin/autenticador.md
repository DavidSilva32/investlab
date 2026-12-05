# Verificação em duas etapas para administradores

Em **Administração → Segurança do acesso**, a pessoa inicia com a própria senha, cadastra a chave no aplicativo autenticador e confirma um código de seis números. Nada muda no login das contas que não ativarem a opção. Depois de ativar, as sessões anteriores são encerradas. A tela mostra os códigos de recuperação uma vez; guarde-os com segurança antes de sair. Um código só pode ser usado uma vez.

O InvestLab usa TOTP do Better Auth, sem SMS ou e-mail. A chave de configuração e os códigos de recuperação são criptografados quando armazenados. Não são enviados em URLs, incluídos na auditoria ou registrados nos logs da aplicação. O código só é solicitado depois de validar a senha; a etapa pendente dura cinco minutos e não concede sessão. A opção de confiar neste dispositivo fica desativada.

Para recuperação, escolha **Usar código de recuperação** na tela de entrada. Não compartilhe senhas, chaves de configuração ou códigos com o suporte.
