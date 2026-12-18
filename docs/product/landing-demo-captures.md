# Capturas da demonstração na landing

São capturas dos componentes reais em Chromium local, sem conta, em modo claro.
Apenas a demonstração pública foi usada; nomes e valores são fictícios.
Não são imagens de uma carteira de cliente nem da área privada. As duas peças
levam aos respectivos fluxos interativos da demonstração.

| Peça                                         | Tela e estado                                                                                                                                        | Tamanho original |
| -------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| `public/images/demo/meu-mes.webp`            | Visita guiada, aba **Meu mês**, após adicionar a compra de mercado de exemplo. R$ 5.000 de entradas, R$ 4.300 de saídas e R$ 700 de resultado.       | 716 × 1232 px    |
| `public/images/demo/revisao-planejador.webp` | Revisão mensal de Marina. Após gerar o resumo, enquadre a variação de saldo, a meta de reserva e o próximo passo. O saldo não equivale a rendimento. | 1216 × 717 px    |

## Como recapturar

1. Abra o checkout a validar e execute `npm run dev -- --hostname 127.0.0.1`
   sem credenciais nem configuração de banco externo. Abra `/demonstracao`
   em um perfil limpo, tema claro, e rejeite cookies opcionais. Em automações
   de captura, permita somente requisições GET/HEAD ao localhost.
2. No Chromium, use largura de 390 px e escala 2×. Abra
   `/demonstracao#visita-financeira`, escolha **Meu mês**, adicione a compra
   de exemplo e capture o elemento `#visita-financeira` inteiro.
3. Use 1440 px, escala 1×. Abra `/demonstracao#mesa-do-planejador`, deixe
   **Revisão mensal** selecionada, clique **Gerar resumo de exemplo** e, se
   necessário, desça no campo de texto até aparecerem a meta e o próximo
   passo. Capture o elemento `#mesa-do-planejador` inteiro.
4. Converta os PNGs em WebP sem metadados. Para a captura do mês, use
   `convert captura.png -strip -define webp:lossless=true captura.webp`;
   para a peça desktop, `convert captura.png -strip -quality 89 captura.webp`,
   conferindo a nitidez do texto.
   Atualize os atributos width/height se o tamanho mudar e o alt se o cenário
   mudar. Não desenhe por fora da interface, nem use dados reais.
5. Abra a landing a 320 e 1440 px, confira contraste, margens, dimensões,
   ausência de rolagem horizontal e os dois links. Em tela estreita a peça
   desktop é substituída por uma descrição legível com o mesmo link.
