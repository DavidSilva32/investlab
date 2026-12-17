# Invest Lab

- Leia o card e localize o fluxo, os testes vizinhos e o padrão do repositório antes de editar. Mantenha o escopo pequeno e preserve o comportamento fora dele. Se o aceite estiver ambíguo, registre a dúvida e avance só no comportamento confirmado.
- Em tarefas relevantes, delegue cedo partes independentes (investigação, implementação, testes ou documentação). Combine os arquivos com cada agente para evitar edição concorrente; reserve revisão independente para mudanças críticas.
- Reutilize componentes e tokens do projeto. Para mudanças de interface, consulte [o sistema de design](docs/design/design-system.md) e valide a tarefa no navegador, no celular e no desktop, com dados fictícios identificados.
- Preserve permissões entre contas e perfis, regras de valores e datas e a distinção entre ausência e zero. Use somente dados sintéticos nos testes e nas validações. Não consulte nem copie dados de clientes ou credenciais.
- Rode os testes focados durante o trabalho. Antes de integrar, siga os checks do CI: `pnpm lint`, `pnpm format:check`, `pnpm typecheck`, `pnpm test:coverage` e `pnpm build`. Não afrouxe cobertura para fazer o CI passar.
- Registre o que foi testado e o que falta. Teste local e prévia não comprovam produção. Não publique nem altere ambientes sem autorização aplicável.

Consulte [os papéis e modelos de tarefa](docs/codex/fluxo-de-trabalho.md) ao delegar.
