# Vinhetas opcionais de conquistas

O InvestLab gera estas vinhetas por síntese aditiva, com motivos e arranjos originais escritos em `src/lib/achievement-chimes.ts`. Não há música conhecida, gravações, amostras, arquivos de terceiros, fonte remota ou licença de amostra a incorporar. O código e a composição foram produzidos para o projeto e acompanham seus termos; não há distribuição independente pelo app.

| Conquista                | Composição                                                   | Duração |
| ------------------------ | ------------------------------------------------------------ | ------: |
| Primeira revisão         | Duas notas leves e um carimbo de madeira sintetizado         |  0,98 s |
| Farol da Reserva         | Quatro notas ascendentes com brilho                          |  1,28 s |
| Patrimônio de R$ 10 mil  | Três notas de toque macio                                    |  1,14 s |
| Patrimônio de R$ 50 mil  | Mesmo motivo, com apoio grave e oitava na cauda              |  1,22 s |
| Patrimônio de R$ 100 mil | Mesmo motivo, com harmonia grave e cauda um pouco mais longa |  1,34 s |

## Integração

Uma instância de `createAchievementChimePlayer()` não faz nada até receber `play(kind)`. O palco mantém o som desligado por padrão e é dono da preferência: chama o player apenas ao revelar a conquista com som ativado ou por ação explícita de **Ouvir exemplo**. O método é imediato, nunca bloqueia o palco e não tenta contornar as políticas de autoplay. Se o navegador bloquear ou interromper o áudio, o palco continua visualmente igual. O próprio player corta o som quando a janela perde o foco ou a aba fica oculta. O palco chama `stop()` ao fechar, pular, desativar o som, trocar de conta ou desmontar.

A síntese produz PCM mono a 22.050 Hz, com início e término suaves, intensidade média equilibrada e pico limitado. A escuta sintética compara duração, amplitude e motivo; a renderização usada no teste e na amostra é a mesma usada pelo navegador. Em dispositivos reais, ainda se verifica manualmente a política nativa de autoplay, o modo silencioso, o volume do aparelho e a preferência por conta. Não há leitura ou alteração de volume do sistema.
